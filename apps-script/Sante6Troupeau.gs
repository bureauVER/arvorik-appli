/* =====================================================================
   Sante6Troupeau.gs – « Santé du troupeau » (v0.6.0, 20/12/2026) : diagnostic collectif par les fiches T de l'encyclopédie
   santé v6 (troupeau, lot, veaux). À coller dans le script de la BASE avec Api.gs, Sante6Noyau.gs et Sante6.gs.
   - Les déclencheurs viennent du paquet santé v6 (sante6Paquet_(), bloc « declencheurs », format docs/sante_v6.md § 10) :
     AUCUN seuil n'est écrit ici. Un déclencheur ne s'allume qu'avec un seuil écrit dans la fiche (paquet) ou choisi par Kevin
     (réglage troupeau.seuils, JSON {"<id>": {"orange": n, "rouge": n, "jours": n}}). Sans seuil : il reste éteint et devient une
     question pour Kevin (« sans_seuil »). Donnée absente : « sans_donnee », jamais d'alerte inventée.
   - Une mesure = une fonction du registre S6T_MESURES[cle](D, P) → {valeur, detail, …} | null (null = donnée absente).
     Sources permises : liste santé (santeApi_), soins (Sante_soins, Sante6_soins), Horizon_traitements, bovins signalés,
     contrôles courts, traces du diagnostic v6, KPI (« KPI – jours », « KPI – mois », Kpi.gs), veaux (Veaux.gs), refus
     (Refus.gs), repro (Repro.gs). Chaque source est lue au plus une fois par calcul ; une source illisible = donnée absente.
   - Écran : seulement l'orange et le rouge, chacun avec la fiche T à suivre. Les routines (fiches de routine : tarissement,
     naissance, pédiluve, profil d'automne, notation des trayons) ne vont pas sur l'écran : ce sont des rappels de « Ma journée ».
   - Calcul : sante6TroupeauVeille_() (appelée par rapportsVeille de Rapports.gs toutes les 10 min) ne recalcule que si la liste
     santé, les soins, les KPI, les veaux, le jour ou le passage (réglage troupeau.passages) ont changé. troupeau.etat lit le
     dernier calcul (cache 6 h) ou le refait s'il manque.
   - Pas de nouvelle alerte sans nouvelle donnée (25/12/2026) : si les chiffres des robots n'ont pas bougé depuis un jour déjà
     traité, une alerte déjà notée n'est ni réécrite ni renvoyée. Elle reste visible à l'écran, avec la date de ses chiffres. À la
     place : une ligne orange par jour « Pas de nouvelles données des robots depuis le JJ/MM… » (Kevin, sans message URGENT).
   - On ne répète pas la MÊME alerte sur les MÊMES faits ; tout fait nouveau parle, même en pause. Fait nouveau = un animal de plus
     ou un autre animal ; sans liste d'animaux : la moindre hausse. Une rouge éteinte est oubliée tout de suite. Rouge inchangée :
     rappel après S6T_URGENT_RAPPEL_JOURS jours de données nouvelles. UN message URGENT par relevé, qui cite chaque alerte à dire
     avec ses vaches (Kevin, 26/12 ; alerteApi_ : responsables et Kevin).
   - Actions : troupeau.etat (v6 ouverte) | troupeau.suivi (écriture : fiche suivie) | troupeau.alertes (Ma journée).
   Onglet (créé au premier usage) : Sante6_troupeau (Horodatage | Jour | Passage | Id alerte | Déclencheur | Fiche | Niveau |
   Valeur | Détail | Suivi par | Suivi le | Id diagnostic) : une ligne par alerte et par jour, mise à jour sur place.
   Aucun prix, aucun nom de vétérinaire, aucune donnée de la ferme dans ce fichier (dépôt public).
   ===================================================================== */
var S6T_ONGLET = "Sante6_troupeau";
var S6T_ENTETES = ["Horodatage", "Jour", "Passage", "Id alerte", "Déclencheur", "Fiche", "Niveau", "Valeur", "Détail", "Suivi par", "Suivi le", "Id diagnostic"];
var S6T_CACHE = "s6t_etat_v1";            // dernier calcul (CacheService, 6 h)
var S6T_PROP_SIG = "S6T_SIGNATURE";       // signature des données du dernier calcul (propriété du script)
/* mémoire des alertes (propriété du script) : {jour, ids: rouges traitées ce jour, envois: {déclencheur: {j: jour du dernier URGENT,
   n: jours de données nouvelles depuis, d: dernier jour compté}}, faits: {déclencheur: {a: animaux déjà dits, v: valeur déjà dite,
   j: jour de la dernière ligne écrite, n: sa valeur}}, donnees: {jour, cles}, pauses: [jours], ligne} */
var S6T_PROP_ROUGES = "S6T_ROUGES";
/* ----- répétition des alertes : à changer ICI (aucun seuil de santé : ne dit pas QUAND le troupeau est en alerte) ----- */
var S6T_URGENT_RAPPEL_JOURS = 3;          // rouge toujours vraie : rappel URGENT après ce nombre de jours AVEC données nouvelles
var S6T_PAUSE_LIGNE_DES = "12:00";        // la ligne « en pause » attend cette heure (la liste du matin arrive entre 5 h et 10 h)
var S6T_MESURES_DUREE = ["veau_pas_mieux"];   // valeur = nombre de jours : elle monte toute seule ; seul un autre veau est un fait nouveau
var S6T_PASSAGES_DEFAUT = "05:00 ; 13:00 ; 17:00";
var S6T_OUVERT_DEFAUT = "Kevin ; Xavier";
var S6T_DIRECTION_DEFAUT = "Xavier";
var S6T_FORMULE_APPEL = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone";

/* rôles par défaut (mêmes que modules/troupeau.js) ; le socle applique aussi mod_troupeau_ouvert_ (Api.gs › droitModuleApi_) */
function mod_troupeau_roles_() { return ["salarie", "kevin"]; }
/* v6 ouverte pour cette personne (réglage sante.v6.ouvert_pour, même règle que le téléphone) et pas exclue de la santé */
function mod_troupeau_ouvert_(u) {
  if (!s6tOuvert_(u)) return false;
  if (typeof santeExclu_ === "function") { try { if (santeExclu_(u)) return false; } catch (e) { /* réglage illisible : pas d'exclusion */ } }
  return true;
}

/* ---------- petits outils ---------- */
function s6tTz_() { return typeof tzApi_ === "function" ? tzApi_() : "Europe/Paris"; }
function s6tJour_(d) { return Utilities.formatDate(d || new Date(), s6tTz_(), "yyyy-MM-dd"); }
function s6tHm_(d) { return Utilities.formatDate(d || new Date(), s6tTz_(), "HH:mm"); }
/* instant local « AAAA-MM-JJTHH:MM:SS » (heure de la ferme) */
function s6tIso_(d) { return s6tJour_(d) + "T" + Utilities.formatDate(d || new Date(), s6tTz_(), "HH:mm:ss"); }
function s6tDecale_(iso, n) {
  var p = String(iso).split("-").map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  var deux = function (x) { return (x < 10 ? "0" : "") + x; };
  return d.getUTCFullYear() + "-" + deux(d.getUTCMonth() + 1) + "-" + deux(d.getUTCDate());
}
function s6tEcartJours_(a, b) { var f = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s)); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : NaN; }; return Math.round(f(b) - f(a)); }
function s6tNum_(v) {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  var n = Number(String(v).replace(/\s/g, "").replace(",", ".").replace(/%$/, ""));
  return isFinite(n) ? n : null;
}
function s6tNorm_(s) { return String(s === null || s === undefined ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
function s6tListe_(v) { return (Object.prototype.toString.call(v) === "[object Array]" ? v : String(v === null || v === undefined ? "" : v).split(/\s*[;,]\s*/)).map(function (x) { return String(x).trim(); }).filter(String); }
function s6tFr_(n, dec) { var x = s6tNum_(n); if (x === null) return "?"; var d = dec === undefined ? (Math.round(x * 10) % 10 === 0 ? 0 : 1) : dec; return x.toFixed(d).replace(".", ","); }
function s6tJourCellule_(v) {
  if (v instanceof Date) return s6tJour_(v);
  var s = String(v === null || v === undefined ? "" : v).replace(/^'/, "").trim(), m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (m) return m[1];
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  return m ? m[3] + "-" + (m[2].length < 2 ? "0" : "") + m[2] + "-" + (m[1].length < 2 ? "0" : "") + m[1] : "";
}
function s6tAnimal_(x) {
  if (x && typeof x === "object") x = x.numero || x.animal || "";
  var s = String(x === null || x === undefined ? "" : x).replace(/^'/, "").trim();
  return typeof santeNumAnimal_ === "function" ? (santeNumAnimal_(s) || s) : s;
}
function s6tAnimaux_(l) { var vus = {}, out = []; l.forEach(function (a) { var k = s6tAnimal_(a); if (k && !vus[k]) { vus[k] = true; out.push(k); } }); return out; }
function s6tQuelques_(l, n) { return l.slice(0, n || 8).join(", ") + (l.length > (n || 8) ? "…" : ""); }
/* « 5 h », « 05:00 », « 5:00 » → « 05:00 » */
function s6tHeure_(h) { var m = /(\d{1,2})\s*(?:h|:)\s*(\d{2})?/.exec(String(h || "")); return m ? (m[1].length < 2 ? "0" : "") + m[1] + ":" + (m[2] || "00") : ""; }

/* ---------- droits (même règle que le téléphone : S6.C.ouvert / S6.C.direction) ---------- */
function s6tOuvert_(u) {
  if (!u) return false;
  if (typeof sante6Ouvert_ === "function") { try { return !!sante6Ouvert_(u); } catch (e) { return false; } }
  var v = typeof reglageApi_ === "function" ? reglageApi_("sante.v6.ouvert_pour", "") : "";
  if (typeof S6 !== "undefined" && S6 && S6.C && typeof S6.C.ouvert === "function") return !!S6.C.ouvert(v, u.prenom, u.role);
  var l = s6tListe_(v === "" ? S6T_OUVERT_DEFAUT : v).map(s6tNorm_);
  if (l.length === 1 && (l[0] === "non" || l[0] === "personne")) return false;
  if (l.length === 1 && (l[0] === "tous" || l[0] === "oui")) return true;
  if (u.role === "kevin" || u.role === "admin") return true;
  return l.indexOf(s6tNorm_(u.prenom)) >= 0;
}
function s6tDirection_(u) {
  if (!u) return false;
  if (u.role === "kevin" || u.role === "admin") return true;
  if (typeof sante6Direction_ === "function") { try { return !!sante6Direction_(u); } catch (e) { return false; } }
  var v = typeof reglageApi_ === "function" ? reglageApi_("sante.v6.direction", "") : "";
  if (typeof S6 !== "undefined" && S6 && S6.C && typeof S6.C.direction === "function") return !!S6.C.direction(v, u.prenom, u.role);
  return s6tListe_(v === "" ? S6T_DIRECTION_DEFAUT : v).map(s6tNorm_).indexOf(s6tNorm_(u.prenom)) >= 0;
}
/* la v6 est-elle fermée pour tout le monde (« non ») ? Alors la veille ne calcule rien et n'envoie rien. */
function s6tFermePourTous_() {
  var v = typeof reglageApi_ === "function" ? reglageApi_("sante.v6.ouvert_pour", "") : "";
  var l = s6tListe_(v).map(s6tNorm_);
  return l.length === 1 && (l[0] === "non" || l[0] === "personne");
}

/* ---------- paquet, déclencheurs, fiches ---------- */
function s6tPaquet_() {
  if (typeof sante6Paquet_ !== "function") return null;
  try { var p = sante6Paquet_(); return p && typeof p === "object" ? p : null; } catch (e) { return null; }
}
function s6tFiches_(paquet) {
  var a = (paquet && paquet.arbres) || {}, out = [];
  Object.keys(a).forEach(function (k) { var x = a[k] || {}; if (x.type === "T") out.push({ id: String(x.id || k), titre: String(x.titre || "") }); });
  var cle = function (id) { var m = /^T-(\d+)(?:\.(\d+))?([a-z]?)/i.exec(id) || []; return [Number(m[1]) || 0, Number(m[2]) || 0, String(m[3] || "")]; };
  return out.sort(function (x, y) { var a1 = cle(x.id), b1 = cle(y.id); return a1[0] - b1[0] || a1[1] - b1[1] || (a1[2] < b1[2] ? -1 : a1[2] > b1[2] ? 1 : 0); });
}
/* opérateur de comparaison écrit dans le paquet : « >= », « < »… ; « >=/> » = orange / rouge ; un texte (« reste_h < »,
   « baisse_pct_vs_7j ») donne son premier opérateur, sinon celui de la mesure */
function s6tOp_(t) { var m = /(>=|<=|!=|>|<|=)/.exec(String(t || "")); return m ? m[1] : ""; }
function s6tOps_(d) {
  var t = String(d.op || "");
  var parts = t.indexOf("/") >= 0 ? t.split("/") : [t, t];
  return { orange: s6tOp_(d.op_orange) || s6tOp_(parts[0]) || (/hors/.test(parts[0]) ? "hors" : ""), rouge: s6tOp_(d.op_rouge) || s6tOp_(parts[1]) || s6tOp_(parts[0]) };
}
/* déclencheur du paquet (D.10) → forme de travail. Accepte aussi les champs du fichier de travail (reglage_defaut, comparaison)
   et ceux que l'outil du paquet recopie (parametres = reglage_defaut : critères, température, délais du tarissement…).
   État « sans_seuil » : aucun seuil chiffré n'est repris du paquet (seul Kevin en donne un, réglage troupeau.seuils). */
function s6tDecl_(d) {
  var rd = {};
  [d.reglage_defaut, d.parametres, d.params].forEach(function (o) {
    if (o && typeof o === "object" && Object.prototype.toString.call(o) !== "[object Array]") Object.keys(o).forEach(function (k) { rd[k] = o[k]; });
  });
  var params = {};
  Object.keys(rd).forEach(function (k) { if (["orange", "rouge", "comparaison", "unite"].indexOf(k) < 0) params[k] = rd[k]; });
  var etat = String(d.etat || "actif"), lu = function (v, w) { return v !== undefined ? v : (w !== undefined ? w : null); };
  var orange = lu(d.orange, rd.orange), rouge = lu(d.rouge, rd.rouge);
  if (etat === "sans_seuil") { orange = null; rouge = null; }
  var fen = s6tNum_(d.fenetre_j);
  var x = { id: String(d.id || ""), fiche: String(d.fiche || String(d.id || "").split("/")[0]), titre: String(d.titre || d.indicateur || d.id || ""),
    mesure: String(d.mesure || ""), fenetre_j: fen !== null ? fen : s6tNum_(params.fenetre_j), op: d.op || rd.comparaison || "", op_orange: d.op_orange || "", op_rouge: d.op_rouge || "",
    orange: orange, rouge: rouge,
    unite: String(d.unite || rd.unite || ""), params: params, texte_source: String(d.texte_source || d.texte_seuil_pdf || ""), page_pdf: s6tNum_(d.page_pdf),
    passages: s6tListe_(d.passages || []).map(s6tHeure_).filter(String), etat: etat, routine: d.routine === true,
    origine: String(d.origine_seuil || rd.origine_seuil || "") };
  return x;
}
function s6tDeclencheurs_(paquet) {
  var l = (paquet && Object.prototype.toString.call(paquet.declencheurs) === "[object Array]") ? paquet.declencheurs : [];
  return l.filter(function (d) { return d && d.id; }).map(s6tDecl_);
}
/* seuils choisis par Kevin (réglage troupeau.seuils, écrit par « Santé · à régler ») : clé = id du déclencheur (casse tolérée) ;
   valeur {orange?, rouge?, jours?, choix?, params?} */
function s6tSeuilsKevin_() {
  var t = typeof reglageApi_ === "function" ? String(reglageApi_("troupeau.seuils", "") || "") : "", o = {};
  if (!/^\s*\{/.test(t)) return o;
  try { var j = JSON.parse(t); Object.keys(j || {}).forEach(function (k) { if (j[k] && typeof j[k] === "object") o[s6tNorm_(k)] = j[k]; }); } catch (e) { /* JSON refusé à l'écriture : rien */ }
  return o;
}
/* seuil d'un déclencheur choisi par Kevin → {orange, rouge, jours, params} (chiffres seulement) | null.
   Une case cochée sans chiffre (« choix ») ne vaut un seuil que si l'option cochée porte elle-même ses chiffres dans le paquet
   (bloc direction, questions de type seuil) : un texte seul n'est JAMAIS changé en chiffre ici. */
function s6tSeuilKevin_(d, K, paquet) {
  var k = K[s6tNorm_(d.id)];
  if (!k) return null;
  var chiffre = function (v) { return s6tNum_(v); };
  var o = { orange: chiffre(k.orange), rouge: chiffre(k.rouge), jours: s6tNum_(k.jours), params: k.params && typeof k.params === "object" ? k.params : null };
  if (o.orange === null && o.rouge === null && k.choix !== undefined && k.choix !== null && k.choix !== "") {
    var qs = (paquet && paquet.direction && Object.prototype.toString.call(paquet.direction.questions) === "[object Array]") ? paquet.direction.questions : [];
    qs.forEach(function (q) {
      if (!q || s6tNorm_(q.declencheur) !== s6tNorm_(d.id)) return;
      (q.options || []).forEach(function (op) {
        if (!op || String(op.code) !== String(k.choix)) return;
        if (chiffre(op.orange) !== null) o.orange = op.orange;
        if (chiffre(op.rouge) !== null) o.rouge = op.rouge;
        if (o.jours === null) o.jours = s6tNum_(op.jours !== undefined ? op.jours : op.fenetre_j);
      });
    });
  }
  return o.orange === null && o.rouge === null && o.jours === null && !o.params ? null : o;
}
/* fiches de routine (rappels de Ma journée, pas d'alerte à l'écran) : marquées dans le paquet (routine: true), sinon titre de la fiche
   qui dit « routine » ou « de chaque jour », ou titre du déclencheur « Rappel » */
function s6tEstRoutine_(d, paquet) {
  if (d.routine) return true;
  var f = paquet && paquet.arbres && paquet.arbres[d.fiche], t = s6tNorm_(f && f.titre);
  return /routine|de chaque jour/.test(t) || /^rappel\b/.test(s6tNorm_(d.titre));
}

/* passage en cours (réglage troupeau.passages) : le dernier passé aujourd'hui, sinon le premier de la journée */
function s6tPassages_() { var l = s6tListe_(typeof reglageApi_ === "function" ? reglageApi_("troupeau.passages", S6T_PASSAGES_DEFAUT) : S6T_PASSAGES_DEFAUT).map(s6tHeure_).filter(String).sort(); return l.length ? l : ["05:00", "13:00", "17:00"]; }
function s6tPassage_(d) {
  var hm = s6tHm_(d), l = s6tPassages_(), p = l[0];
  l.forEach(function (x) { if (x <= hm) p = x; });
  return p;
}

/* ---------- données : chaque source lue au plus une fois par calcul ; illisible = null (donnée absente) ---------- */
function s6tDonnees_(maintenant, paquet) {
  var D = { maintenant: maintenant, jour: s6tJour_(maintenant), paquet: paquet, _c: {} };
  D.lire = function (nom) {
    if (Object.prototype.hasOwnProperty.call(D._c, nom)) return D._c[nom];
    var v = null;
    try { v = S6T_SOURCES[nom] ? S6T_SOURCES[nom](D) : null; } catch (e) { v = null; D.panne = true; }
    D._c[nom] = v === undefined ? null : v;
    return D._c[nom];
  };
  return D;
}
function s6tFeuille_(nom) { return SpreadsheetApp.getActive().getSheetByName(nom); }
/* lignes d'un onglet (les n dernières) en objets par nom de colonne */
function s6tLignes_(nom, n) {
  var sh = s6tFeuille_(nom);
  if (!sh || sh.getLastRow() < 2) return sh ? [] : null;
  var nc = sh.getLastColumn(), h = sh.getRange(1, 1, 1, nc).getValues()[0].map(function (x) { return String(x).trim(); });
  var k = Math.min(sh.getLastRow() - 1, n || 1000), v = sh.getRange(sh.getLastRow() - k + 1, 1, k, nc).getValues();
  return v.map(function (r) { var o = {}; h.forEach(function (c, i) { if (c) o[c] = r[i]; }); return o; });
}
var S6T_SOURCES = {
  liste: function () { if (typeof santeApi_ !== "function") return null; var l = santeApi_(); return l && !l.erreur && l.vaches ? l : null; },
  kpi_jours: function () {
    if (typeof kpiLireTable_ !== "function") return null;
    var t = kpiLireTable_(), j = t && t.jours; if (!j) return null;
    return { jours: j, dates: Object.keys(j).sort() };
  },
  kpi_mois: function () { return typeof kpiLireMois_ === "function" ? kpiLireMois_() : null; },
  soins: function () { return typeof santeSoinsLire_ === "function" ? santeSoinsLire_(3000) : null; },
  horizon: function () { return typeof santeHorizonLignesOnglet_ === "function" ? santeHorizonLignesOnglet_(62) : null; },
  soins6: function () { return typeof sante6Soins_ === "function" ? (sante6Soins_(62) || []) : null; },
  signales: function () { return s6tLignes_("Sante_signales", 600); },
  revisites: function () { return s6tLignes_("Sante_revisites", 600); },
  traces6: function () { return s6tLignes_("Sante6_traces", 1500); },
  /* historique des alertes déjà gardé par le serveur (onglet Sante6_troupeau : une ligne par jour et par déclencheur allumé) ;
     les 1500 dernières lignes couvrent largement 21 jours. null = onglet pas encore créé. Même classeur : aucune lecture Drive. */
  historique_alertes: function () { return s6tLignes_(S6T_ONGLET, 1500); },
  veaux: function () { return typeof veauxFicheLire_ === "function" ? veauxFicheLire_() : null; },
  naissances: function () { return s6tLignes_("Veaux – naissances", 300); },
  refus: function () { return typeof refus_duJour_ === "function" ? refus_duJour_() : null; },
  repro: function () { return typeof reproDonnees_ === "function" ? reproDonnees_(false) : null; },
  echecs: function () { if (typeof kpiDetailEchecs_ !== "function") return null; var e = kpiDetailEchecs_(); return e && !e.vide ? e : null; }
};

/* ---------- lecture des KPI ---------- */
/* dernière valeur d'un KPI jour (jusqu'à aujourd'hui compris, ou avant aujourd'hui si complet) → {date, v} | null */
function s6tKpiDernier_(D, id, avantAujourdhui) {
  var K = D.lire("kpi_jours"); if (!K) return null;
  for (var i = K.dates.length - 1; i >= 0; i--) {
    var d = K.dates[i]; if (d > D.jour || (avantAujourdhui && d >= D.jour)) continue;
    var v = K.jours[d] && K.jours[d].v ? K.jours[d].v[id] : undefined;
    if (v !== undefined && v !== null && isFinite(v)) return { date: d, v: v };
  }
  return null;
}
/* moyenne d'un KPI jour sur n jours AVANT la date d (exclue) ; il faut au moins la moitié des jours */
function s6tKpiMoyenne_(D, id, d, n) {
  var K = D.lire("kpi_jours"); if (!K) return null;
  var s = 0, k = 0;
  for (var i = 1; i <= n; i++) { var x = K.jours[s6tDecale_(d, -i)]; var v = x && x.v ? x.v[id] : undefined; if (v !== undefined && v !== null && isFinite(v)) { s += v; k++; } }
  return k >= Math.ceil(n / 2) ? s / k : null;
}
function s6tKpiMois_(D, id) {
  var M = D.lire("kpi_mois"); if (!M) return null;
  var mois = D.jour.slice(0, 7), avant = s6tDecale_(mois + "-01", -1).slice(0, 7);
  var m = M[mois] && M[mois][id] !== undefined ? mois : (M[avant] && M[avant][id] !== undefined ? avant : "");
  if (!m) return null;
  var def = typeof kpiDefMois_ === "function" ? kpiDefMois_(id) : null;
  return { mois: m, v: M[m][id], nb: def && def.nb && M[m][def.nb] !== undefined ? M[m][def.nb] : null, courant: m === mois };
}
function s6tVachesTraites_(D) { return s6tKpiDernier_(D, "vaches", false); }
var S6T_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
function s6tMoisTexte_(m) { var p = String(m).split("-"); return S6T_MOIS[Number(p[1]) - 1] || m; }

/* ---------- cas comptés dans une fenêtre (vaches différentes) : Horizon + soins de l'appli + soins v6 ---------- */
/* genre : « mammite » (clinique), « pied », « panaris », « tout » ; depuis = date incluse */
function s6tCarteGenre_(D, code) {
  var c = propreApi_(D.paquet && D.paquet.cartes, code);
  if (!c) return "";
  var app = s6tNorm_(c.appareil), nom = s6tNorm_(c.nom);
  if (app === "mamelle" && /mammite/.test(nom) && !/subclinique|tarissement/.test(nom)) return "mammite";
  if (app === "pieds") return /panaris|phlegmon/.test(nom) ? "panaris" : "pied";
  return app;
}
function s6tTexteGenre_(t) {
  t = s6tNorm_(t);
  if (/mammite|mamite/.test(t) && !/subclinique|tarissement|taris/.test(t)) return "mammite";
  if (/panaris|phlegmon/.test(t)) return "panaris";
  if (/boit|boiterie|pied|dermatite|mortellaro|fourbure|ulcere de sole|ligne blanche|onglon|sole|limace/.test(t)) return "pied";
  return "";
}
function s6tCas_(D, genre, depuis) {
  var cas = [], ok = false, aj = function (animal, date, src) { if (date && date >= depuis && date <= D.jour && animal) cas.push({ animal: s6tAnimal_(animal), date: date, src: src }); };
  var vise = function (g) { return genre === "tout" || g === genre || (genre === "pied" && g === "panaris"); };
  var H = D.lire("horizon");
  if (H) { ok = true; H.forEach(function (l) { if (vise(s6tTexteGenre_(l.maladie))) aj(l.animal, s6tJourCellule_(l.date), "Horizon"); }); }
  var S = D.lire("soins");
  if (S) {
    ok = true;
    S.forEach(function (s) {
      var g = s6tCarteGenre_(D, s.fiche) || s6tTexteGenre_([s.probleme_nom, s.probleme, s.fiche_titre, s.hypothese].join(" "));
      if (genre === "tout" || vise(g)) aj(s.animal, s6tJourCellule_(s.date), "appli");
    });
  }
  var S6s = D.lire("soins6");
  if (S6s) {
    ok = true;
    S6s.forEach(function (s) {
      var g = s6tCarteGenre_(D, s.carte || s.fiche);
      if (genre === "tout" || vise(g)) aj(s.animal || s.numero, s6tJourCellule_(s.date || s.cree_le || s.valide_le), "appli");
    });
  }
  if (genre === "pied" || genre === "tout") {
    var G = D.lire("signales");
    if (G) { ok = true; G.forEach(function (g) { if (genre === "tout" || /boit|pied/.test(s6tNorm_([g["Motifs"], g["Motifs (texte)"]].join(" ")))) aj(g["Animal"], s6tJourCellule_(g["Date"]), "signalé"); }); }
  }
  if (!ok) return null;
  var animaux = s6tAnimaux_(cas.map(function (c) { return c.animal; }));
  return { n: animaux.length, animaux: animaux, cas: cas };
}
function s6tFenetre_(P) { return P.jours !== null && P.jours !== undefined ? P.jours : P.decl.fenetre_j; }

/* ---------- veaux ---------- */
function s6tVeauxMalades_(D, re) {
  var V = D.lire("veaux"); if (!V) return null;
  return V.filter(function (v) { return v.maladeDepuis && (!re || re.test(s6tNorm_(v.signes))); });
}
var S6T_RE_RESPI = /respire|tousse|toux|pneumon/;

/* animaux vraiment concernés par l'alerte : ceux qui atteignent eux-mêmes le seuil (rouge, sinon orange) ; l = [{v: numéro, n}] */
function s6tAuSeuil_(l, P) {
  var s = [P.rouge, P.orange].map(s6tNum_).filter(function (x) { return x !== null; }), max = l.reduce(function (m, x) { return Math.max(m, x.n); }, 0);
  var x = s.filter(function (y) { return max >= y; })[0];
  return l.filter(function (y) { return y.n >= (x === undefined ? max : x); }).map(function (y) { return y.v; });
}

/* ---------- REGISTRE DES MESURES : (D, P) → {valeur, detail, …} | null ----------
   P = {decl, params, jours (réglage de Kevin ou fenêtre du paquet), orange, rouge}. Aucun seuil ici : la comparaison est faite
   par s6tEvaluer_ avec les seuils du paquet ou de Kevin. Une mesure qui a besoin d'un nombre qui manque rend {sans_seuil, raison}. */
var S6T_MESURES = {
  /* T-1 : vaches de la liste du passage en alerte (lait, rumination, ingestion vs leur normale) ÷ vaches traites */
  pct_vaches_alerte_lot: function (D, P) {
    var L = D.lire("liste"), V = s6tVachesTraites_(D), cr = P.params.criteres;
    if (!cr || typeof cr !== "object") return { sans_seuil: true, raison: "critères « en alerte » pas dans les données de la fiche" };
    if (!L || !V || !(V.v > 0)) return null;
    var pc = function (x, n) { return x !== null && x !== undefined && n ? (x - n) / n * 100 : null; }, liste = [];
    L.vaches.forEach(function (v) {
      var m = (v.mesures && v.mesures.dernieres_24h) || {}, n = v.normale || {}, raisons = [];
      [["lait", "lait_pct"], ["rumination", "rumination_pct"], ["ingestion", "ingestion_pct"]].forEach(function (c) {
        var s = s6tNum_(cr[c[1]]), x = pc(s6tNum_(m[c[0]]), s6tNum_(n[c[0]]));
        if (s !== null && x !== null && x <= s) raisons.push(c[0] + " " + s6tFr_(x, 0) + " %");
      });
      if (raisons.length) liste.push(String(v.numero));
    });
    var val = liste.length * 100 / V.v;
    return { valeur: Math.round(val * 10) / 10, unite: "%", animaux: liste,
      detail: liste.length + " vache(s) sur " + s6tFr_(V.v, 0) + " traites en alerte au passage" + (liste.length ? " (" + s6tQuelques_(liste) + ")" : "") };
  },
  /* T-1 : rumination moyenne du dernier jour complet (KPI « rumination ») */
  rumination_moyenne: function (D, P) {
    var k = s6tKpiDernier_(D, "rumination", true); if (!k) return null;
    return { valeur: Math.round(k.v), unite: "min/j", defaut_op: "<", detail: "rumination moyenne " + s6tFr_(k.v, 0) + " min/j le " + k.date.slice(8, 10) + "/" + k.date.slice(5, 7) };
  },
  /* T-1 : lait des robots d'hier comparé à la moyenne des 7 jours d'avant (baisse en %) */
  lait_baisse_pct_7j: function (D, P) {
    var k = s6tKpiDernier_(D, "lait_l", true); if (!k) return null;
    var m = s6tKpiMoyenne_(D, "lait_l", k.date, 7); if (!m) return null;
    var b = (m - k.v) / m * 100;
    return { valeur: Math.round(b * 10) / 10, unite: "%", defaut_op: ">=", detail: "lait des robots " + s6tFr_(k.v, 0) + " L le " + k.date.slice(8, 10) + "/" + k.date.slice(5, 7) + " : " + (b >= 0 ? "baisse" : "hausse") + " de " + s6tFr_(Math.abs(b)) + " % sur les 7 jours d'avant" };
  },
  /* T-2 : rumination moyenne des 3 derniers jours comparée aux 7 jours d'avant (baisse en %) */
  rumination_baisse_pct: function (D, P) {
    var k = s6tKpiDernier_(D, "rumination", true); if (!k) return null;
    var K = D.lire("kpi_jours"), s = 0, n = 0;
    for (var i = 0; i < 3; i++) { var x = K.jours[s6tDecale_(k.date, -i)]; if (x && x.v && isFinite(x.v.rumination)) { s += x.v.rumination; n++; } }
    var m = s6tKpiMoyenne_(D, "rumination", s6tDecale_(k.date, -2), 7); if (!n || !m) return null;
    var b = (m - s / n) / m * 100;
    return { valeur: Math.round(b * 10) / 10, unite: "%", defaut_op: ">=", detail: "rumination des 3 derniers jours " + s6tFr_(s / n, 0) + " min/j : " + (b >= 0 ? "baisse" : "hausse") + " de " + s6tFr_(Math.abs(b)) + " % sur les 7 jours d'avant" };
  },
  /* T-3 : TB et TB/TP du tank (Infolabo, KPI « tb », « tp ») ; T-7.1 : cellules du tank */
  tb_tank: function (D) { var k = s6tKpiDernier_(D, "tb", false); return k ? { valeur: k.v, unite: "g/kg", defaut_op: "<", detail: "TB du tank " + s6tFr_(k.v, 1) + " g/kg (" + k.date.slice(8, 10) + "/" + k.date.slice(5, 7) + ")" } : null; },
  tb_tp_tank: function (D) {
    var K = D.lire("kpi_jours"); if (!K) return null;
    for (var i = K.dates.length - 1; i >= 0; i--) {
      var d = K.dates[i], v = K.jours[d] && K.jours[d].v; if (d > D.jour || !v) continue;
      if (isFinite(v.tb) && isFinite(v.tp) && v.tp > 0) { var r = v.tb / v.tp; return { valeur: Math.round(r * 100) / 100, defaut_op: "<", detail: "TB/TP du tank " + s6tFr_(r, 2) + " (" + d.slice(8, 10) + "/" + d.slice(5, 7) + ")" }; }
    }
    return null;
  },
  cellules_tank: function (D) { var k = s6tKpiDernier_(D, "cellules", false); return k ? { valeur: k.v, unite: "000/mL", defaut_op: ">", detail: "cellules du tank " + s6tFr_(k.v, 0) + " 000/mL (" + k.date.slice(8, 10) + "/" + k.date.slice(5, 7) + ")" } : null; },
  /* santé du mois (Kpi.gs, « KPI – mois ») : P.params.kpi = id du KPI (mammites_pct, metrites_pct…) */
  kpi_mois: function (D, P) {
    var id = P.params.kpi; if (!id) return null;
    var k = s6tKpiMois_(D, id); if (!k) return null;
    return { valeur: k.v, defaut_op: ">=", detail: s6tFr_(k.v) + (P.decl.unite ? " " + P.decl.unite : "") + " en " + s6tMoisTexte_(k.mois) + (k.nb !== null ? " (" + s6tFr_(k.nb, 0) + " cas)" : "") + (k.courant ? "" : " (mois fini)") };
  },
  /* T-7.1 : mammites cliniques du mois en % des vaches traites : santé du mois (PC) et cas de ce mois (Horizon + appli), le plus haut */
  pct_mammites_mois: function (D, P) {
    var k = s6tKpiMois_(D, "mammites_pct"), V = s6tVachesTraites_(D), c = s6tCas_(D, "mammite", D.jour.slice(0, 8) + "01");
    var calc = c && V && V.v > 0 ? c.n * 100 / V.v : null;
    var kv = k && k.courant ? k.v : null;
    if (kv === null && calc === null) return null;
    var v = Math.max(kv === null ? -1 : kv, calc === null ? -1 : calc);
    var d = [];
    if (calc !== null) d.push(c.n + " vache(s) en mammite ce mois sur " + s6tFr_(V.v, 0) + " traites" + (c.n ? " (" + s6tQuelques_(c.animaux) + ")" : ""));
    if (kv !== null) d.push("santé du mois : " + s6tFr_(kv) + " %");
    return { valeur: Math.round(v * 10) / 10, unite: "%", defaut_op: ">=", animaux: c ? c.animaux : [], hausse: kv, detail: s6tFr_(v) + " % des vaches · " + d.join(" · ") };
  },
  /* T-7.1 : nouvelles mammites cliniques (vaches différentes) sur la fenêtre (jours : paquet ou réglage de Kevin) */
  mammites_cliniques: function (D, P) {
    var j = s6tFenetre_(P); if (!(j > 0)) return { sans_seuil: true, raison: "nombre de jours à fixer" };
    var c = s6tCas_(D, "mammite", s6tDecale_(D.jour, -(j - 1))); if (!c) return null;
    return { valeur: c.n, defaut_op: ">=", animaux: c.animaux, detail: c.n + " vache(s) en mammite en " + j + " jour(s)" + (c.n ? " (" + s6tQuelques_(c.animaux) + ")" : "") };
  },
  /* T-8a : nouvelles boiteries, panaris (vaches différentes) sur la fenêtre */
  boiteries_nouvelles: function (D, P) {
    var j = s6tFenetre_(P); if (!(j > 0)) return { sans_seuil: true, raison: "nombre de jours à fixer" };
    var c = s6tCas_(D, "pied", s6tDecale_(D.jour, -(j - 1))); if (!c) return null;
    return { valeur: c.n, defaut_op: ">=", animaux: c.animaux, detail: c.n + " vache(s) qui boitent en " + j + " jour(s)" + (c.n ? " (" + s6tQuelques_(c.animaux) + ")" : "") };
  },
  panaris: function (D, P) {
    var j = s6tFenetre_(P); if (!(j > 0)) return { sans_seuil: true, raison: "nombre de jours à fixer" };
    var c = s6tCas_(D, "panaris", s6tDecale_(D.jour, -(j - 1))); if (!c) return null;
    return { valeur: c.n, defaut_op: ">=", animaux: c.animaux, detail: c.n + " panaris en " + j + " jour(s)" + (c.n ? " (" + s6tQuelques_(c.animaux) + ")" : "") };
  },
  /* T-9a : animaux malades (soins, signalés, veaux notés malades) et morts (sorties d'Horizon) sur la fenêtre */
  animaux_malades: function (D, P) {
    var j = s6tFenetre_(P); if (!(j > 0)) return { sans_seuil: true, raison: "nombre de jours à fixer" };
    var depuis = s6tDecale_(D.jour, -(j - 1)), c = s6tCas_(D, "tout", depuis), V = D.lire("veaux");
    if (!c && !V) return null;
    var l = c ? c.animaux.slice() : [];
    (V || []).forEach(function (v) { var d = s6tJourCellule_(v.maladeDepuis); if (d && d >= depuis && d <= D.jour) l.push("veau " + v.numero); });
    l = s6tAnimaux_(l);
    return { valeur: l.length, defaut_op: ">=", animaux: l, detail: l.length + " animal(aux) malade(s) en " + j + " jour(s)" + (l.length ? " (" + s6tQuelques_(l) + ")" : "") };
  },
  animaux_morts: function (D, P) {
    var j = s6tFenetre_(P); if (!(j > 0)) return { sans_seuil: true, raison: "nombre de jours à fixer" };
    var R = D.lire("repro"); if (!R || !R.sorties) return null;
    var depuis = s6tDecale_(D.jour, -(j - 1)), l = [];
    R.sorties.forEach(function (s) { var d = s6tJourCellule_(s[0]); if (d >= depuis && d <= D.jour && /mort|equarri|euthan/.test(s6tNorm_(s[3]))) l.push(String(s[1])); });
    return { valeur: l.length, defaut_op: ">=", animaux: l, detail: l.length + " animal(aux) mort(s) en " + j + " jour(s) (sorties Horizon)" };
  },
  /* T-1 : vaches à température rectale ≥ P.params.temperature_c (diagnostics v6, contrôles courts) sur la fenêtre */
  vaches_temperature_haute: function (D, P) {
    var t = s6tNum_(P.params.temperature_c), j = s6tFenetre_(P);
    if (t === null) return { sans_seuil: true, raison: "température pas dans les données de la fiche" };
    if (!(j > 0)) return { sans_seuil: true, raison: "nombre de jours à fixer" };
    var T6 = D.lire("traces6"), R = D.lire("revisites"); if (!T6 && !R) return null;
    var depuis = s6tDecale_(D.jour, -(j - 1)), l = [];
    (T6 || []).forEach(function (r) {
      var d = s6tJourCellule_(r["Horodatage"]); if (!d || d < depuis || d > D.jour) return;
      var m = {}; try { m = JSON.parse(String(r["Mesures (JSON)"] || "{}")) || {}; } catch (e) { m = {}; }
      if (s6tNum_(m.temperature_rectale) !== null && s6tNum_(m.temperature_rectale) >= t) l.push(r["Animal"]);
    });
    (R || []).forEach(function (r) { var d = s6tJourCellule_(r["Date"] || r["Horodatage"]); if (d && d >= depuis && d <= D.jour && s6tNum_(r["T° rectale"]) !== null && s6tNum_(r["T° rectale"]) >= t) l.push(r["Animal"]); });
    l = s6tAnimaux_(l);
    return { valeur: l.length, defaut_op: ">=", animaux: l, detail: l.length + " vache(s) à " + s6tFr_(t, 1) + " °C ou plus en " + j + " jour(s)" + (l.length ? " (" + s6tQuelques_(l) + ")" : "") };
  },
  /* T-5/D2 : écart (plus haut − plus bas) de l'urée du tank sur la fenêtre (fenêtre = paquet ou Kevin), en mg/L.
     Donnée : KPI « KPI – jours », clé « uree » (Infolabo) ; moins de 2 valeurs sur la fenêtre = donnée absente. */
  uree_tank: function (D, P) {
    var j = s6tFenetre_(P); if (!(j > 0)) return { sans_seuil: true, raison: "nombre de jours à fixer" };
    var K = D.lire("kpi_jours"); if (!K) return null;
    var depuis = s6tDecale_(D.jour, -(j - 1)), bas = null, haut = null, n = 0;
    K.dates.forEach(function (d) {
      if (d < depuis || d > D.jour) return;
      var v = K.jours[d] && K.jours[d].v, u = v ? s6tNum_(v.uree) : null;
      if (u === null || u < 0) return;
      n++; if (bas === null || u < bas.u) bas = { u: u, d: d }; if (haut === null || u > haut.u) haut = { u: u, d: d };
    });
    if (n < 2) return null;
    var ecart = Math.round((haut.u - bas.u) * 1e6) / 1e6, jm = function (x) { return x.d.slice(8, 10) + "/" + x.d.slice(5, 7); };
    return { valeur: ecart, unite: "mg/L", defaut_op: ">=", detail: "urée du tank : écart de " + s6tFr_(ecart, 0) + " mg/L en " + j + " jour(s) (de " + s6tFr_(bas.u, 0) + " le " + jm(bas) + " à " + s6tFr_(haut.u, 0) + " le " + jm(haut) + ")" };
  },
  /* T-6/D2 : nombre de FICHES T différentes en alerte orange ou rouge sur la fenêtre (21 jours : paquet ou Kevin), d'après
     l'historique gardé (onglet Sante6_troupeau) et les alertes du calcul en cours (D.alertesJour). Sa propre alerte ne compte pas. */
  troubles_en_serie: function (D, P) {
    var j = s6tFenetre_(P); if (!(j > 0)) return { sans_seuil: true, raison: "nombre de jours à fixer" };
    var H = D.lire("historique_alertes"), A = D.alertesJour;
    if (H === null && !A) return null;
    var depuis = s6tDecale_(D.jour, -(j - 1)), moi = s6tNorm_(P.decl.id), fiches = {};
    var ajoute = function (decl, fiche, niveau, jour) {
      niveau = s6tNorm_(niveau);
      if ((niveau !== "orange" && niveau !== "rouge") || !fiche || !jour || jour < depuis || jour > D.jour || s6tNorm_(decl) === moi) return;
      fiches[String(fiche)] = true;
    };
    (H || []).forEach(function (l) { ajoute(l["Déclencheur"], l["Fiche"], l["Niveau"], s6tJourCellule_(l["Jour"])); });
    (A || []).forEach(function (a) { ajoute(a.declencheur, a.fiche, a.niveau, D.jour); });
    var l = Object.keys(fiches).sort();
    return { valeur: l.length, defaut_op: ">=", qui: l, detail: l.length + " fiche(s) en alerte orange ou rouge en " + j + " jours" + (l.length ? " (" + l.join(", ") + ")" : "") };
  },
  /* T-10a/D1 : compteur d'eau = relevé à la main, jamais d'alerte automatique (choix de Kevin) */
  eau_compteur: function () { return { manuel: true }; },
  /* T-11a : veaux notés malades avec une toux ou une gêne respiratoire (pneumonie soignée), en ce moment */
  veaux_pneumonie: function (D) {
    var l = s6tVeauxMalades_(D, S6T_RE_RESPI); if (!l) return null;
    return { valeur: l.length, defaut_op: ">=", animaux: l.map(function (v) { return v.numero; }),
      detail: l.length + " veau(x) soigné(s) pour une pneumonie" + (l.length ? " (" + s6tQuelques_(l.map(function (v) { return v.numero + (v.emplacement ? " · " + v.emplacement : ""); })) + ")" : "") };
  },
  /* T-11a : veaux du même lot qui toussent ou ont de la fièvre (le plus touché des emplacements de type « case » ; les niches ensemble) */
  veaux_toux_fievre_lot: function (D) {
    var l = s6tVeauxMalades_(D, /respire|tousse|toux|fievre/); if (!l) return null;
    var g = {};
    l.forEach(function (v) { var e = /niche/.test(s6tNorm_(v.emplacement)) || !v.emplacement ? "niches" : String(v.emplacement); (g[e] = g[e] || []).push(v.numero); });
    var max = 0, lot = "";
    Object.keys(g).forEach(function (k) { if (g[k].length > max) { max = g[k].length; lot = k; } });
    return { valeur: max, defaut_op: ">=", animaux: g[lot] || [], detail: max ? max + " veau(x) qui toussent ou ont de la fièvre (" + lot + " : " + s6tQuelques_(g[lot]) + ")" : "aucun veau qui tousse" };
  },
  /* T-11b : veau en soins depuis n jours (P.orange) sans « mieux » au dernier suivi */
  veau_pas_mieux: function (D, P) {
    var l = s6tVeauxMalades_(D, null); if (!l) return null;
    var max = 0, qui = [], vus = [];
    l.forEach(function (v) {
      var d0 = s6tJourCellule_(v.traitDebut) || s6tJourCellule_(v.maladeDepuis); if (!d0 || /^mieux/i.test(String(v.dernierSuivi || ""))) return;
      var j = s6tEcartJours_(d0, D.jour); if (j > max) max = j; if (j >= 1) { qui.push(v.numero + " (" + j + " j)"); vus.push({ v: String(v.numero), n: j }); }
    });
    return { valeur: max, defaut_op: ">=", qui: s6tAuSeuil_(vus, P), detail: max ? "veau(x) pas mieux : " + s6tQuelques_(qui) : "aucun veau en soins sans amélioration" };
  },
  /* T-15 : échecs de BRANCHEMENT (connexion ratée) par vache, dernier jour complet (export des traites, Kpi.gs) */
  echecs_branchement_vache: function (D, P) {
    var E = D.lire("echecs"); if (!E || !E.lignes) return null;
    var max = 0, qui = [];
    E.lignes.forEach(function (l) {
      var n = 0;
      String(l[2] || "").split(/,\s*/).forEach(function (t) { var m = /^(.*?)(?:\s*×\s*(\d+))?$/.exec(t.trim()); if (m && /connex|branch/.test(s6tNorm_(m[1]))) n += Number(m[2] || 1); });
      if (n > max) max = n; if (n) qui.push({ v: String(l[0]), n: n });
    });
    qui.sort(function (a, b) { return b.n - a.n; });
    return { valeur: max, defaut_op: ">=", animaux: qui.map(function (x) { return x.v; }), qui: s6tAuSeuil_(qui, P), hausse: max, detail: (E.titre || "échecs de branchement") + (qui.length ? " : " + s6tQuelques_(qui.map(function (x) { return x.v + " (" + x.n + ")"; }), 6) : " : aucun") };
  },
  /* T-2 : auge vide avant la distribution : plus petit reste du jour (heures de ration) des refus saisis */
  auge_vide: function (D) {
    var R = D.lire("refus"); if (!R) return null;
    var min = null, lot = "";
    Object.keys(R).forEach(function (k) { var r = R[k] || {}; var m = s6tNum_(r.resteMin); if (m !== null && (min === null || m < min)) { min = m; lot = k; } });
    if (min === null) return null;
    return { valeur: Math.round(min / 6) / 10, unite: "h", defaut_op: "<", detail: "plus petit reste à l'auge : " + s6tFr_(min / 60, 1) + " h de ration (" + lot + ")" };
  },
  /* T-13 (routine) : naissances des dernières 24 h : Brix du colostrum, risque de défaut de transfert d'immunité */
  colostrum_brix: function (D) {
    var N = D.lire("naissances"); if (!N) return null;
    var hier = s6tDecale_(D.jour, -1), min = null, qui = [];
    N.forEach(function (r) { var d = s6tJourCellule_(r["Date"] || r["Horodatage"]); var b = s6tNum_(r["Brix colostrum (%)"]); if (d >= hier && d <= D.jour && b !== null) { if (min === null || b < min) min = b; qui.push((r["Veau"] || r["N° de boucle"] || r["Mère"] || "?") + " : " + s6tFr_(b, 0) + " %"); } });
    if (min === null) return null;
    return { valeur: min, unite: "%", defaut_op: "<", detail: "Brix du colostrum (24 h) : " + s6tQuelques_(qui, 6) };
  },
  transfert_immunite: function (D, P) {
    var s = P.orange && typeof P.orange === "object" ? P.orange : null;
    if (!s || (s6tNum_(s.heures) === null && s6tNum_(s.litres) === null && s.sous_la_mere !== true)) return { sans_seuil: true, raison: "repères pas dans les données de la fiche" };
    var N = D.lire("naissances"); if (!N) return null;
    var hier = s6tDecale_(D.jour, -1), qui = [];
    var minutes = function (h) { var m = /(\d{1,2})[:h](\d{2})/.exec(h instanceof Date ? s6tHm_(h) : String(h || "")); return m ? +m[1] * 60 + +m[2] : null; };
    N.forEach(function (r) {
      var d = s6tJourCellule_(r["Date"] || r["Horodatage"]); if (!(d >= hier && d <= D.jour)) return;
      var pb = [], h0 = minutes(r["Heure"]), h1 = minutes(r["Heure colostrum"]), l = s6tNum_(r["Colostrum bu (L)"]);
      if (s6tNum_(s.heures) !== null && h0 !== null && h1 !== null) { var e = (h1 - h0 + 1440) % 1440; if (e > s.heures * 60) pb.push("1er repas après " + s6tFr_(e / 60, 1) + " h"); }
      if (s6tNum_(s.litres) !== null && l !== null && l < s.litres) pb.push(s6tFr_(l, 1) + " L bus");
      if (s.sous_la_mere === true && /sous la mere/.test(s6tNorm_(r["Façon"]))) pb.push("a tété sa mère");
      if (pb.length) qui.push((r["Veau"] || r["N° de boucle"] || r["Mère"] || "?") + " : " + pb.join(", "));
    });
    return { valeur: qui.length, niveau: qui.length ? "orange" : null, detail: qui.length ? s6tQuelques_(qui, 4) : "aucun veau à risque (24 h)" };
  },
  /* T-12 (routine) : vaches dont le tarissement (P.params.jours_avant_terme avant le vêlage prévu) tombe dans les P.params.liste_jours_avant jours */
  tarir_bientot: function (D, P) {
    var a = s6tNum_(P.params.jours_avant_terme), b = s6tNum_(P.params.liste_jours_avant);
    if (a === null || b === null) return { sans_seuil: true, raison: "délais du tarissement pas dans les données de la fiche" };
    var R = D.lire("repro"); if (!R || !R.animaux || !R.colsAnimaux) return null;
    var c = {}; R.colsAnimaux.forEach(function (n, i) { c[n] = i; });
    var l = [];
    R.animaux.forEach(function (x) {
      if (x[c.cat] !== "V" || x[c.prod] !== "L" || x[c.gest] !== "oui" || !x[c.vp]) return;
      var t = s6tDecale_(x[c.vp], -a), e = s6tEcartJours_(D.jour, t);
      if (e <= b) l.push({ n: String(x[c.n]), t: t, e: e });
    });
    l.sort(function (x, y) { return x.e - y.e; });
    return { valeur: l.length, rappel: l.length > 0, animaux: l.map(function (x) { return x.n; }),
      detail: l.length ? "à tarir : " + s6tQuelques_(l.map(function (x) { return x.n + " (" + x.t.slice(8, 10) + "/" + x.t.slice(5, 7) + ")"; }), 10) : "aucune vache à tarir dans les " + b + " jours" };
  },
  /* T-6 (routine) : rappel du profil d'automne, le mois choisi par Kevin (P.params.rappel_mois : 9 = septembre…) */
  rappel_mois: function (D, P) {
    var m = s6tNum_(P.params.rappel_mois); if (m === null) return { sans_seuil: true, raison: "mois du rappel à choisir" };
    var ok = Number(D.jour.slice(5, 7)) === m;
    return { valeur: ok ? 1 : 0, rappel: ok, detail: ok ? "c'est le mois du rappel" : "" };
  }
};
/* Mesures dont la donnée n'existe pas encore dans la base : toujours « sans_donnee » (ce qu'il faut construire : rapport du lot 7) */
["refus_pct_distribue", "mineral_rupture", "rumens_creux_pct", "bouses_liquides_pct", "fraiches_lentes", "bhb_fraiches_pct", "lait_sous_permis",
  "notation_locomotion", "dermatite_pareur", "dermatite_hausse", "pediluve_hauteur", "pediluve_ph", "pediluve_passages",
  "analyse_eau_age", "analyse_eau_resultat", "veaux_temp_lot_pct", "dal_alerte", "tarissement_m05", "notation_trayons_age", "notation_trayons_resultat"]
  .forEach(function (k) { S6T_MESURES[k] = function () { return null; }; });
/* noms de départ du contrat (docs/sante_v6.md § 10) */
S6T_MESURES.boiteries = S6T_MESURES.boiteries_nouvelles;
S6T_MESURES.veaux_malades_lot = S6T_MESURES.veaux_toux_fievre_lot;
S6T_MESURES.morts = S6T_MESURES.animaux_morts;
S6T_MESURES.refus = S6T_MESURES.refus_pct_distribue;

/* Si le paquet ne donne pas la mesure d'un déclencheur, celle-ci (id → mesure ; kpi = id du KPI du mois).
   Ce sont des NOMS de calcul, pas des seuils : les seuils viennent toujours du paquet ou de Kevin. */
var S6T_PAR_ID = {
  "T-1/D1": { mesure: "pct_vaches_alerte_lot" }, "T-1/D2": { mesure: "rumination_moyenne" }, "T-1/D3": { mesure: "lait_baisse_pct_7j" },
  "T-1/D4": { mesure: "vaches_temperature_haute" },
  "T-2/D1": { mesure: "refus_pct_distribue" }, "T-2/D2": { mesure: "auge_vide" }, "T-2/D3": { mesure: "mineral_rupture" },
  "T-2/D4": { mesure: "rumination_baisse_pct" }, "T-2/D5": { mesure: "rumens_creux_pct" },
  "T-3/D1": { mesure: "tb_tank" }, "T-3/D2": { mesure: "tb_tp_tank" }, "T-3/D3": { mesure: "bouses_liquides_pct" },
  "T-4a/D1": { mesure: "kpi_mois", kpi: "fievres_lait_pct" }, "T-4a/D2": { mesure: "kpi_mois", kpi: "non_delivrances_pct" },
  "T-4a/D3": { mesure: "kpi_mois", kpi: "metrites_pct" }, "T-4a/D4": { mesure: "kpi_mois", kpi: "cetoses_pct" },
  "T-4a/D5": { mesure: "kpi_mois", kpi: "caillettes_pct" }, "T-4a/D6": { mesure: "fraiches_lentes" }, "T-4a/D7": { mesure: "bhb_fraiches_pct" },
  "T-5/D1": { mesure: "lait_sous_permis" }, "T-5/D2": { mesure: "uree_tank" },
  "T-6/D1": { mesure: "rappel_mois" }, "T-6/D2": { mesure: "troubles_en_serie" },
  "T-7.1/D1": { mesure: "pct_mammites_mois" }, "T-7.1/D2": { mesure: "mammites_cliniques" }, "T-7.1/D3": { mesure: "cellules_tank" },
  "T-7.1/D4": { mesure: "kpi_mois", kpi: "cellules_300_pct" },
  "T-8a/D1": { mesure: "kpi_mois", kpi: "boiteries_pct" }, "T-8a/D2": { mesure: "boiteries_nouvelles" }, "T-8a/D3": { mesure: "panaris" },
  "T-8a/D4": { mesure: "notation_locomotion" }, "T-8b/D1": { mesure: "dermatite_pareur" }, "T-8b/D2": { mesure: "dermatite_hausse" },
  "T-8c/D1": { mesure: "pediluve_hauteur" }, "T-8c/D2": { mesure: "pediluve_ph" }, "T-8c/D3": { mesure: "pediluve_passages" },
  "T-9a/D1": { mesure: "animaux_morts" }, "T-9a/D2": { mesure: "kpi_mois", kpi: "vaches_mortes" }, "T-9a/D3": { mesure: "kpi_mois", kpi: "avortements" },
  "T-9a/D4": { mesure: "kpi_mois", kpi: "veaux_morts_pct" }, "T-9a/D5": { mesure: "animaux_malades" },
  "T-10a/D1": { mesure: "eau_compteur" }, "T-10b/D1": { mesure: "analyse_eau_age" }, "T-10b/D2": { mesure: "analyse_eau_resultat" },
  "T-11a/D1": { mesure: "veaux_pneumonie" }, "T-11a/D2": { mesure: "veaux_toux_fievre_lot" }, "T-11a/D3": { mesure: "veaux_temp_lot_pct" },
  "T-11a/D4": { mesure: "kpi_mois", kpi: "veaux_respiratoires_pct" }, "T-11b/D1": { mesure: "dal_alerte" }, "T-11b/D2": { mesure: "veau_pas_mieux" },
  "T-12/D1": { mesure: "tarir_bientot" }, "T-12/D2": { mesure: "tarissement_m05" },
  "T-13/D1": { mesure: "colostrum_brix" }, "T-13/D2": { mesure: "transfert_immunite" },
  "T-14/D1": { mesure: "notation_trayons_age" }, "T-14/D2": { mesure: "notation_trayons_resultat" },
  "T-15/D1": { mesure: "echecs_branchement_vache" }
};
function s6tParId_(id) { var k = String(id || "").replace(/\/d(\d+)$/i, "/D$1"); return S6T_PAR_ID[k] || null; }
/* calculs qui comptent des cas sur une durée : leur seuil a besoin d'un nombre de jours (« 5 cas en 7 jours »), choisi par Kevin */
var S6T_MESURES_FENETRE = ["mammites_cliniques", "boiteries_nouvelles", "panaris", "animaux_malades", "animaux_morts", "vaches_temperature_haute", "boiteries", "morts"];
/* Pour l'écran « Santé · à régler » (Sante6Direction.gs) : ce déclencheur du paquet demande-t-il « en combien de jours » ? */
function sante6TroupeauBesoinJours_(decl) {
  if (!decl) return false;
  var d = s6tDecl_(decl), m = s6tParId_(d.id) || {}, nom = S6T_MESURES[d.mesure] ? d.mesure : (m.mesure || d.mesure);
  return S6T_MESURES_FENETRE.indexOf(nom) >= 0;
}

/* ---------- évaluation d'un déclencheur ---------- */
function s6tCompare_(v, op, s) {
  if (s === null || s === undefined || v === null || v === undefined) return false;
  if (Object.prototype.toString.call(s) === "[object Array]") { var a = s6tNum_(s[0]), b = s6tNum_(s[1]); return a !== null && b !== null && (v < a || v > b); }   // plage permise : hors plage
  var x = s6tNum_(s); if (x === null) return false;
  switch (op) { case ">": return v > x; case ">=": return v >= x; case "<": return v < x; case "<=": return v <= x; case "=": return v === x; case "!=": return v !== x; default: return false; }
}
function s6tSeuilUtile_(s) { return s !== null && s !== undefined && (s6tNum_(s) !== null || Object.prototype.toString.call(s) === "[object Array]" || typeof s === "object"); }
function s6tSeuilTexte_(op, s, unite) {
  if (Object.prototype.toString.call(s) === "[object Array]") return "hors de " + s6tFr_(s[0], 1) + " à " + s6tFr_(s[1], 1) + (unite ? " " + unite : "");
  if (typeof s === "object") return "repères de la fiche";
  var mots = { ">": "plus de ", ">=": "", "<": "moins de ", "<=": "", "=": "", "!=": "autre que " };
  return (mots[op] || "") + s6tFr_(s) + (unite ? " " + unite : "") + (op === ">=" ? " ou plus" : op === "<=" ? " ou moins" : "");
}
/* d'où vient le seuil du paquet (champ origine_seuil du fichier des déclencheurs) : la fiche, l'appli (Accueil, Kpi.gs), ou les deux */
function s6tOrigine_(o) {
  var t = s6tNorm_(o);
  if (/^code/.test(t)) return "déjà réglé dans l'appli (Accueil)";
  if (/fiche/.test(t) && /code/.test(t)) return "écrit dans la fiche et réglé dans l'appli";
  return "écrit dans la fiche";
}
/* Évaluation d'un déclencheur → {decl, etat: "alerte"|"rien"|"sans_seuil"|"sans_donnee"|"manuel"|"rappel", niveau, valeur,
   detail, raison, routine, seuil, mesure}. Règles (rien d'inventé) :
   - seuils = ceux du paquet (écrits dans la fiche, ou déjà réglés dans l'appli) ; Kevin peut les remplacer ou les donner
     (troupeau.seuils). Sans seuil : jamais d'alerte (« sans_seuil » = question pour Kevin) ;
   - donnée absente (mesure → null) : « sans_donnee », jamais d'alerte ;
   - « manuel » (fiche ouverte à la main) : reste manuel, sauf si le paquet ou Kevin donne un seuil chiffré (l'outil du paquet
     marque « manuel » une comparaison qu'il ne sait pas écrire, ex. « >=/> ») ou si la mesure est un rappel de routine. */
function s6tEvaluer_(d, D, seuilsK, paquet) {
  var r = { decl: d, etat: "rien", niveau: null, valeur: null, detail: "", raison: "", routine: s6tEstRoutine_(d, paquet), source_seuil: s6tOrigine_(d.origine) };
  var k = s6tSeuilKevin_(d, seuilsK, paquet) || {}, map = s6tParId_(d.id) || {};
  var nomM = S6T_MESURES[d.mesure] ? d.mesure : (map.mesure || d.mesure), f = S6T_MESURES[nomM];
  r.mesure = nomM;
  var params = {}; Object.keys(d.params || {}).forEach(function (x) { params[x] = d.params[x]; });
  if (!params.kpi && map.kpi) params.kpi = map.kpi;
  if (k.params) Object.keys(k.params).forEach(function (x) { params[x] = k.params[x]; });
  var orange = d.orange, rouge = d.rouge;
  if (k.orange !== null && k.orange !== undefined) orange = k.orange;
  if (k.rouge !== null && k.rouge !== undefined) rouge = k.rouge;
  if ((k.orange !== null && k.orange !== undefined) || (k.rouge !== null && k.rouge !== undefined)) r.source_seuil = "choisi par Kevin";
  var aSeuil = s6tSeuilUtile_(orange) || s6tSeuilUtile_(rouge), manuel = d.etat === "manuel";
  var P = { decl: d, params: params, jours: k.jours !== undefined ? k.jours : null, orange: orange, rouge: rouge };
  if (!f) {
    r.etat = aSeuil ? "sans_donnee" : (manuel ? "manuel" : "sans_seuil");
    r.raison = aSeuil ? "calcul pas encore prêt dans l'appli" : (manuel ? "" : "pas de seuil écrit dans la fiche");
    return r;
  }
  var m = null;
  try { m = f(D, P); } catch (e) { m = null; r.raison = "lecture impossible : " + String((e && e.message) || e).slice(0, 120); }
  if (m && m.sans_seuil) { r.etat = "sans_seuil"; r.raison = m.raison || "seuil à fixer"; return r; }
  /* déclencheur toujours manuel (compteur d'eau) : jamais d'alerte automatique, même si un seuil traîne quelque part */
  if (m && m.manuel) { r.etat = "manuel"; r.raison = "pas d'alerte automatique (relevé à la main)"; return r; }
  /* un rappel de routine (tarissement, profil d'automne) n'a pas de seuil : la mesure dit elle-même s'il faut rappeler */
  if (m && m.rappel !== undefined && !aSeuil) {
    r.valeur = m.valeur; r.detail = m.detail || ""; r.animaux = m.animaux || [];
    r.etat = m.rappel ? "rappel" : "rien"; r.niveau = m.rappel ? "jaune" : null; r.routine = true; return r;
  }
  if (!aSeuil) {
    if (manuel) { r.etat = "manuel"; return r; }
    r.etat = "sans_seuil"; r.raison = "pas de seuil écrit dans la fiche" + (m === null ? " (donnée absente aussi)" : ""); return r;
  }
  if (m === null) { r.etat = "sans_donnee"; r.raison = r.raison || "donnée absente"; return r; }
  r.valeur = m.valeur; r.detail = m.detail || ""; r.animaux = m.animaux || []; r.unite = m.unite || d.unite;
  if (m.niveau !== undefined) r.niveau = m.niveau;                                    // repères composés (ex. naissance) : jugés par la mesure
  else {
    var ops = s6tOps_(d), opO = ops.orange || m.defaut_op || ">=", opR = ops.rouge || m.defaut_op || ">=";
    if (s6tSeuilUtile_(rouge) && s6tCompare_(m.valeur, opR, rouge)) r.niveau = "rouge";
    else if (s6tSeuilUtile_(orange) && s6tCompare_(m.valeur, opO === "hors" ? "" : opO, orange)) r.niveau = "orange";
    var st = [];
    if (s6tSeuilUtile_(orange)) st.push(s6tSeuilTexte_(opO, orange, d.unite) + " (orange)");
    if (s6tSeuilUtile_(rouge)) st.push(s6tSeuilTexte_(opR, rouge, d.unite) + " (rouge)");
    r.seuil = "Seuil " + r.source_seuil + " : " + st.join(", ");
    /* sens où la valeur s'aggrave (1 : plus haut, -1 : plus bas, 0 : inconnu) : sert seulement à la répétition */
    var opS = s6tSeuilUtile_(rouge) ? opR : opO; r.sens = /^>/.test(opS) ? 1 : /^</.test(opS) ? -1 : 0;
  }
  /* les faits de l'alerte : les animaux (ou fiches) concernés ; sans liste : la valeur (plage permise : l'écart à la plage) */
  r.qui = m.qui || m.animaux || [];
  r.hausse = m.hausse !== undefined ? m.hausse : (r.qui.length || S6T_MESURES_DUREE.indexOf(nomM) >= 0 ? null : m.valeur);
  var plage = s6tSeuilUtile_(rouge) ? rouge : orange;
  if (r.hausse !== null && Object.prototype.toString.call(plage) === "[object Array]") { r.hausse = Math.max(s6tNum_(plage[0]) - r.hausse, r.hausse - s6tNum_(plage[1])); r.sens = 1; }
  r.etat = r.niveau ? (r.routine ? "rappel" : "alerte") : "rien";
  return r;
}

/* ---------- calcul complet ---------- */
function s6tCalculer_(maintenant) {
  maintenant = maintenant || new Date();
  var paquet = s6tPaquet_(), jour = s6tJour_(maintenant), passage = s6tPassage_(maintenant);
  var out = { calcule_le: s6tIso_(maintenant), jour: jour, passage: passage,
    paquet: paquet ? String(paquet.version || "") : "", alertes: [], rappels: [], sans_donnee: [], sans_seuil: [], fiches: s6tFiches_(paquet) };
  if (!paquet) { out.erreur = "Les données de la santé v6 (paquet) ne sont pas encore en place sur le serveur."; return out; }
  var decls = s6tDeclencheurs_(paquet), D = s6tDonnees_(maintenant, paquet), K = s6tSeuilsKevin_();
  var titreFiche = function (id) { var a = paquet.arbres && paquet.arbres[id]; return a ? String(a.titre || "") : ""; };
  var vuesMesure = {};
  /* les déclencheurs qui comptent les autres alertes (T-6/D2) passent en dernier, avec les alertes du calcul en cours */
  D.alertesJour = out.alertes;
  var estSerie = function (d) { var m = s6tParId_(d.id) || {}; return (S6T_MESURES[d.mesure] ? d.mesure : m.mesure) === "troubles_en_serie"; };
  decls = decls.filter(function (d) { return !estSerie(d); }).concat(decls.filter(estSerie));
  decls.forEach(function (d) {
    var r = s6tEvaluer_(d, D, K, paquet);
    var base = { declencheur: d.id, fiche: d.fiche, fiche_titre: titreFiche(d.fiche), titre: d.titre };
    if (r.etat === "sans_donnee") out.sans_donnee.push({ id: d.id, fiche: d.fiche, titre: d.titre, raison: r.raison });
    else if (r.etat === "sans_seuil") out.sans_seuil.push({ id: d.id, fiche: d.fiche, titre: d.titre, raison: r.raison, texte_source: d.texte_source, page_pdf: d.page_pdf });
    else if (r.etat === "rappel") out.rappels.push({ id: d.id + "|" + jour, declencheur: d.id, fiche: d.fiche, fiche_titre: base.fiche_titre, niveau: r.niveau || "jaune", titre: d.titre, detail: r.detail, valeur: r.valeur });
    else if (r.etat === "alerte") {
      /* une même mesure (même calcul, même constat) ne donne qu'une alerte : celle de la 1re fiche (fiche d'entrée), au niveau le plus fort */
      var cleM = (r.mesure || d.mesure || "") + "|" + (r.detail || "");
      if (vuesMesure[cleM]) { if (r.niveau === "rouge") vuesMesure[cleM].niveau = "rouge"; return; }
      var a = { id: d.id + "|" + jour, declencheur: d.id, fiche: d.fiche, fiche_titre: base.fiche_titre, niveau: r.niveau, titre: d.titre,
        detail: r.detail, seuil: r.seuil || "", valeur: r.valeur, sens: r.sens || 0, qui: (r.qui || []).map(String), hausse: r.hausse, texte_source: d.texte_source, page_pdf: d.page_pdf, depuis: out.calcule_le, suivi: null };
      vuesMesure[cleM] = a; out.alertes.push(a);
    }
  });
  /* fiche de contrôle quotidien (titre « … de chaque jour », ex. pédiluve) : rappel de Ma journée tous les jours */
  out.fiches.forEach(function (f) { if (/de chaque jour/.test(s6tNorm_(f.titre)) && !out.rappels.some(function (x) { return x.fiche === f.id; })) out.rappels.push({ id: f.id + "|quotidien|" + jour, declencheur: "", fiche: f.id, fiche_titre: f.titre, niveau: "jaune", titre: f.titre, detail: "contrôle du jour", valeur: null }); });
  out.donnees = s6tEmpreintes_(D);
  if (D.panne) out.panne = true;   // une source illisible : aucune alerte ni aucun animal n'est oublié à ce calcul
  out.alertes.sort(function (x, y) { return (x.niveau === "rouge" ? 0 : 1) - (y.niveau === "rouge" ? 0 : 1); });
  return out;
}

/* ---------- données nouvelles ou déjà traitées ? ---------- */
/* petite empreinte d'un texte (32 bits + longueur) */
function s6tEmpreinte_(t) { var h = 5381; t = String(t); for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + "." + t.length; }
/* Ce qui vient du logiciel des robots, SANS rien qui change avec la date du jour : {source: {e: empreinte, j: jour des données}}.
   Source illisible ou vide = absente (une panne de lecture n'est pas une donnée nouvelle). Ne compte pas : l'âge du fichier (une
   liste réécrite avec les mêmes mesures n'est pas nouvelle), ni les colonnes estimées ou venues d'ailleurs (laiterie, relevé). */
function s6tEmpreintes_(D) {
  var o = {}, L = D.lire("liste"), K = D.lire("kpi_jours"), M = D.lire("kpi_mois");
  if (L) {
    var mes = false, vs = L.vaches.map(function (v) {
      var m = v.mesures || null; if (m && /\d/.test(JSON.stringify(m))) mes = true;
      return String(v.numero) + JSON.stringify(m);
    }).sort();
    if (mes || L.genere) o.liste = { e: s6tEmpreinte_(mes ? vs.join("|") : L.genere), j: s6tJourCellule_(L.genere) || "" };
  }
  if (K) {
    var ks = [];
    K.dates.forEach(function (d) {
      var v = (K.jours[d] && K.jours[d].v) || {}, x = ["lait_l", "rumination", "ingestion"].map(function (c) { return s6tNum_(v[c]); });
      if (x.some(function (n) { return n !== null; })) ks.push([d].concat(x).join(","));
    });
    if (ks.length) o.kpi = { e: s6tEmpreinte_(ks.slice(-30).join("|")), j: ks[ks.length - 1].slice(0, 10) };
  }
  if (M) {
    var ids = {}; Object.keys(S6T_PAR_ID).forEach(function (k) { if (S6T_PAR_ID[k].kpi) ids[S6T_PAR_ID[k].kpi] = true; }); ids.mammites_pct = true;
    var ms = []; Object.keys(M).sort().slice(-2).forEach(function (mo) { Object.keys(ids).sort().forEach(function (k) { if (M[mo][k] !== undefined) ms.push(mo + k + M[mo][k]); }); });
    if (ms.length) o.mois = { e: s6tEmpreinte_(ms.join("|")), j: "" };
  }
  try { var sh = s6tFeuille_("Horizon_traitements"); if (sh && sh.getLastRow() > 1) o.horizon = { e: String(sh.getLastRow()), j: "" }; } catch (e) { /* illisible : absente */ }
  return o;
}
function s6tMemoire_() {
  var m = {};
  try { m = JSON.parse(PropertiesService.getScriptProperties().getProperty(S6T_PROP_ROUGES) || "{}") || {}; } catch (e) { m = {}; }
  return m;
}
/* Met la mémoire au jour du calcul et pose etat.pause = {depuis} quand aucune donnée des robots n'est arrivée aujourd'hui.
   Première fois (mémoire de l'ancienne version) : jour des données = date de la liste santé ; les rouges déjà partis sont repris,
   avec les faits écrits dans l'onglet. */
function s6tPause_(etat, M) {
  var P = etat.donnees || {}, avant = M.donnees, cles = {}, neuf = false;
  if (!M.envois) {
    M.envois = {};
    (M.jour ? M.ids || [] : []).forEach(function (id) { M.envois[id] = { j: M.jour, n: 0, d: M.jour }; });
  }
  if (avant) Object.keys(avant.cles || {}).forEach(function (k) { cles[k] = avant.cles[k]; });   // source illisible cette fois : gardée
  Object.keys(P).forEach(function (k) {
    /* source vue pour la première fois : nouvelle seulement si ses chiffres sont du jour */
    if (cles[k] === undefined ? P[k].j === etat.jour : cles[k] !== P[k].e) neuf = true;
    cles[k] = P[k].e;
  });
  var j = avant && avant.jour;
  if (!avant) { j = (P.liste && P.liste.j) || etat.jour; if (j > etat.jour) j = etat.jour; }
  else if (neuf || !Object.keys(cles).length) j = etat.jour;
  M.donnees = { jour: j, cles: cles };
  M.pauses = (M.pauses || []).filter(function (x) { return x !== etat.jour && s6tEcartJours_(x, etat.jour) <= 60; });
  if (j < etat.jour) { M.pauses.push(etat.jour); etat.pause = { depuis: j }; }
  if (!M.faits) s6tFaitsAnciens_(etat, M, M.jour && M.jour < j ? M.jour : j);
  if (M.jour !== etat.jour) { M.jour = etat.jour; M.ids = []; }
}
/* faits repris de l'onglet, une seule fois (la mémoire de l'ancienne version ne les a pas) : dernière ligne depuis « depuis ». Le
   constat écrit cite les animaux ; liste coupée (« … ») : on ne compare que le nombre. */
function s6tFaitsAnciens_(etat, M, depuis) {
  var L = s6tLignesOnglet_(); M.faits = {};
  etat.alertes.forEach(function (a) {
    var l = null; L.forEach(function (x) { if (x.decl === a.declencheur && x.niveau && x.jour >= depuis) l = x; });
    if (!l) return;
    var mots = " " + l.detail.replace(/[^\wÀ-ÿ.-]+/g, " ") + " ", coupee = l.detail.indexOf("…") >= 0;
    var connus = a.qui.filter(function (q) { return mots.indexOf(" " + q.replace(/[^\wÀ-ÿ.-]+/g, " ") + " ") >= 0; });
    if (coupee && s6tNum_(a.valeur) <= s6tNum_(l.valeur)) connus = a.qui;
    M.faits[a.declencheur] = { a: s6tListeCle_(connus), v: a.qui.length ? a.hausse : s6tNum_(l.valeur), j: l.jour, n: l.valeur };
  });
}
/* liste d'animaux gardée en texte ; trop longue pour la mémoire : son empreinte (alors tout changement est un fait nouveau) */
function s6tListeCle_(l) { var t = l.slice().sort().join(";"); return t.length > 600 ? "#" + s6tEmpreinte_(t) : t; }
/* Compare chaque alerte aux faits déjà dits et met la mémoire au jour. a.neuf = "" ou ce qui est nouveau (début du message).
   Un animal sorti de l'alerte est oublié : s'il revient, c'est un fait nouveau. Une alerte éteinte est oubliée tout de suite, même
   en pause (une donnée illisible n'éteint rien). */
function s6tFaits_(etat, M) {
  var la = {}, inconnus = {};
  (etat.sans_donnee || []).forEach(function (x) { inconnus[x.id] = true; });
  etat.alertes.forEach(function (a) {
    var id = a.declencheur, f = M.faits[id], cle = s6tListeCle_(a.qui), h = s6tNum_(a.hausse); la[id] = a.niveau;
    if (!f) { M.faits[id] = { a: cle, v: h, j: "", n: null }; return; }
    var connus = String(f.a || ""), plus = [];
    if (connus.charAt(0) === "#" || cle.charAt(0) === "#") { if (connus !== cle) plus = connus.charAt(0) === "#" ? ["liste changée"] : a.qui.filter(function (q) { return (";" + connus + ";").indexOf(";" + q + ";") < 0; }); }
    else plus = a.qui.filter(function (q) { return (";" + connus + ";").indexOf(";" + q + ";") < 0; });
    var pire = h !== null && f.v !== null && f.v !== undefined && (h - f.v) * a.sens > 1e-9;
    if (plus.length || pire) { a.plus = plus.filter(function (q) { return a.qui.indexOf(q) >= 0; }); a.neuf = plus.length ? "du nouveau : " + s6tQuelques_(plus) + ". " : "ça s'aggrave. "; f.j = ""; f.v = h; delete M.envois[id]; }
    else if (f.v === null || f.v === undefined || (a.niveau !== "rouge" && !etat.pause)) f.v = h;
    if (!etat.panne) f.a = cle;
    else if (plus.length && f.a.charAt(0) !== "#") f.a = s6tListeCle_((f.a ? f.a.split(";") : []).concat(plus));
  });
  if (etat.panne) return;
  Object.keys(M.faits).forEach(function (id) { if (!la[id] && !inconnus[id]) delete M.faits[id]; });
  Object.keys(M.envois).forEach(function (id) { if (la[id] !== "rouge" && !inconnus[id]) delete M.envois[id]; });
}
/* une propriété du script tient 9 000 caractères : trop long, les listes d'animaux deviennent des empreintes */
function s6tMemoireEcrire_(M) {
  var t = JSON.stringify(M);
  if (t.length > 8000) { Object.keys(M.faits).forEach(function (id) { var f = M.faits[id]; if (f.a && f.a.charAt(0) !== "#") f.a = "#" + s6tEmpreinte_(f.a); }); t = JSON.stringify(M); }
  PropertiesService.getScriptProperties().setProperty(S6T_PROP_ROUGES, t);
}
function s6tJM_(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
function s6tPauseTexte_(p) { return "Pas de nouvelles données des robots depuis le " + s6tJM_(p.depuis) + " : alertes de troupeau en pause."; }
/* une ligne par jour au plus, à Kevin, orange : liste des alertes seulement, jamais de message URGENT */
function s6tPauseLigne_(etat, M) {
  if (!etat.pause || M.ligne === etat.jour || etat.calcule_le.slice(11, 16) < S6T_PAUSE_LIGNE_DES || typeof alerteApi_ !== "function") return;
  try {
    alerteApi_({ niveau: "orange", pour: "kevin", module: "troupeau", id: "troupeau_pause|" + etat.jour, lien: "troupeau", texte: s6tPauseTexte_(etat.pause) });
    M.ligne = etat.jour;
  } catch (e) { /* réessayé au prochain calcul */ }
}

/* ---------- onglet Sante6_troupeau : une ligne par alerte et par jour (de données nouvelles) ---------- */
function s6tOnglet_() {
  return typeof santeOnglet_ === "function" ? santeOnglet_(S6T_ONGLET, S6T_ENTETES) : ongletApi_(S6T_ONGLET, S6T_ENTETES);
}
/* lignes récentes de l'onglet (les 400 dernières) → [{ligne, jour, id, decl, niveau, horodatage, suiviPar, suiviLe, diag}] */
function s6tLignesOnglet_() {
  var sh = s6tFeuille_(S6T_ONGLET); if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 400), d0 = sh.getLastRow() - n + 1, v = sh.getRange(d0, 1, n, S6T_ENTETES.length).getValues();
  return v.map(function (r, i) { return { ligne: d0 + i, horodatage: r[0], jour: s6tJourCellule_(r[1]), passage: String(r[2] || "").replace(/^'/, ""), id: String(r[3] || ""), decl: String(r[4] || ""),
    fiche: String(r[5] || ""), niveau: String(r[6] || ""), valeur: r[7], detail: String(r[8] || ""), suiviPar: String(r[9] || ""), suiviLe: r[10], diag: String(r[11] || "") }; });
}
/* écrit les alertes du calcul (nouvelles : ajoutées ; changées : mises à jour) et calcule « depuis » (jours de suite ; un jour en
   pause ne coupe pas la suite). En pause : une alerte déjà notée n'est réécrite que pour un fait nouveau (ex. : soin ou signalement
   saisi dans l'appli) ou de l'orange au rouge ; sinon a.ancien = jour de la ligne qui porte les mêmes chiffres. */
function s6tEnregistrer_(etat, M) {
  if (!etat.alertes.length) return;
  var L = s6tLignesOnglet_(), parId = {}, sh = s6tOnglet_();
  L.forEach(function (l) { parId[l.id] = l; });
  etat.alertes.forEach(function (a) {
    var det = String(a.detail || "") + (a.seuil ? " · " + a.seuil : "");
    var l = parId[a.id], ligne = [new Date(), "'" + etat.jour, "'" + etat.passage, a.id, a.declencheur, a.fiche, a.niveau, a.valeur === null || a.valeur === undefined ? "" : a.valeur, det.slice(0, 500)];
    var f = M.faits[a.declencheur], monte = a.niveau === "rouge" && !M.envois[a.declencheur];
    if (etat.pause && !(l && l.niveau) && f.j && !monte) { if (String(f.n) === String(a.valeur)) a.ancien = f.j; }   // déjà notée : pas de ligne
    else if (!l) sh.appendRow(ligne.concat(["", "", ""]).map(caseApi_));
    else if (l.niveau !== a.niveau || String(l.valeur) !== String(a.valeur) || l.detail !== det.slice(0, 500)) sh.getRange(l.ligne, 3, 1, 7).setValues(casesApi_([ligne.slice(2)]));
    if (!a.ancien && (!etat.pause || l || !f.j || monte)) { f.j = etat.jour; f.n = a.valeur; }
    /* depuis : premier jour d'une suite de jours avec ce déclencheur (aujourd'hui compris) */
    var jours = {}; L.forEach(function (x) { if (x.decl === a.declencheur && x.jour) jours[x.jour] = x.horodatage; });
    var j = etat.jour, premier = l ? l.horodatage : null, pauses = M.pauses || [];
    while (jours[s6tDecale_(j, -1)] || pauses.indexOf(s6tDecale_(j, -1)) >= 0) { j = s6tDecale_(j, -1); premier = jours[j] || premier; }
    if (premier instanceof Date) a.depuis = s6tIso_(premier);
  });
}
/* suivi (troupeau.suivi) lu dans l'onglet : {id alerte: {par, a, diagnostic}} pour aujourd'hui */
function s6tSuivis_(jour) {
  var o = {};
  s6tLignesOnglet_().forEach(function (l) { if (l.jour === jour && l.suiviPar) o[l.id] = { par: l.suiviPar, a: l.suiviLe instanceof Date ? s6tHm_(l.suiviLe) : String(l.suiviLe || "").slice(11, 16) || String(l.suiviLe || ""), diagnostic: l.diag }; });
  return o;
}
/* alertes rouges : UN SEUL message URGENT par relevé (Kevin, 26/12), qui cite CHAQUE alerte à dire, avec ses vaches (alerteApi_ : responsables
   et Kevin). Une alerte est à dire : la première fois ; à chaque fait nouveau (s6tFaits_ efface alors l'envoi) ; ou, si rien ne change,
   après S6T_URGENT_RAPPEL_JOURS jours de données nouvelles. Rien n'est noté « dit » si le message n'est pas parti. Rend le nombre de messages. */
function s6tRouges_(etat, M) {
  if (typeof alerteApi_ !== "function") return 0;
  var dire = [], n = 0;
  etat.alertes.forEach(function (a) {
    if (a.niveau !== "rouge") return;
    var id = a.declencheur, v = M.envois[id];
    if (v && !etat.pause && v.d !== etat.jour) { v.n = (v.n || 0) + 1; v.d = etat.jour; }
    if (!v || v.n >= S6T_URGENT_RAPPEL_JOURS) dire.push(a); else if (M.ids.indexOf(id) < 0) M.ids.push(id);
  });
  s6tTextesUrgent_(dire).forEach(function (m) {
    var a = m.alertes[0], seule = m.alertes.length === 1, deja = M.ids.indexOf(a.declencheur) >= 0;
    try {
      /* 2e envoi du même jour : autre id, sinon alerteApi_ le prend pour un doublon */
      alerteApi_({ niveau: "rouge", pour: "responsables ; kevin", module: "troupeau", id: a.id + (deja || !seule ? "|" + etat.calcule_le.slice(11) : ""),
        lien: seule ? "troupeau?alerte=" + encodeURIComponent(a.id) : "troupeau", texte: m.texte, long: true });
    } catch (e) { return; /* réessayé au prochain calcul */ }
    m.alertes.forEach(function (x) {
      var id = x.declencheur; M.envois[id] = { j: etat.jour, n: 0, d: etat.jour }; M.faits[id].v = s6tNum_(x.hausse); if (M.ids.indexOf(id) < 0) M.ids.push(id);
    });
    n++;
  });
  return n;
}
var S6T_URGENT_MAX = 490, S6T_URGENT_LONG = 980;   // visé ; permis (alerteApi_, « long », coupe à 990) pour citer toutes les vaches au lieu de « +4 autres »
/* → [{texte, alertes}] : un seul message, court si toutes les vaches y tiennent, sinon long ; au-delà, les vaches déjà dites raccourcissent d'abord (« +4 autres »), puis les
   nouvelles, avant qu'un titre ne manque. Un 2e message
   seulement si tous les titres ne tiennent pas (une douzaine d'alertes neuves au même relevé) : mieux vaut 2 messages qu'une alerte tue. */
function s6tTextesUrgent_(l) {
  if (!l.length) return [];
  var tete = l.length === 1 ? "Santé du troupeau : " : "Santé du troupeau, " + l.length + " alertes : ", t = "", max = [[99, 99], [99, 12], [99, 6], [99, 3], [99, 0], [12, 0], [8, 0], [6, 0], [4, 0], [3, 0], [2, 0], [1, 0], [0, 0]];
  for (var j = 0; j < 2 * max.length; j++) {   // 1er tour : court et sans vache tue ; 2e tour : long
    var i = j % max.length, long = j >= max.length;
    t = tete + l.map(function (a, k) { return (l.length > 1 ? (k + 1) + ") " : "") + s6tTexteAlerte_(a, max[i][0], max[i][1], l.length === 1); }).join(" ; ") + ".";
    if (t.length <= (long ? S6T_URGENT_LONG : S6T_URGENT_MAX) && (long || l.every(function (a) { return a.qui.length <= Math.min(max[i][0], max[i][1]); }))) return [{ texte: t, alertes: l }];
  }
  if (l.length === 1) return [{ texte: t.slice(0, S6T_URGENT_LONG), alertes: l }];
  var m = Math.ceil(l.length / 2);
  return s6tTextesUrgent_(l.slice(0, m)).concat(s6tTextesUrgent_(l.slice(m)));
}
/* une alerte dans le message : ce qui est nouveau d'abord, puis toutes ses vaches ; sans liste d'animaux : le constat */
function s6tTexteAlerte_(a, maxN, maxD, seule) {
  var plus = a.plus || [], reste = a.qui.filter(function (q) { return plus.indexOf(q) < 0; });
  var liste = function (x, n) { return x.slice(0, n).join(", ") + (x.length > n ? (n ? " " : "") + "+" + (x.length - n) + (n ? " autres" : "") : ""); };
  var debut = plus.length ? "du nouveau : " + liste(plus, maxN) + ". " : a.neuf || "";
  var qui = plus.length ? (reste.length && maxD ? "déjà dit : " + liste(reste, maxD) : "") : liste(reste, maxN);
  var fait = a.qui.length ? (seule ? String(a.detail || "").replace(/\s*\([^()]*\)\s*$/, "").slice(0, 120) + (qui ? " : " : "") : "") + qui
    : String(a.detail || "").slice(0, maxD > 6 ? 160 : maxD ? 80 : maxN > 6 ? 60 : maxN ? 40 : 0);
  return debut + a.titre + (fait ? " (" + fait + ")" : "") + (seule ? " → suivre la fiche " : " → ") + a.fiche;
}
function s6tGarder_(etat) { try { CacheService.getScriptCache().put(S6T_CACHE, JSON.stringify(etat), 21600); } catch (e) { /* trop gros : refait à la demande */ } }
function s6tGarde_() { try { var s = CacheService.getScriptCache().get(S6T_CACHE); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

/* calcul + enregistrement + rouges ; rend l'état complet (gardé 6 h) */
function sante6TroupeauCalculer_(maintenant) {
  var etat = s6tCalculer_(maintenant);
  if (!etat.erreur) {
    /* écritures (onglet, messages rouges) sous le verrou du script, quelques secondes au plus : deux calculs en même temps
       (relevé de 10 min et un téléphone) n'écrivent pas deux fois ; verrou pris : le prochain relevé le fera */
    var verrou = null;
    try { verrou = LockService.getScriptLock(); if (!verrou.tryLock(5000)) verrou = null; } catch (e) { verrou = null; }
    if (verrou) {
      try {
        var M = s6tMemoire_();
        s6tPause_(etat, M);
        s6tFaits_(etat, M);
        try { s6tEnregistrer_(etat, M); } catch (e) { etat.avertissement = "Onglet " + S6T_ONGLET + " : " + String((e && e.message) || e).slice(0, 120); }
        etat.rouges_envoyes = s6tRouges_(etat, M);
        s6tPauseLigne_(etat, M);
        s6tMemoireEcrire_(M);
      } finally { try { verrou.releaseLock(); } catch (e) { /* rien */ } }
    } else etat.avertissement = "Calcul fait, enregistrement au prochain relevé (opération en cours).";
  }
  s6tGarder_(etat);
  return etat;
}
/* signature des données lues : si rien n'a changé, la veille ne recalcule pas */
function s6tSignature_(maintenant) {
  var ss = SpreadsheetApp.getActive(), parts = [s6tJour_(maintenant), s6tPassage_(maintenant), s6tHm_(maintenant) >= S6T_PAUSE_LIGNE_DES ? "ligne" : ""];
  ["Sante_soins", "Sante6_soins", "Horizon_traitements", "Sante_signales", "Sante_revisites", "Sante6_traces", "Veaux – fiche", "Veaux – historique", "Veaux – naissances", "Refus", "KPI – jours", "KPI – mois"]
    .forEach(function (n) { var sh = ss.getSheetByName(n); parts.push(sh ? sh.getLastRow() : "-"); });
  try { var L = typeof santeApi_ === "function" ? santeApi_() : null; parts.push(L ? String(L.genere || "") + "|" + String(L.passage || "") : "-"); } catch (e) { parts.push("liste?"); }
  var pr = PropertiesService.getScriptProperties();
  parts.push(String(pr.getProperty("KPI_ETAT") || "").length, String(pr.getProperty("REPRO_ETAT") || "").length);
  if (typeof reglageApi_ === "function") parts.push(String(reglageApi_("troupeau.seuils", "")), String(reglageApi_("troupeau.passages", "")), String(reglageApi_("sante.v6.ouvert_pour", "")));
  /* version du paquet : la petite fiche de version suffit (pas de relecture du paquet entier à chaque relevé) */
  var v = "sans paquet";
  try { if (typeof sante6PaquetMeta_ === "function") v = String((sante6PaquetMeta_() || {}).version || ""); else { var p = s6tPaquet_(); v = p ? String(p.version || "") : v; } } catch (e) { v = "paquet?"; }
  parts.push(v);
  return parts.join("§");
}
/* appelée par rapportsVeille (Rapports.gs) à chaque relevé ; rend un petit résumé (gardé dans l'état des rapports, 8 ko) */
function sante6TroupeauVeille_(precedent) {
  var now = new Date();
  if (s6tFermePourTous_()) return { quand: typeof quandApi_ === "function" ? quandApi_(now) : "", ferme: true };
  var sig = s6tSignature_(now), pr = PropertiesService.getScriptProperties();
  if (sig === pr.getProperty(S6T_PROP_SIG) && s6tGarde_()) return precedent || { quand: typeof quandApi_ === "function" ? quandApi_(now) : "", inchange: true };
  var e = sante6TroupeauCalculer_(now);
  pr.setProperty(S6T_PROP_SIG, sig.slice(0, 8000));
  return { quand: typeof quandApi_ === "function" ? quandApi_(now) : "", passage: e.passage, alertes: e.alertes.length,
    rouges: e.alertes.filter(function (a) { return a.niveau === "rouge"; }).length, envoyes: e.rouges_envoyes || 0, pause: e.pause ? e.pause.depuis : undefined, erreur: e.erreur || undefined };
}

/* constat affiché : une alerte déjà notée, en pause, dit de quand datent les mêmes chiffres */
function s6tDetail_(a, e) { return String(a.detail || "") + (a.ancien && a.ancien !== e.jour && e.pause ? " · mêmes chiffres que le " + s6tJM_(a.ancien) : ""); }

/* ---------- actions ---------- */
/* {} → {calcule_le, passage, alertes: [AlerteT], fiches: [{id, titre}], rappels, direction, sans_donnee?, sans_seuil? (direction)} */
function mod_troupeau_etat_(u, p) {
  if (!mod_troupeau_ouvert_(u)) throw new Error("La santé du troupeau n'est pas encore ouverte pour toi.");
  var e = s6tGarde_();
  if (!e || e.jour !== s6tJour_(new Date()) || (p && p.recalculer && s6tDirection_(u))) e = sante6TroupeauCalculer_(new Date());
  var suivis = {}; try { suivis = s6tSuivis_(e.jour); } catch (x) { suivis = {}; }
  var dir = s6tDirection_(u);
  var out = { calcule_le: e.calcule_le, jour: e.jour, passage: e.passage, paquet: e.paquet, direction: dir, formule_appel: S6T_FORMULE_APPEL,
    alertes: (e.alertes || []).map(function (a) { var c = {}; for (var k in a) c[k] = a[k]; c.detail = s6tDetail_(a, e) + (/…/.test(c.detail) && (a.qui || []).length ? " · toutes : " + a.qui.join(", ") : ""); c.suivi = suivis[a.id] || null; return c; }),
    rappels: e.rappels || [], fiches: e.fiches || [] };
  if (e.erreur) out.erreur = e.erreur;
  if (e.pause) out.pause = { depuis: e.pause.depuis, texte: s6tPauseTexte_(e.pause) };
  if (dir) { out.sans_donnee = e.sans_donnee || []; out.sans_seuil = e.sans_seuil || []; }
  return out;
}
/* fiche suivie : {alerte, fiche, session, fin} → {enregistre} (ligne de l'alerte du jour : Suivi par, Suivi le, Id diagnostic) */
function mod_troupeau_suivi_(u, p) {
  if (!mod_troupeau_ouvert_(u)) throw new Error("La santé du troupeau n'est pas encore ouverte pour toi.");
  p = p || {};
  /* session : id du diagnostic ou la Session entière ; fin : texte ou résultat du moteur ({type}) */
  var ses = p.session && typeof p.session === "object" ? p.session.id : (p.session || p.diagnostic);
  var id = String(p.alerte || "").slice(0, 120), fiche = String(p.fiche || "").slice(0, 20), diag = String(ses || "").slice(0, 60);
  if (!id && !fiche) throw new Error("Alerte ou fiche manquante.");
  var jour = s6tJour_(new Date()), L = s6tLignesOnglet_(), l = null;
  for (var i = L.length - 1; i >= 0; i--) if ((id && L[i].id === id) || (!id && L[i].fiche === fiche && L[i].jour === jour)) { l = L[i]; break; }
  var finBrute = p.fin && typeof p.fin === "object" ? (p.fin.type || "fini") : (p.fin || "fini");
  var sh = s6tOnglet_(), maintenant = new Date(), fin = String(finBrute).replace(/[^\wÀ-ÿ' -]/g, "").slice(0, 20) || "fini";
  if (/^(carte|fin|renvoi_t)$/i.test(fin)) fin = "fini";
  if (l) sh.getRange(l.ligne, 10, 1, 3).setValues(casesApi_([[u.prenom + (fin && fin !== "fini" ? " (" + fin + ")" : ""), maintenant, diag]]));
  else sh.appendRow([maintenant, "'" + jour, "'" + s6tPassage_(maintenant), id || fiche + "|" + jour + "|main", id ? id.split("|")[0] : "", fiche, "", "", "fiche ouverte à la main", u.prenom + (fin && fin !== "fini" ? " (" + fin + ")" : ""), maintenant, diag].map(caseApi_));
  if (typeof journalApi_ === "function") journalApi_(u, "troupeau", "fiche " + (fiche || id.split("|")[0]) + " suivie" + (fin && fin !== "fini" ? " (" + fin + ")" : ""));
  return { enregistre: true };
}
/* Ma journée : alertes orange et rouges (rouge : message déjà envoyé par la veille) + rappels des routines */
function mod_troupeau_alertes_(u, p) {
  if (!mod_troupeau_ouvert_(u)) return { alertes: [] };
  var e = s6tGarde_(); if (!e) return { alertes: [] };
  var l = (e.alertes || []).map(function (a) {
    return { id: a.id, niveau: a.niveau, texte: "Santé du troupeau : " + a.titre + " → fiche " + a.fiche, sous: s6tDetail_(a, e), lien: "troupeau?alerte=" + encodeURIComponent(a.id), messageEnvoye: a.niveau === "rouge" };
  });
  (e.rappels || []).forEach(function (r) { l.push({ id: r.id, niveau: r.niveau || "jaune", texte: r.titre + " → fiche " + r.fiche, sous: r.detail || "", lien: "sante?fiche=" + encodeURIComponent(r.fiche) }); });
  return { alertes: l };
}
