/* =====================================================================
   API Arvorik v0.5 (06/12/2026) : l'appli téléphone lit et écrit la base de la ferme.
   À coller comme fichier « Api » dans le script de la BASE (copie de la mélangeuse), avec les fichiers
   des modules (apps-script/<Nom>.gs). Ne jamais l'installer dans la vraie mélangeuse.
   - Tout passe par POST (texte JSON) {cle, action, ...} ; GET ?action=jour&cle=... marche encore (v0.2).
   - Actions v0.2 : jour, pesee, temps, question6h, validation, refus, tache.
   - Actions du socle v0.3 : socle.*, messages.*, photos.enregistrer, images.liste (voir docs/socle.md).
   - Actions des modules : « <module>.<action> » → fonction mod_<module>_<action>_(u, p) d'un fichier du module.
     u = {prenom, role, droits}, p = données envoyées. Le module renvoie un objet ; ok:true est ajouté ici.
   - Écriture (p._ecriture) : verrou + anti-doublon (p._id déjà reçu = pas refait, pour la file hors réseau).
   - Les liens personnels (clés) sont dans les propriétés du script, jamais dans le code ni dans un onglet.
   - v0.4 : connexion par code reçu par mail (actions auth.*, voir « IDENTIFICATION ») → jeton d'appareil révocable ;
     l'ancien lien personnel reste en secours tant que le réglage acces.ancien_lien = oui.
   - v0.4 : HISTORIQUE COMPLET : chaque appel (lecture comprise) = une ligne dans « Journal appli » (qui, appareil, heure,
     module, action, objet, lecture/écriture, photo). On n'efface jamais : seulement des ajouts, archivage par mois.
   - v0.5 : SEMAINE DE TEST (réglage acces.semaine_test, défaut « Kevin ; Xavier ») ; RESPONSABLES (réglage equipe.responsables,
     défaut « Xavier ») ; heures de travail par personne (journee.heures_travail) : les messages automatiques (messageApi_ avec
     {heures: true}) restent invisibles hors des heures de la personne ; alertes (alerteApi_ : rouge = message, orange/jaune =
     liste) ; file « À valider » générique (une écriture avec _a_valider = un résumé → Xavier valide dans l'écran Équipe).
     Modules Journee.gs (Ma journée, résumé du matin 7 h 30, report du soir), Consignes.gs, Equipe.gs.
   - AUCUN PRIX dans cette base : les chiffres financiers vivent dans la Partie Kevin (compte arvorik.bzh).
   - v0.6.0 (santé v6, 20/12/2026) : les actions « sante.v6_… » (Sante6.gs), « troupeau.… » (Sante6Troupeau.gs) et
     « sante_direction.… » (Sante6Direction.gs) passent par le routeur habituel (module.action → mod_<module>_<action>_).
     Nouveau : un module peut déclarer mod_<module>_ouvert_(u) → false = fermé pour cette personne, Kevin compris
     (mise en ligne en deux temps : réglage sante.v6.ouvert_pour ; « non » = retour arrière). La liste santé (santeApi_)
     passe en plus, par vache, le bloc facultatif « v6 » écrit par le PC des robots (poids, gestation, quartiers…).
   - v0.6.1 (lot b, SanteAttention.gs) : santeApi_ ajoute à chaque vache le bloc « attention » (carte courte) ; jourApi_ passe
     la liste par santeAttentionPour_(liste, u) (vaches vues avec une note, qui s'aggravent, trace des notes pour la direction).
   - v0.6.4 : les chiffres du « Tableau » (action jour : reglage, ration, alertes) viennent de la feuille mélangeuse EN SERVICE, plus
     jamais de la vieille copie de la base ; chaque réponse porte versions {api, melangeuse}.
   - v0.6.7 : ENTRÉE PAR UN CODE DONNÉ PAR KEVIN (socle.code_entree → auth.code, voir « IDENTIFICATION ») : les salariés n'ont plus
     besoin d'adresse mail. socle.urgents : qui a lu les messages urgents, qui n'a pas l'appli (Kevin et responsables).
   - v0.6.7 : toute écriture d'un texte reçu dans une feuille passe par caseApi_ / casesApi_ (tous les fichiers .gs) : un texte reste un texte.
   ===================================================================== */
var API_VERSION = "0.7.3";
var API_JOURNAL = "Journal appli";
var API_OBS = "Observations 6h";
var API_VALID = "Rations validées";
var API_ACCES = "Accès appli";
var API_REFUS = "Refus";
/* v0.3 : l'onglet « Refus » appartient au module refus (colonne code_lot) ; les saisies v0.2 (kg par lot) d'un téléphone
   pas encore mis à jour vont dans « Refus v0.2 (kg) », jamais dans l'onglet du module. */
function refusV02Nom_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(API_REFUS);
  if (sh && sh.getLastColumn() > 0 && sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf("code_lot") >= 0) return "Refus v0.2 (kg)";
  return API_REFUS;
}
var API_TACHES = "Tâches faites";
var API_DROITS = "Droits";
var API_REGLAGES = "Reglages";
var API_MESSAGES = "Messages";
var API_PHOTOS = "Photos";
var API_IMAGES = "Images";
var API_PERSONNES = "Personnes";
var API_ARCHIVES = "Historique archives";
var PERSONNES_ENTETES = ["Prénom", "Rôle", "Adresse mail", "Actif", "Remarque"];
var JOURNAL_ENTETES = ["Horodatage", "Prénom", "Action", "Détail", "Rôle", "Appareil", "Module", "Type", "Objet", "Photo"];
var LEGACY_ECRITURES = ["pesee", "temps", "question6h", "validation", "refus", "tache"];
var REQ_API = null;   // appel en cours : le journal de la requête (une seule ligne par appel, voir api_)
var ROLES_API = ["salarie", "chauffeur", "kevin", "nutritionniste", "responsable"];   // v0.5 : « responsable » = chef d'équipe (un salarié de plus)
var ROLES_DEFAUT_API = ["salarie", "chauffeur", "kevin"];   // module sans mod_<nom>_roles_ : pas les nutritionnistes
var SOCLE_ACTIONS = {};   // rempli plus bas
var GLOBAL_API = this;
/* liste_vaches.json écrite par le passage santé de 5 h 30 (lecture seule) : propriété de script SANTE_LISTE_FICHIER (jamais dans le code). */
function santeListeFichier_() { return String(PropertiesService.getScriptProperties().getProperty("SANTE_LISTE_FICHIER") || "").trim(); }
var LOTS_REFUS = ["VL", "Maguelo", "Prépavélage", "Génisses Bréhand", "Génisses Plémy"];
var MELANGEUSE = ["Kevin", "Matteo", "Alexis"];
var TOUS = [0, 1, 2, 3, 4, 5, 6];   // jours de la semaine (0 = dimanche)
var TACHES = [
  { id: "refus", libelle: "Refus de tous les lots", detail: "avant de charger la mélangeuse", jours: TOUS, vue: "refus" },
  { id: "buvee_matin", libelle: "Buvées des veaux, matin", detail: "", jours: TOUS },
  { id: "bottes", libelle: "Bottes coupées", detail: "foin, paille : nombre et ration en remarque", jours: TOUS },
  { id: "aliments_sol", libelle: "Aliments stockés au sol", detail: "nettoyer, repousser, remettre en tas", jours: [1, 4, 6] },
  { id: "inventaire", libelle: "Inventaire du stock", detail: "le mercredi", jours: [3] },
  { id: "releve_silos", libelle: "Relevé du front des silos", detail: "trait sur le mur, mètres avancés", jours: [3] },
  { id: "buvee_soir", libelle: "Buvées des veaux, soir", detail: "", jours: TOUS }
];

function doGet(e) { return api_(e, null); }
function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (x) {}
  return api_(e, body);
}

var LEGACY_API = {
  jour: function (u, p) { return jourApi_(u); },
  pesee: function (u, p) { return avecVerrou_(function () { return peseeApi_(u, p); }); },
  temps: function (u, p) { return avecVerrou_(function () { return tempsApi_(u, p); }); },
  question6h: function (u, p) { return question6hApi_(u, p); },
  validation: function (u, p) { return validationApi_(u, p); },
  refus: function (u, p) { return refusApi_(u, p); },
  tache: function (u, p) { return tacheApi_(u, p); }
};

function api_(e, body) {
  var p = {}, k, out, u = null, a = "", cleU;
  var q = (e && e.parameter) || {};
  for (k in q) p[k] = q[k];
  for (k in (body || {})) if (k !== "__proto__") p[k] = body[k];
  REQ_API = { details: [], debut: new Date() };
  try {
    a = String(p.action || "jour");
    // clé personnelle : « _cle » (v0.3) ou « cle » (v0.2). Un champ « cle » différent appartient aux données du module.
    cleU = p._cle || p.cle;
    delete p._cle; if (p.cle === cleU) delete p.cle;   // la clé ne reste jamais dans les données (ni dans le journal)
    delete p.action; textesRecusApi_(p); p.action = a;  // v0.6.5 : tout texte reçu reste un texte dans la feuille
    /* v0.5.8 (rapidité) : les écrans ouverts (« qui a regardé quoi ») arrivent par paquets avec un autre appel (_vus),
       au lieu d'un appel « socle.vu » par écran */
    if (Object.prototype.toString.call(p._vus) === "[object Array]") REQ_API.vus = p._vus.slice(0, 60);
    delete p._vus;
    if (propreApi_(AUTH_ACTIONS, a)) {                       // connexion par code mail : pas encore de clé
      out = AUTH_ACTIONS[a](p);
    } else {
      u = utilisateurApi_(cleU);
      if (!u) { var ex = new Error(raisonRefusCleApi_(cleU)); ex.reconnecter = true; throw ex; }
      REQ_API.u = u;
      u.responsable = estResponsableApi_(u);
      if (!accesSemaineTestApi_(u.prenom, u.role)) { var exT = new Error(messageSemaineTestApi_()); exT.semaineTest = true; throw exT; }
      /* v0.6.5 : la saisie porte le prénom de son auteur (_qui) : jamais enregistrée sous celui d'un autre. Sans _qui : téléphone
         d'avant la 0.6.5, acceptée comme avant (sinon il ne pourrait plus rien envoyer avant sa mise à jour). */
      var auteur = p._qui; delete p._qui;
      if (auteur !== undefined && auteur !== null && auteur !== "" && (typeof auteur !== "string" || clePersApi_(auteur) !== clePersApi_(u.prenom))) {
        var qa = typeof auteur === "string" ? texteCourtApi_(auteur, 40) : "quelqu'un d'autre";
        throw new Error("Cette saisie est au nom de " + qa + ", mais ce téléphone est connecté au nom de " + u.prenom + " : elle n'est pas enregistrée. " + (qa === auteur ? qa : "Son auteur") + " doit se reconnecter sur ce téléphone.");
      }
      if (p._ecriture && p._id && dejaFaitApi_(p._id)) {
        out = { doublon: true };
        journalAppelApi_(u, a, p, "renvoi déjà reçu (pas refait)");
      } else {
        REQ_API.ecriture = ecritureApi_(a, p);
        out = routerApi_(u, a, p);
        if (typeof out === "string") throw new Error(out);   // verrou occupé : message de avecVerrou_
        if (out === null || out === undefined) out = {};
        if (Object.prototype.toString.call(out) === "[object Array]") out = { donnees: out };
        /* v0.6.1 (lot b) : chaque réponse de assistant.note (lot e) est aussi gardée pour « Bovins à consulter » (vue avec une note, trace) */
        if (a === "assistant.note" && out.note_id && typeof santeAttentionNote_ === "function") { try { santeAttentionNote_(u, p, out); } catch (xn) { if (REQ_API) REQ_API.details.push("attention : " + texteCourtApi_(xn.message, 100)); } }
        /* v0.5 : file « À valider » générique : une écriture d'un module avec _a_valider (résumé) faite par un salarié
           (pas Kevin ni un responsable) est ajoutée à la liste que Xavier valide dans l'écran Équipe */
        if (p._ecriture && p._a_valider && !propreApi_(LEGACY_API, a) && !propreApi_(SOCLE_ACTIONS, a) && !u.responsable) {
          try { out.aValider = aValiderApi_(u, { module: moduleDeApi_(a), action: a, resume: p._a_valider, lien: p._a_valider_lien, ref: out.id || p._id, objet: objetApi_(a, p) }); }
          catch (xv) { if (REQ_API) REQ_API.details.push("à valider : " + texteCourtApi_(xv.message, 100)); }
        }
        if (p._ecriture && p._id) marquerFaitApi_(p._id);
        if (REQ_API.ecriture) apresEcritureApi_(u, a);   // le verrou est déjà rendu
        journalAppelApi_(u, a, p, "");
      }
    }
    out.ok = true;
  } catch (err) {
    out = { ok: false, erreur: String((err && err.message) || err) };
    if (err && err.reconnecter) out.reconnecter = true;
    if (err && err.semaineTest) out.semaineTest = true;
    /* v0.6.0 : un refus peut porter des détails pour l'écran (ex. santé v6 : blocages et écarts trouvés par le serveur) */
    if (err && err.donnees && typeof err.donnees === "object") out.donnees = err.donnees;
    if (!propreApi_(AUTH_ACTIONS, a)) { try { journalAppelApi_(u || { prenom: "?", role: "", appareil: cleU ? "clé refusée" : "sans clé" }, a, p, "REFUSÉ : " + (actionJournalApi_(a) === a ? out.erreur : out.erreur.replace(a, ""))); } catch (x) {} }
    else if (REQ_API && !REQ_API.authNote) { try { var pa = personneParMailApi_(p.mail); journalAuthApi_(pa ? pa.prenom : "?", p.appareil, "refusé : " + out.erreur); } catch (x) {} }
  }
  REQ_API = null;
  out.version = API_VERSION;
  out.versions = { api: API_VERSION, melangeuse: typeof MEL_VERSION !== "undefined" ? MEL_VERSION : "" };   // v0.6.4 : "" = vieux Melangeuse.gs
  return ContentService.createTextOutput(textesRendusApi_(JSON.stringify(out))).setMimeType(ContentService.MimeType.JSON);
}

/* v0.6.1 : actions à part. droit = l'écran dont il faut le droit (sinon celui du module) ; sansVerrou = le module prend le verrou
   lui-même, seulement pour écrire (assistant.note appelle Claude par l'API : les autres écritures n'attendent pas la réponse). */
var ACTIONS_PARTICULIERES_API = { "assistant.note": { droit: "sante", sansVerrou: true }, "assistant.relire": { sansVerrou: true },
  "melangeuse.lire": { sansVerrou: true },        // v0.6.7 (Lecteur.gs) : Claude lit une photo de balance
  "melangeuse.controler": { sansVerrou: true },
  "melangeuse.banc": { sansVerrou: true },
  /* v0.7.3 (Push.gs) : notifications de changement de ration, avec le droit de l'écran Mélangeuse */
  "alertes.cle": { droit: "melangeuse" }, "alertes.abonner": { droit: "melangeuse" }, "alertes.couper": { droit: "melangeuse" },
  "alertes.essai": { droit: "melangeuse", sansVerrou: true },   // envoi réseau : les autres écritures n'attendent pas
  "alertes.code": { droit: "melangeuse" },
  "sante.maj_demander": { droit: "sante", sansVerrou: true } };   // santé 2 : appel web hors verrou (SanteMaj.gs verrouille le dépôt)
/* v0.7.3 : ces actions passent toutes les quelques secondes (ou à chaque notification) : pas de ligne au journal */
var ACTIONS_SANS_JOURNAL_API = { "melangeuse.pouls": true, "alertes.code": true };
/* peut-être une écriture : au pire un code de ration recalculé pour rien */
function ecritureApi_(a, p) { return !!(p._ecriture || p._id) || LEGACY_ECRITURES.indexOf(a) >= 0 || /(ecrire|regler|commander)/.test(a); }
/* après une écriture réussie : le code de la ration est recalculé au prochain appel ; les téléphones sont prévenus si Push.gs est là.
   Jamais d'erreur rendue à celui qui enregistre. */
function apresEcritureApi_(u, a) {
  if (typeof coderation_effacer_ === "function") coderation_effacer_();
  if (REQ_API) REQ_API.ecriture = false;
  if (typeof push_apresEcriture_ === "function") {
    try { push_apresEcriture_(u, a); } catch (e) { if (REQ_API) REQ_API.details.push("notification : " + texteCourtApi_(e && e.message, 100)); }
  }
}
/* « module.action » → socle ou mod_<module>_<action>_ ; une action sans point = action v0.2 */
function routerApi_(u, a, p) {
  if (propreApi_(LEGACY_API, a)) return LEGACY_API[a](u, p);
  var m = /^([a-z0-9_]+)\.([a-z0-9_]+)$/.exec(a);
  if (!m) throw new Error("Action inconnue : " + a);
  if (propreApi_(SOCLE_ACTIONS, a)) return SOCLE_ACTIONS[a](u, p);
  var mod = m[1], f = GLOBAL_API["mod_" + mod + "_" + m[2] + "_"], ap = propreApi_(ACTIONS_PARTICULIERES_API, a) || {};
  if (typeof f !== "function") throw new Error("Action inconnue : " + a);
  if (!droitModuleApi_(u, ap.droit || mod)) throw new Error("Tu n'as pas accès à cet écran. Demande à Kevin.");
  u.droits = droitsApi_()[u.prenom] || {};
  if (p._ecriture && !ap.sansVerrou) return verrouApi_(function () { return f(u, p); });
  return f(u, p);
}

/* anti-doublon de la file hors réseau : une saisie renvoyée deux fois n'est faite qu'une fois (6 h) */
function dejaFaitApi_(id) { return !!CacheService.getScriptCache().get("fait_" + String(id).slice(0, 200)); }
function marquerFaitApi_(id) { CacheService.getScriptCache().put("fait_" + String(id).slice(0, 200), "1", 21600); }
function verrouApi_(fn) {
  var l = LockService.getScriptLock();
  if (!l.tryLock(15000)) throw new Error("Une opération est en cours, réessaie dans un instant.");
  propOublierApi_();   // sous le verrou : on relit (un autre appel a pu écrire)
  try { return fn(); } finally { l.releaseLock(); }
}

/* lecture stricte d'une table : seulement ses propres entrées */
function propreApi_(table, nom) { return (table && Object.prototype.hasOwnProperty.call(table, String(nom))) ? table[nom] : null; }

/* ---------- utilisateurs : jeton d'appareil (v0.4) ou ancien lien personnel (clé) ---------- */
function utilisateurApi_(cle) {
  if (!cle) return null;
  cle = String(cle);
  if (/^ap_/.test(cle)) return utilisateurAppareilApi_(cle);
  if (!ancienLienActifApi_()) return null;
  var m = clesApi_();
  var x = propreApi_(m, cle);
  if (!x || x.actif === false) return null;
  var pers = personneApi_(x.prenom);
  if (pers && !pers.actif) return null;
  var role = pers ? pers.role : (x.role === "admin" ? "kevin" : x.role);
  if (ROLES_API.indexOf(role) < 0) role = "salarie";
  return { prenom: pers ? pers.prenom : x.prenom, role: role, actif: true, appareil: "ancien lien personnel" };
}
function raisonRefusCleApi_(cle) {
  cle = String(cle || "");
  if (!cle) return "Pas encore connecté : demande un code à Kevin (ou tape ton adresse mail).";
  if (/^ap_/.test(cle)) return "Ce téléphone n'est plus reconnu (retiré par Kevin ou personne coupée). Demande un code à Kevin.";
  if (!ancienLienActifApi_()) return "L'ancien lien personnel ne marche plus : demande un code à Kevin (ou connecte-toi avec ton adresse mail).";
  return "Lien personnel inconnu ou désactivé. Demande un code à Kevin (ou connecte-toi avec ton adresse mail).";
}
/* réglage acces.ancien_lien : « oui » (défaut, transition) = les anciens liens ?cle= marchent encore ; « non » = coupés */
function ancienLienActifApi_() { return reglageApi_("acces.ancien_lien", true) !== false; }

/* À lancer une fois depuis l'éditeur (ou à relancer pour ajouter quelqu'un).
   Écrit les liens dans l'onglet « Accès appli ». Les clés existantes sont gardées. */
function apiCreerLiens() {
  var URL_APPLI = "https://bureauver.github.io/arvorik-appli/";
  var gens = [
    ["Kevin", "kevin"], ["Matteo", "salarie"], ["Alexis", "salarie"], ["Kerian", "salarie"],
    ["Elise", "salarie"], ["Xavier", "salarie"]
  ];
  var props = PropertiesService.getScriptProperties();
  var m = {};
  try { m = JSON.parse(props.getProperty("API_CLES") || "{}"); } catch (x) { m = {}; }
  var parPrenom = {};
  for (var c in m) parPrenom[m[c].prenom] = c;
  gens.forEach(function (g) {
    if (!parPrenom[g[0]]) {
      var cle = Utilities.getUuid().replace(/-/g, "").slice(0, 20);
      m[cle] = { prenom: g[0], role: g[1], actif: true };
      parPrenom[g[0]] = cle;
    }
  });
  props.setProperty("API_CLES", JSON.stringify(m));
  var sh = ongletApi_(API_ACCES, ["Prénom", "Rôle", "Lien personnel (à envoyer à la personne, à ne pas partager)", "Actif"]);
  sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 4).clearContent();
  var lignes = [];
  for (var cle2 in m) lignes.push([m[cle2].prenom, m[cle2].role, URL_APPLI + "?cle=" + cle2, m[cle2].actif !== false]);
  if (lignes.length) sh.getRange(2, 1, lignes.length, 4).setValues(casesApi_(lignes));
}

/* ---------- lecture de la journée ---------- */
function jourApi_(u) {
  var ss = SpreadsheetApp.getActive();
  var tz = ss.getSpreadsheetTimeZone();
  var res = { utilisateur: { prenom: u.prenom, role: u.role, melangeuse: u.role === "kevin" || u.role === "chauffeur" || MELANGEUSE.indexOf(u.prenom) >= 0 },
              maj: Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm") };
  res.taches = tachesDuJourApi_(ss, tz);
  res.refus = refusDuJourApi_(ss, tz);
  res.sante = typeof santeAttentionPour_ === "function" ? santeAttentionPour_(santeApi_(), u) : santeApi_();   // v0.6.1 (lot b) : vues avec une note, s'aggrave, trace

  /* v0.6.4 : feuille mélangeuse en service (lecture seule, cache 120 s de mel_lireFeuille_). Illisible : « indisponible », jamais
     la copie de la base, figée début décembre. La liste santé, elle, est déjà prête : une panne ici ne la touche pas. */
  var f = feuilleServiceApi_(), reg = f ? f.valeurs : {};
  res.reglage = {
    date: reg["Date"] || "", operateur: reg["Opérateur"] || "", vaches: reg["Vaches à la traite"] || "",
    distribPrecedente: reg["Distribution précédente à"] || "", augeVide: reg["L'auge sera vide vers"] || "",
    distribAujourdhui: reg["On distribue aujourd'hui à"] || "", pctCalcule: reg["% du jour calculé"] || "",
    pctRetenu: reg["% retenu"] || "", pctVeille: reg["% distribue la veille"] || "",
    bouses: reg["État des bouses"] || "", rumination: reg["Rumination min/VL/j"] || "",
    lait50200: reg["Lait 50-200 j kg/VL"] || "", concentreRobot: reg["Concentré robot kg/VL"] || "",
    source: f ? "feuille" : "indisponible", date_feuille: f ? f.date : ""
  };
  res.ms_alerte = (f && f.ms_alerte) || null;   // v0.6.4 : analyses de matière sèche pas lues (mel_msAlerte_)
  res.pesee = { melangeuses: [], total: 0 };   // v0.6.4 : Pesee_VL n'est plus lue (aucun écran ne s'en sert)
  res.ration = (f ? f.ration : []).filter(function (a) { return a.kgMS || a.kgBrut; }).map(function (a) { return { aliment: a.aliment, kgMS: a.kgMS, kgBrut: a.kgBrut }; });
  res.alertes = f ? f.alertes.map(function (a) { return { niveau: "w", texte: a.nom + " : " + a.alerte + (a.date ? " (analyse du " + a.date + ")" : "") }; })
      .concat(f.manque.map(function (x) { return { niveau: "w", texte: x }; }))
    : [{ niveau: "w", texte: "Feuille mélangeuse illisible : chiffres indisponibles." }];
  return res;
}
/* La feuille en service, ou null (pas reliée, illisible, vide, ou Melangeuse.gs d'avant la v0.6.4). */
function feuilleServiceApi_() {
  if (typeof mel_tableau_ !== "function") return null;
  try { var t = mel_tableau_(); return Object.keys(t.valeurs).length ? t : null; } catch (e) { return null; }
}

function lirePeseeApi_(ss) {
  var sh = ss.getSheetByName("Pesee_VL");
  var out = { melangeuses: [], total: 0 };
  if (!sh) return out;
  var n = Math.min(sh.getLastRow(), 120);
  var vals = sh.getRange(1, 1, n, 11).getValues();
  var disp = sh.getRange(1, 1, n, 11).getDisplayValues();
  var cur = null;
  for (var r = 0; r < n; r++) {
    var a = String(vals[r][0] || "");
    if (/^MELANGEUSE \d+/i.test(a)) { cur = { titre: a, lignes: [], temps: {} }; out.melangeuses.push(cur); continue; }
    if (!cur) continue;
    if (a === "Aliment") continue;
    if (/^TOTAL MELANGEUSE/i.test(a)) { cur.total = Number(vals[r][1]) || 0; out.total += cur.total; continue; }
    if (a === LIB_TEMPS) { cur.temps.dernier = vals[r][1] === true; cur.temps.ligneDernier = r + 1; cur.temps.distribution = vals[r][4] === true; cur.temps.ligneDistribution = r + 1; continue; }
    if (a === LIB_FIN) { cur.temps.fin = vals[r][1] === true; cur.temps.ligneFin = r + 1; cur.temps.duree = disp[r][4] || ""; continue; }
    if (!a || /^CIBLE NET/i.test(a)) { if (!a && cur.lignes.length && cur.total) cur = null; continue; }
    var pese = vals[r][3];
    cur.lignes.push({
      ligne: r + 1, aliment: a,
      cibleNet: Number(vals[r][1]) || 0, cibleTotal: Number(vals[r][2]) || 0,
      peseNet: (pese === "" || pese === null) ? null : Number(pese),
      ecart: disp[r][6] || "", heure: disp[r][9] || "", prevu: Number(vals[r][10]) || 0
    });
  }
  return out;
}

/* ---------- écritures ---------- */
function evenementApi_(cell, ancien, nouveau, u) {
  return { range: cell, value: String(nouveau), oldValue: ancien, source: SpreadsheetApp.getActive(),
           user: { getEmail: function () { return u.prenom; } }, authMode: ScriptApp.AuthMode.FULL };
}

function peseeApi_(u, p) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName("Pesee_VL");
  var r = Number(p.ligne), net = String(p.net).replace(",", ".").replace(/\s/g, "");
  var ok = lirePeseeApi_(ss).melangeuses.some(function (m) { return m.lignes.some(function (l) { return l.ligne === r; }); });
  if (!ok) throw new Error("Ligne de pesée inconnue : " + p.ligne);
  if (net === "" || isNaN(Number(net)) || Number(net) < 0 || Number(net) > CAP_AJUST) throw new Error("Poids invalide : encode un nombre entre 0 et " + CAP_AJUST + " kg.");
  var cell = sh.getRange(r, 4), ancien = cell.getValue();
  cell.setValue(Number(net));
  surModification_(evenementApi_(cell, ancien, Number(net), u));
  SpreadsheetApp.flush();
  journalApi_(u, "pesée", sh.getRange(r, 1).getValue() + " : " + net + " kg net (avant : " + (ancien === "" ? "vide" : ancien) + ")");
  return jourApi_(u);
}

function tempsApi_(u, p) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName("Pesee_VL");
  var m = lirePeseeApi_(ss).melangeuses[Number(p.melangeuse) || 0];
  if (!m) throw new Error("Mélangeuse inconnue.");
  var manquantes = m.lignes.filter(function (l) { return l.peseNet === null && l.cibleNet > 0; }).map(function (l) { return l.aliment; });
  if (p.quoi === "distribution" && manquantes.length && !p.forcer) {
    var res = jourApi_(u); res.manquantes = manquantes; res.bloque = true; return res;
  }
  var cell;
  if (p.quoi === "dernier") cell = sh.getRange(m.temps.ligneDernier, 2);
  else if (p.quoi === "distribution") cell = sh.getRange(m.temps.ligneDistribution, 5);
  else if (p.quoi === "fin") cell = sh.getRange(m.temps.ligneFin, 2);
  else throw new Error("Action de temps inconnue.");
  var ancien = cell.getValue();
  cell.setValue(true);
  surModification_(evenementApi_(cell, ancien, true, u));
  SpreadsheetApp.flush();
  journalApi_(u, "temps", p.quoi + (manquantes.length ? " (non pesés : " + manquantes.join(", ") + ")" : ""));
  return jourApi_(u);
}

function question6hApi_(u, p) {
  var bouses = String(p.bouses || "");
  if (["liquides", "normales", "dures"].indexOf(bouses) < 0) throw new Error("Choisis l'état des bouses.");
  var sh = ongletApi_(API_OBS, ["Horodatage", "Prénom", "Bouses", "Auge vide depuis", "Restes", "Refus", "Remarque"]);
  sh.appendRow([new Date(), u.prenom, bouses, String(p.auge || ""), String(p.restes || ""), String(p.refus || ""), String(p.remarque || "")].map(caseApi_));
  var rv = SpreadsheetApp.getActive().getSheetByName("Réglage vache");
  if (rv) {
    var col = rv.getRange(1, 1, 40, 1).getValues();
    for (var i = 0; i < col.length; i++) if (col[i][0] === "État des bouses") { rv.getRange(i + 1, 2).setValue(bouses); break; }
  }
  journalApi_(u, "question 6 h", bouses + " | auge " + (p.auge || "?") + " | restes " + (p.restes || "?") + " | refus " + (p.refus || "?"));
  return jourApi_(u);
}

function validationApi_(u, p) {
  if (u.role !== "kevin") throw new Error("Seul Kevin valide la ration.");
  var d = String(p.decision || "");
  if (["Validée", "À modifier", "Refusée"].indexOf(d) < 0) throw new Error("Décision inconnue.");
  var sh = ongletApi_(API_VALID, ["Horodatage", "Prénom", "Décision", "Proposition", "Commentaire"]);
  sh.appendRow([new Date(), u.prenom, d, String(p.proposition || ""), String(p.commentaire || "")].map(caseApi_));
  journalApi_(u, "validation", d);
  return jourApi_(u);
}

/* ---------- refus, tâches, santé (v0.2) ---------- */
function aujourdhuiApi_(tz) { return Utilities.formatDate(new Date(), tz, "dd/MM/yyyy"); }
function lignesDuJourApi_(ss, nom, tz) {
  var sh = ss.getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 300), d = aujourdhuiApi_(tz);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, sh.getLastColumn()).getValues()
    .filter(function (r) { return String(r[1]) === d || (r[1] instanceof Date && Utilities.formatDate(r[1], tz, "dd/MM/yyyy") === d); });
}
function tachesDuJourApi_(ss, tz) {
  var jour = Number(Utilities.formatDate(new Date(), tz, "u")) % 7;   // u : 1 = lundi … 7 = dimanche
  var faites = {};
  lignesDuJourApi_(ss, API_TACHES, tz).forEach(function (r) { faites[r[3]] = { par: r[2], a: Utilities.formatDate(r[0], tz, "HH:mm") }; });
  return TACHES.filter(function (t) { return t.jours.indexOf(jour) >= 0; }).map(function (t) {
    return { id: t.id, libelle: t.libelle, detail: t.detail, vue: t.vue || "", fait: faites[t.id] || null };
  });
}
function refusDuJourApi_(ss, tz) {
  var l = lignesDuJourApi_(ss, refusV02Nom_(), tz);
  if (!l.length) return null;
  var r = l[l.length - 1], lots = {};
  LOTS_REFUS.forEach(function (nom, i) { lots[nom] = r[3 + i]; });
  return { par: r[2], a: Utilities.formatDate(r[0], tz, "HH:mm"), lots: lots, porcherie: r[3 + LOTS_REFUS.length] };
}
function nombreApi_(v, max, quoi) {
  if (v === "" || v === null || v === undefined) return "";
  var n = Number(String(v).replace(",", ".").replace(/\s/g, ""));
  if (isNaN(n) || n < 0 || n > max) throw new Error(quoi + " : un nombre entre 0 et " + max + ".");
  return n;
}
function refusApi_(u, p) {
  var ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), lots = p.lots || {};
  var ligne = [new Date(), aujourdhuiApi_(tz), u.prenom];
  LOTS_REFUS.forEach(function (nom) { ligne.push(nombreApi_(lots[nom], 5000, "Refus " + nom + " (kg)")); });
  ligne.push(nombreApi_(p.porcherie, 500, "Porcherie (heures)"));
  if (ligne.slice(3).every(function (x) { return x === ""; })) throw new Error("Rien à enregistrer : encode au moins un refus.");
  ongletApi_(refusV02Nom_(), ["Horodatage", "Date", "Prénom"].concat(LOTS_REFUS.map(function (n) { return n + " (kg)"; })).concat(["Porcherie (heures restantes)"])).appendRow(ligne);
  journalApi_(u, "refus", ligne.slice(3).join(" | "));
  return jourApi_(u);
}
function tacheApi_(u, p) {
  var t = TACHES.filter(function (x) { return x.id === p.id; })[0];
  if (!t) throw new Error("Tâche inconnue.");
  var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  ongletApi_(API_TACHES, ["Horodatage", "Date", "Prénom", "Tâche", "Libellé", "Remarque"])
    .appendRow([new Date(), aujourdhuiApi_(tz), u.prenom, t.id, t.libelle, String(p.remarque || "").slice(0, 300)].map(caseApi_));
  journalApi_(u, "tâche", t.libelle + (p.remarque ? " : " + p.remarque : ""));
  return jourApi_(u);
}
/* Liste santé : lue dans Drive (fichier du passage de 5 h 30), gardée 10 min en cache. Lecture seule.
   v0.6.0 : bloc facultatif « v6 » par vache (santeV6Api_) ; la réponse gardée porte format « v06 » : une réponse gardée par
   l'ancienne version (sans ce bloc) n'est pas reprise. (La clé du cache reste « sante_v03 » : d'autres fichiers l'effacent.) */
var SANTE_LISTE_FORMAT = "v06";
function santeApi_() {
  var c = CacheService.getScriptCache(), k = "sante_v03", s = c.get(k);
  if (s) { try { var g = JSON.parse(s); if (g && g.format === SANTE_LISTE_FORMAT) return santeNotesApi_(g); } catch (x) { /* relue ci-dessous */ } }
  var out;
  try {
    var L = JSON.parse(DriveApp.getFileById(santeListeFichier_()).getBlob().getDataAsString("UTF-8")), now = new Date();
    out = { format: SANTE_LISTE_FORMAT, genere: L.genere_le || "", passage: String(L.passage || "").slice(0, 10), probleme: String(L.probleme || "").slice(0, 400), rappels: L.rappels || [], vaches: [], laitSepare: [] };
    (L.vaches || []).forEach(function (v) {
      var t = v.traitement || {};
      out.vaches.push({ numero: v.numero, nom: v.nom || "", lactation: v.lactation, jours: v.jours_lactation, robot: v.robot || "",
        niveau: v.niveau_attention || 0, changement: v.changement_attention || "", criteres: v.criteres || [],
        pourquoi: (v.pourquoi || []).slice(0, 6), reproduction: (v.reproduction || {}).etat || "",
        /* v0.5.3 : pour le premier diagnostic de Claude et le tri des contrôles (« Bovins à consulter ») */
        categorie: v.categorie || "", suspicions: santeSuspicionsApi_(v.suspicions), mesures: santeMesuresApi_(v.mesures), normale: santeNormaleApi_(v.normale),
        traitement: t.maladie || t.debut ? { maladie: String(t.maladie || "").slice(0, 80), debut: String(t.debut || "").slice(0, 16), fin: String(t.fin || "").slice(0, 16),
          quartiers: (Array.isArray(t.quartiers) ? t.quartiers : []).slice(0, 4).map(function (x) { return String(x).slice(0, 4); }) } : null,
        courbes: String(v.courbes_depuis_traitement || "").slice(0, 20),
        /* v0.5.5 : passages santé de 13 h et 17 h : vache vue ce matin qui va moins bien → contrôle court */
        vueMatin: !!v.vue_matin, revoir: santeRevoirApi_(v.revoir),
        /* v0.6.0 : santé v6 (poids, gestation, quartiers, alertes du robot…) ; null si le PC ne l'écrit pas encore */
        v6: santeV6Api_(v.v6) });
      if (t.lait_separe_jusqu_au && new Date(t.lait_separe_jusqu_au) > now)
        out.laitSepare.push({ numero: v.numero, jusquau: t.lait_separe_jusqu_au, maladie: t.maladie || "" });
    });
    out.vaches.sort(function (a, b) { return b.niveau - a.niveau; });
    /* v0.5.5 : « vue le matin » = examinée dans l'appli aujourd'hui avant cette liste (réponse de Kevin du 07/12) */
    if (out.vaches.some(function (v) { return v.vueMatin; })) {
      var ex = []; try { if (typeof santeExamineesDuJour_ === "function") ex = santeExamineesDuJour_(L.genere_le ? new Date(L.genere_le) : now); } catch (e) { ex = []; }
      var meme = function (a, b) { return typeof santeMemeAnimal_ === "function" ? santeMemeAnimal_(a, b) : String(a) === String(b); };
      out.vaches.forEach(function (v) { if (v.vueMatin) v.vueMatin = ex.some(function (a) { return meme(a, v.numero); }); });
    }
    out.suivi = (L.suivi || []).slice(0, 80).map(function (x) {
      return { numero: String(x.numero || ""), mesures: santeMesuresApi_(x.mesures), normale: santeNormaleApi_(x.normale), courbes: String(x.courbes_depuis_traitement || "").slice(0, 20) };
    });
    /* v0.6.1 (lot b) : carte d'attention courte de chaque vache (ligne, quartier, gravité, cause), calculée une fois, gardée avec la liste */
    try { if (typeof santeAttentionCalculer_ === "function") santeAttentionCalculer_(out, L); } catch (xa) { /* liste sans carte courte */ }
    /* v0.6.0 : une liste trop grosse pour le cache (100 ko) reste lisible : elle est seulement relue au prochain appel */
    try { c.put(k, JSON.stringify(out), 600); } catch (xc) { /* pas gardée */ }
  } catch (e) { out = { erreur: "Liste santé illisible : " + e.message }; }
  return santeNotesApi_(out);
}
/* v0.6.1 : ce que les notes de l'assistant ont posé sur une vache (réformée + départ, alertes coupées, diagnostic obligatoire,
   dernière note) → champ « assistant » de la vache (Assistant.gs, assistantEtatListe_). Jamais gardé dans le cache de la liste. */
function santeNotesApi_(o) { if (o && o.vaches && typeof assistantEtatListe_ === "function") { try { assistantEtatListe_(o); } catch (x) { /* liste servie sans */ } } return o; }

/* v0.5.5 : « revoir » d'une vache (passage de 13 h ou 17 h) : heure, raisons (ex. « lait −25 % depuis ce matin »), ce qui n'a pas été fait ce matin */
function santeRevoirApi_(r) {
  if (!r || typeof r !== "object") return null;
  var l = function (x, n, m) { return (Array.isArray(x) ? x : []).slice(0, n).map(function (y) { return String(y).slice(0, m); }).filter(String); };
  var o = { heure: String(r.heure || r.passage || "").slice(0, 5), raisons: l(r.raisons, 6, 140), aFaire: l(r.a_faire, 6, 100), pire: !!r.pire };
  return o.raisons.length || o.heure ? o : null;
}
/* v0.5.3 : morceaux de la liste santé passés tels quels, bornés (chiffres seulement, aucun texte libre long) */
function santeSerieApi_(l) { return (Array.isArray(l) ? l : []).slice(-7).map(function (v) { var n = Number(v); return v === null || v === "" || isNaN(n) ? null : n; }); }
function santeMesuresApi_(m) {
  if (!m || typeof m !== "object") return null;
  var d = m.dernieres_24h || {}, n = function (v) { var x = Number(v); return v === null || v === "" || v === undefined || isNaN(x) ? null : x; };
  return { jours: (Array.isArray(m.jours) ? m.jours : []).slice(-7).map(function (j) { return String(j).slice(0, 10); }),
    rumination: santeSerieApi_(m.rumination), ingestion: santeSerieApi_(m.ingestion), lait: santeSerieApi_(m.lait), temp_lait_max: santeSerieApi_(m.temp_lait_max),
    dernieres_24h: { rumination: n(d.rumination), ingestion: n(d.ingestion), lait: n(d.lait), temp_lait_max: n(d.temp_lait_max) } };
}
function santeNormaleApi_(o) {
  if (!o || typeof o !== "object") return null;
  var n = function (v) { var x = Number(v); return v === null || v === "" || v === undefined || isNaN(x) ? null : x; };
  /* v0.6.0 : normale d'ingestion passée si le PC l'écrit (fiche T-1 : ingestion −20 % de la normale) */
  return { lait: n(o.lait), rumination: n(o.rumination), temp_lait_max: n(o.temp_lait_max), ingestion: n(o.ingestion) };
}
/* v0.6.0 (santé v6) : bloc « v6 » d'une vache, écrit par le PC des robots (prompt du passage du matin). Recopié champ par champ,
   borné ; un champ absent vaut null : l'appli pose alors la question (poids estimé, « elle est pleine ? »…). Rien n'est deviné. */
var SANTE_V6_QUARTIERS = ["AVG", "AVD", "ARG", "ARD"];
function santeV6Api_(o) {
  if (!o || typeof o !== "object" || Object.prototype.toString.call(o) === "[object Array]") return null;
  var n = function (v) { var x = typeof v === "number" ? v : Number(String(v === null || v === undefined ? "" : v).replace(",", ".").replace(/\s/g, "")); return v === null || v === "" || v === undefined || !isFinite(x) ? null : x; };
  var b = function (v) { if (v === true || v === false) return v; var t = String(v === null || v === undefined ? "" : v).trim().toLowerCase(); return /^(oui|vrai|true|1)$/.test(t) ? true : /^(non|faux|false|0)$/.test(t) ? false : null; };
  var t = function (v, m) { return v === null || v === undefined || v === "" || typeof v === "object" ? null : String(v).slice(0, m || 40); };
  var nt = function (v, m) { var x = n(v); return x !== null ? x : t(v, m); };   // nombre si c'en est un, sinon court texte
  var q = null;
  if (o.quartiers && typeof o.quartiers === "object") {
    q = {};
    SANTE_V6_QUARTIERS.forEach(function (k) {
      var x = o.quartiers[k];
      q[k] = x && typeof x === "object" ? { conductivite: n(x.conductivite), temperature: n(x.temperature), alerte: b(x.alerte) !== null ? b(x.alerte) : t(x.alerte, 40) } : null;
    });
  }
  return { poids_kg: n(o.poids_kg), poids_date: t(o.poids_date, 25), gestante: b(o.gestante), gestation_j: n(o.gestation_j), tarie: b(o.tarie),
    lot: t(o.lot, 40), au_robot: b(o.au_robot), propylene_robot: n(o.propylene_robot), cellules: n(o.cellules), quartiers: q, activite: nt(o.activite, 40),
    alertes_robot: (Object.prototype.toString.call(o.alertes_robot) === "[object Array]" ? o.alertes_robot : []).slice(0, 8).map(function (x) { return String(x === null || x === undefined ? "" : x).slice(0, 140); }).filter(String),
    mammites_lactation: n(o.mammites_lactation), derniere_mammite: t(o.derniere_mammite, 25),
    /* v0.6.0 (décision de Kevin du 20/12 : inséminée = gestante possible) : recopiés seulement s'ils sont écrits par le PC des robots,
       jamais déduits ici. inseminee : true | false | null (inconnu) ; date_insemination : « AAAA-MM-JJ » ou null */
    inseminee: b(o.inseminee), date_insemination: santeV6DateApi_(o.date_insemination) };
}
/* date écrite par le PC des robots : « AAAA-MM-JJ » (une heure après est ignorée) ou « JJ/MM/AAAA » → « AAAA-MM-JJ » ; sinon null */
function santeV6DateApi_(v) {
  var s = String(v === null || v === undefined ? "" : v).trim(), m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(s);
  if (!m) { var f = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s); if (f) m = [s, f[3], f[2], f[1]]; }
  if (!m) return null;
  var mo = Number(m[2]), j = Number(m[3]);
  return mo >= 1 && mo <= 12 && j >= 1 && j <= 31 ? m[1] + "-" + m[2] + "-" + m[3] : null;
}
function santeSuspicionsApi_(l) {
  return (Array.isArray(l) ? l : []).slice(0, 4).map(function (x) { return { pathologie: String((x || {}).pathologie || "").slice(0, 10), motif: String((x || {}).motif || "").slice(0, 300) }; });
}

/* ---------- outils ---------- */
function ongletApi_(nom, entetes) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(nom);
  if (!sh) {
    sh = ss.insertSheet(nom);
    if (typeof sh.getMaxColumns === "function" && sh.getMaxColumns() < entetes.length) sh.insertColumnsAfter(sh.getMaxColumns(), entetes.length - sh.getMaxColumns());   // v0.6.4 : un onglet neuf a 26 colonnes
    sh.getRange(1, 1, 1, entetes.length).setValues([entetes]).setFontWeight("bold"); sh.setFrozenRows(1);
  }
  return sh;
}

/* =====================================================================
   SOCLE v0.3 : profil, droits, réglages, messages, personnes, photos, images de comparaison
   ===================================================================== */
function kevinSeulApi_(u) { if (u.role !== "kevin") throw new Error("Réservé à Kevin."); }
function tzApi_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }
function quandApi_(d) { return d instanceof Date ? Utilities.formatDate(d, tzApi_(), "dd/MM HH:mm") : String(d || ""); }
/* v0.6.5 : un texte venu de l'extérieur reste un texte dans la feuille.
   - celluleApi_ : à l'écriture d'une case (journal, messages, alertes, à valider) : apostrophe devant (Google ne la rend pas à la lecture).
   - textesRecusApi_ : à l'entrée (api_), une seule fois pour toutes les actions, à tous les niveaux : apostrophe + marque invisible.
     La marque reste dans la case : le texte reste un texte même relu puis réécrit plus tard par un autre fichier ou un déclencheur.
     Pas touchés : nombres signés (-5, +2,5, -0.3), signes seuls (« - », « ++ »), photos (champ base64), action et clé (lues avant).
   - textesRendusApi_ : à la sortie, la marque est retirée : l'écran reçoit exactement ce que la personne a écrit. */
var TEXTE_MARQUE_API = "\u2060";
/* « blancs » = tout ce qui ne se voit pas devant un signe : espaces, caractères de contrôle (Cc) et de format (Cf : sens d'écriture, largeur nulle…),
   lettres vides du coréen, étiquettes U+E0001 à U+E007F. Le drapeau « u » des expressions en dépend. */
var TEXTE_BLANCS_API = "\\s\\p{Cc}\\p{Cf}\\u115f\\u1160\\u2060-\\u206f\\u3164\\uffa0\\u{e0000}-\\u{e007f}'", TEXTE_SIGNES_API = "=+\\-@\\uff1d\\uff0b\\uff0d\\uff20";
/* devant un signe, en plus : tout le reste de la famille « C » (demi-caractères isolés, usage privé, FFFE), les accents seuls et sélecteurs de variante (M), le braille vide */
var TEXTE_SIGNE_RE_API = new RegExp("^[" + TEXTE_BLANCS_API + "\\p{C}\\p{M}\\u2800]*[" + TEXTE_SIGNES_API + "]", "u"), TEXTE_VIDE_RE_API = new RegExp("^[" + TEXTE_BLANCS_API + TEXTE_SIGNES_API + "]*$", "u");
var TEXTE_NOMBRE_RE_API = /^\s*[+-]\s*(\d[\d\s]*([.,]\d*)?|[.,]\d+)\s*$/;
function celluleApi_(v) { return typeof v === "string" && v.charAt(0) !== "'" && TEXTE_SIGNE_RE_API.test(v) ? "'" + v : v; }
/* v0.6.6 : TOUTE écriture d'un texte reçu, dans tous les fichiers .gs, passe par caseApi_ (une ligne : .map(caseApi_)) ou casesApi_ (plusieurs
   lignes) = celluleApi_, sauf un nombre signé écrit en texte (« -5 »), qui reste un nombre dans la feuille. Nombres et dates : jamais touchés. */
function caseApi_(v) { return typeof v === "string" && v.length < 40 && TEXTE_NOMBRE_RE_API.test(v) ? v : celluleApi_(v); }
function casesApi_(lignes) { return lignes.map(function (r) { return r.map(caseApi_); }); }
function texteRecuApi_(s) { return !TEXTE_SIGNE_RE_API.test(s) || (s.length < 40 && TEXTE_NOMBRE_RE_API.test(s)) || TEXTE_VIDE_RE_API.test(s) ? s : "'" + TEXTE_MARQUE_API + s; }
function textesRecusApi_(o) {
  Object.keys(o).forEach(function (k) {
    var v = o[k], k2 = texteRecuApi_(k);
    if (typeof v === "string") { if (k !== "base64") v = texteRecuApi_(v); } else if (v && typeof v === "object") textesRecusApi_(v);
    if (k2 !== k) { delete o[k]; o[k2] = v; } else if (v !== o[k]) o[k] = v;
  });
}
function textesRendusApi_(json) { return json.indexOf(TEXTE_MARQUE_API) < 0 ? json : json.replace(/'?\u2060/g, ""); }
function texteCourtApi_(v, n) { return String(v === null || v === undefined ? "" : v).slice(0, n || 500); }

/* ---------- personnes (clés dans les propriétés du script) ---------- */
/* v0.7.3 : lecture d'une propriété du script. Une lecture qui LÈVE (quota Google, panne) : « Serveur occupé », jamais « reconnecter »
   (le téléphone effacerait ses chiffres), et jamais une liste vide qui serait ensuite réécrite. */
function propLireApi_(nom) {
  try { return PropertiesService.getScriptProperties().getProperty(nom); }
  catch (e) { if (typeof console !== "undefined") console.warn("propriété " + nom + " : " + String(e && e.message).slice(0, 150)); throw new Error("Serveur occupé, une opération est en cours, réessaie."); }
}
/* lue une seule fois par appel (gardée avec l'appel ; oubliée à la prise du verrou et à toute écriture de clé ou de réglage) */
var PROPS_HORS_APPEL = null;   // même mémoire pour un calcul lancé par un déclencheur (pas d'appel en cours)
function propAppelApi_(nom) {
  var porte = REQ_API || PROPS_HORS_APPEL;
  if (!porte) return propLireApi_(nom);
  var m = porte.props || (porte.props = {});
  if (!Object.prototype.hasOwnProperty.call(m, nom)) m[nom] = propLireApi_(nom);
  return m[nom];
}
function propOublierApi_() { if (REQ_API) REQ_API.props = null; if (PROPS_HORS_APPEL) PROPS_HORS_APPEL.props = null; }
function propUneFoisApi_(f) {
  if (REQ_API || PROPS_HORS_APPEL) return f();
  PROPS_HORS_APPEL = {};
  try { return f(); } finally { PROPS_HORS_APPEL = null; }
}
/* la propriété de script REGLAGES (JSON), pour mel_reglage_ : {} si vide ou abîmée */
function reglagesProprietesApi_() { try { return JSON.parse(propAppelApi_("REGLAGES") || "{}") || {}; } catch (e) { return {}; } }
function clesApi_() { var s = propAppelApi_("API_CLES"); try { return JSON.parse(s || "{}"); } catch (x) { return {}; } }
function ecrireClesApi_(m) { PropertiesService.getScriptProperties().setProperty("API_CLES", JSON.stringify(m)); propOublierApi_(); }
/* v0.4 : onglet « Personnes » (Prénom | Rôle | Adresse mail | Actif | Remarque) : c'est lui qui dit QUI peut se connecter
   par code mail (seules les adresses écrites ici sont acceptées). Les anciens liens (API_CLES) y sont recopiés par
   personnesInstallerApi_(). Une case Rôle ou Actif remplie dans l'onglet passe avant API_CLES. Adresses : jamais dans le dépôt. */
/* même personne malgré l'orthographe : « Mathéo » = « Matteo », « Élise » = « Elise » (sans accents, sans h, lettres doublées simples) */
function clePersApi_(p) { return String(p || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/h/g, "").replace(/(.)\1/g, "$1").trim(); }
function normMailApi_(m) { return String(m || "").trim().toLowerCase(); }
function mailValideApi_(m) { return /^[^\s@<>(),;:"]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/.test(normMailApi_(m)); }
function personnesFeuilleApi_() {
  var c = CacheService.getScriptCache(), s = c.get("personnes_v04");
  if (s) { try { return JSON.parse(s); } catch (x) {} }
  var sh = SpreadsheetApp.getActive().getSheetByName(API_PERSONNES), out = [];
  if (sh && sh.getLastRow() > 1) {
    var v = sh.getRange(1, 1, sh.getLastRow(), Math.max(sh.getLastColumn(), 4)).getDisplayValues(), col = imagesColonnesApi_(v[0]);
    v.slice(1).forEach(function (r, i) {
      var pr = col(r, "prenom"); if (!pr) return;
      var act = col(r, "actif");
      out.push({ prenom: pr, role: col(r, "role").toLowerCase(), mail: normMailApi_(col(r, "adresse_mail")), actif: act === "" ? null : !/^(non|faux|false|0)$/i.test(act), ligne: i + 2 });
    });
  }
  c.put("personnes_v04", JSON.stringify(out), 120);
  return out;
}
/* toutes les personnes : anciennes clés (API_CLES) + onglet Personnes (qui passe avant) → {prenom minuscule: {prenom, role, actif, mail}} */
function personnesTableApi_() {
  var m = clesApi_(), t = {};
  for (var c in m) {
    var x = m[c]; if (!x || !x.prenom) continue;
    var k = clePersApi_(x.prenom);
    if (t[k]) { if (x.actif !== false) t[k].actif = true; continue; }
    t[k] = { prenom: x.prenom, role: x.role === "admin" ? "kevin" : x.role, actif: x.actif !== false, mail: "" };
  }
  personnesFeuilleApi_().forEach(function (f) {
    var k = clePersApi_(f.prenom), x = t[k] || (t[k] = { prenom: f.prenom, role: "salarie", actif: true, mail: "" });
    x.prenom = f.prenom;                                   // l'orthographe de l'onglet Personnes fait foi
    if (f.role) x.role = f.role === "admin" ? "kevin" : f.role;
    if (f.actif !== null) x.actif = f.actif;
    if (f.mail) x.mail = f.mail;
  });
  for (var k2 in t) if (ROLES_API.indexOf(t[k2].role) < 0) t[k2].role = "salarie";
  return t;
}
function personneApi_(prenom) { return propreApi_(personnesTableApi_(), clePersApi_(prenom)) || null; }
function personnesApi_(tous) {
  var t = personnesTableApi_(), out = [];
  for (var k in t) { var x = t[k]; if (!tous && !x.actif) continue; out.push({ prenom: x.prenom, role: x.role, actif: x.actif }); }
  return out.sort(function (a, b) { return a.prenom < b.prenom ? -1 : 1; });
}
/* crée l'onglet Personnes s'il manque et y recopie les personnes des anciens liens (sans adresse) */
function personnesInstallerApi_() {
  var sh = ongletApi_(API_PERSONNES, PERSONNES_ENTETES);
  var deja = {}; personnesFeuilleApi_().forEach(function (f) { deja[clePersApi_(f.prenom)] = 1; });
  var t = personnesTableApi_(), lignes = [];
  for (var k in t) if (!deja[k]) lignes.push([t[k].prenom, t[k].role, "", t[k].actif ? "oui" : "non", "repris des liens personnels"]);
  if (lignes.length) sh.getRange(sh.getLastRow() + 1, 1, lignes.length, PERSONNES_ENTETES.length).setValues(casesApi_(lignes));
  CacheService.getScriptCache().remove("personnes_v04");
  return sh;
}
/* À lancer une fois depuis l'éditeur (mise en ligne v0.4) : crée l'onglet Personnes avec les personnes des anciens liens.
   Ensuite, coller les adresses (fichier hors dépôt) ou les taper dans Administration › Personnes. */
function personnesInstaller() { personnesInstallerApi_(); return "onglet « " + API_PERSONNES + " » prêt : " + personnesFeuilleApi_().length + " personne(s)"; }
/* écrit Rôle / Adresse mail / Actif d'une personne dans l'onglet Personnes (crée la ligne si besoin) */
function ecrirePersonneFeuilleApi_(prenom, champs) {
  var sh = personnesInstallerApi_(), f = personnesFeuilleApi_().filter(function (x) { return clePersApi_(x.prenom) === clePersApi_(prenom); })[0];
  var tete = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 4)).getDisplayValues()[0];
  var idx = {}; tete.forEach(function (h, i) { idx[String(h).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")] = i + 1; });
  var lig = f ? f.ligne : sh.getLastRow() + 1;
  if (!f) sh.getRange(lig, 1, 1, 4).setValues(casesApi_([[prenom, champs.role || "salarie", "", "oui"]]));
  if (champs.role !== undefined && idx.role) sh.getRange(lig, idx.role).setValue(caseApi_(champs.role));
  if (champs.mail !== undefined && idx.adresse_mail) sh.getRange(lig, idx.adresse_mail).setValue(caseApi_(champs.mail));
  if (champs.actif !== undefined && idx.actif) sh.getRange(lig, idx.actif).setValue(champs.actif ? "oui" : "non");
  SpreadsheetApp.flush();   // v0.6.5 : vraiment écrit avant de rendre le verrou et de vider le cache
  CacheService.getScriptCache().remove("personnes_v04");
}
function lienAppliApi_(appli, cle) {
  var base = String(appli || "");
  if (!/^https:\/\/[^?#\s]+$/.test(base)) base = "https://bureauver.github.io/arvorik-appli/";
  return base + "?cle=" + cle;
}

/* ---------- droits : onglet « Droits » (ligne 1 : Module | prénoms… ; cellule oui / non / vide = par défaut) ---------- */
function droitsApi_() {
  var c = CacheService.getScriptCache(), s = c.get("droits_v03");
  if (s) return JSON.parse(s);
  var sh = SpreadsheetApp.getActive().getSheetByName(API_DROITS), t = {};
  if (sh && sh.getLastRow() >= 1 && sh.getLastColumn() >= 2) {
    var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getDisplayValues();
    for (var j = 1; j < v[0].length; j++) {
      var pr = String(v[0][j]).trim(); if (!pr) continue; t[pr] = {};
      for (var i = 1; i < v.length; i++) {
        var mod = String(v[i][0]).trim(), x = String(v[i][j]).trim().toLowerCase();
        if (!mod) continue;
        if (/^(oui|vrai|true|x|1)$/.test(x)) t[pr][mod] = true; else if (/^(non|faux|false|0)$/.test(x)) t[pr][mod] = false;
      }
    }
  }
  c.put("droits_v03", JSON.stringify(t), 120);
  return t;
}
function droitModuleApi_(u, mod) {
  /* v0.6.0 : écran fermé pour cette personne (ex. santé v6 en temps 1, ou « non » = retour arrière) : refusé, Kevin compris */
  var fo = GLOBAL_API["mod_" + mod + "_ouvert_"];
  if (typeof fo === "function") { var ouvert = true; try { ouvert = fo(u) !== false; } catch (e) { ouvert = false; } if (!ouvert) return false; }
  if (u.role === "kevin") return true;
  var d = propreApi_(propreApi_(droitsApi_(), u.prenom), mod);
  if (d === true || d === false) return d;
  var f = GLOBAL_API["mod_" + mod + "_roles_"];
  var roles = (typeof f === "function") ? f() : ROLES_DEFAUT_API;
  if (roles.length === 1 && roles[0] === "kevin") return false;   // groupe « kevin »
  return roles.indexOf(u.role) >= 0 || (u.role === "responsable" && roles.indexOf("salarie") >= 0);
}
function ecrireDroitApi_(prenom, mod, voit) {
  var sh = ongletApi_(API_DROITS, ["Module"]);
  var n = Math.max(sh.getLastRow(), 1), l = Math.max(sh.getLastColumn(), 1);
  var tete = sh.getRange(1, 1, 1, l).getDisplayValues()[0], col = tete.indexOf(prenom) + 1;
  if (!col) { col = l + 1; sh.getRange(1, col).setValue(caseApi_(prenom)).setFontWeight("bold"); }
  var mods = n > 1 ? sh.getRange(2, 1, n - 1, 1).getDisplayValues().map(function (r) { return r[0]; }) : [];
  var lig = mods.indexOf(mod) + 2;
  if (lig < 2) { lig = n + 1; sh.getRange(lig, 1).setValue(caseApi_(mod)); }
  sh.getRange(lig, col).setValue(voit === true ? "oui" : voit === false ? "non" : "");
  CacheService.getScriptCache().remove("droits_v03");
}

/* ---------- réglages : onglet « Reglages » (Clé | Valeur | Description | Module | Modifié par | Modifié le) ---------- */
var REGLAGES_ENTETES = ["Clé", "Valeur", "Description", "Module", "Modifié par", "Modifié le"];
function reglagesApi_() {
  var c = CacheService.getScriptCache(), s = c.get("reglages_v03");
  if (s) return JSON.parse(s);
  var sh = SpreadsheetApp.getActive().getSheetByName(API_REGLAGES), out = [];
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 6).getDisplayValues().forEach(function (r) {
      if (r[0]) out.push({ cle: r[0], valeur: r[1], description: r[2], module: r[3], modifie_par: r[4], modifie_le: r[5] });
    });
  }
  c.put("reglages_v03", JSON.stringify(out), 300);
  return out;
}
/* Pour les fichiers des modules : reglageApi_("gnr.tolerance", 2) → la valeur choisie par Kevin, sinon le défaut. */
function reglageApi_(cle, defaut) {
  var r = reglagesApi_().filter(function (x) { return x.cle === cle; })[0];
  if (!r || r.valeur === "") return defaut;
  if (typeof defaut === "number") { var n = Number(String(r.valeur).replace(",", ".").replace(/\s/g, "")); return isNaN(n) ? defaut : n; }
  if (typeof defaut === "boolean") return /^(oui|vrai|true|1|x)$/i.test(r.valeur);
  return r.valeur;
}
function ecrireReglageApi_(u, cle, valeur, description, module, maxLong) {
  if (!/^[a-z0-9_]+\.[a-z0-9_.]+$/.test(cle)) throw new Error("Clé de réglage invalide : " + cle);
  var sh = ongletApi_(API_REGLAGES, REGLAGES_ENTETES), n = sh.getLastRow();
  var cles = n > 1 ? sh.getRange(2, 1, n - 1, 1).getDisplayValues().map(function (r) { return r[0]; }) : [];
  var lig = cles.indexOf(cle) + 2;
  var ligne = [cle, texteCourtApi_(valeur, maxLong || 1000), texteCourtApi_(description, 300), texteCourtApi_(module || cle.split(".")[0], 40), u.prenom, new Date()];
  if (lig < 2) sh.appendRow(ligne.map(caseApi_)); else sh.getRange(lig, 1, 1, 6).setValues(casesApi_([ligne]));
  CacheService.getScriptCache().remove("reglages_v03");
  propOublierApi_();
}
/* Pour les fichiers des modules (ex. Stocks.gs) : écrire un réglage depuis le serveur. Objet → JSON (jusqu'à 45 000 caractères).
   « Modifié par » = la personne de l'appel en cours (Kevin), sinon « Appli ». */
function reglageEcrireApi_(cle, valeur) {
  var u = (REQ_API && REQ_API.u) || { prenom: "Appli", role: "kevin" };
  var v = valeur !== null && typeof valeur === "object" ? JSON.stringify(valeur) : (valeur === undefined || valeur === null ? "" : String(valeur));
  ecrireReglageApi_(u, cle, v, "", String(cle).split(".")[0], 45000);
  return true;
}
function reglagesEnObjetApi_() { var o = {}; reglagesApi_().forEach(function (x) { o[x.cle] = x.valeur; }); return o; }

/* ---------- messages : onglet « Messages » (Id | Horodatage | De | À | Texte | Lien | Lu par | Module) ---------- */
var MESSAGES_ENTETES = ["Id", "Horodatage", "De", "À", "Texte", "Lien", "Lu par", "Module", "Visible dès"];
/* v0.5 : colonne 9 « Visible dès » : un message automatique envoyé hors des heures de travail de la personne n'apparaît
   (et ne la prévient) qu'au début de ses heures. L'onglet d'une base v0.4 reçoit l'en-tête au premier message différé. */
function ongletMessagesApi_() {
  var sh = ongletApi_(API_MESSAGES, MESSAGES_ENTETES);
  if (sh.getRange(1, 9).getValue() === "") sh.getRange(1, 9).setValue("Visible dès").setFontWeight("bold");
  return sh;
}
var MESSAGES_CACHE = "messages_lignes_v1";
function messagesLignesApi_() {
  var c = CacheService.getScriptCache(), s = c.get(MESSAGES_CACHE);
  if (s) { try { return JSON.parse(s).map(function (r) { r[1] = r[1] ? new Date(r[1]) : ""; r[8] = r[8] ? new Date(r[8]) : ""; return r; }); } catch (x) {} }
  var sh = SpreadsheetApp.getActive().getSheetByName(API_MESSAGES);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 500), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, 9).getValues();
  try {
    var txt = JSON.stringify(v.map(function (r) { var r2 = r.slice(); r2[1] = r[1] instanceof Date ? r[1].getTime() : (r[1] ? new Date(r[1]).getTime() || "" : "");
      r2[8] = r[8] instanceof Date ? r[8].getTime() : (r[8] ? new Date(r[8]).getTime() || "" : ""); return r2; }));
    if (txt.length < 95000) c.put(MESSAGES_CACHE, txt, 60);
  } catch (x) {}
  return v;
}
function messagesCacheEffacerApi_() { try { CacheService.getScriptCache().remove(MESSAGES_CACHE); } catch (x) {} }
/* v0.6.1 (lot a) : la liste ne garde que les messages écrits par une personne et les alertes urgentes
   (texte « URGENT : … » : vache qui se dégrade, stock de médicament sous le minimum, alertes rouges). Les résumés
   automatiques (« Résumé du … », « Pas fait le … ») ne sont plus créés ; les autres messages de l'appli sont cachés. */
function messageAffichableApi_(de, texte) {
  if (!/^Appli/i.test(String(de || "").trim())) return true;
  return /^URGENT\b/.test(String(texte || "").trim());
}
/* À LANCER UNE FOIS depuis l'éditeur Apps Script (v0.6.1) : efface les anciens résumés automatiques déjà enregistrés
   (auteur « Appli », module « journee », texte « Résumé du … » ou « Pas fait le … ») et RIEN d'autre. Renvoie le nombre effacé. */
function messagesEffacerResumes() {
  return verrouApi_(function () {
    var sh = SpreadsheetApp.getActive().getSheetByName(API_MESSAGES), n = 0;
    if (sh && sh.getLastRow() >= 2) {
      var v = sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues();
      for (var i = v.length - 1; i >= 0; i--) {
        var r = v[i];
        if (String(r[2]).trim() === "Appli" && String(r[7]).trim() === "journee" && /^(Résumé du |Pas fait le )/.test(String(r[4]))) { sh.deleteRows(i + 2, 1); n++; }
      }
    }
    messagesCacheEffacerApi_();
    try { journalApi_({ prenom: "Appli", role: "kevin" }, "messages : résumés effacés", n + " ancien(s) résumé(s) automatique(s) effacé(s)"); } catch (x) {}
    return { effaces: n, texte: n + " ancien(s) résumé(s) automatique(s) effacé(s)." };
  });
}
/* un message envoyé à « a » (prénom, rôle ou « tous ») est-il pour cette personne {prenom, role} ? */
function messagePourApi_(a, u) { return a === u.prenom || a === "tous" || a === u.role || (a === "salarie" && (u.role === "chauffeur" || u.role === "responsable")); }
function messagesPourApi_(u) {
  var v = messagesLignesApi_();
  if (!v.length) return { liste: [], nonLus: 0 };
  var liste = [], maintenant = new Date();
  for (var i = v.length - 1; i >= 0 && liste.length < 40; i--) {
    var r = v[i], a = String(r[3]), de = String(r[2]);
    if (!messageAffichableApi_(de, r[4])) continue;
    if (!(de === u.prenom || messagePourApi_(a, u))) continue;
    var vis = r[8] instanceof Date ? r[8] : (r[8] ? new Date(r[8]) : null);
    if (vis && !isNaN(vis.getTime()) && vis > maintenant && de !== u.prenom) continue;   // v0.5 : hors des heures de travail de la personne
    var lus = String(r[6] || "").split(",").map(function (x) { return x.trim(); });
    liste.push({ id: String(r[0]), de: de, a: a, texte: String(r[4]), lien: String(r[5] || ""), quand: quandApi_(r[1]), lu: de === u.prenom || lus.indexOf(u.prenom) >= 0 });
  }
  return { liste: liste, nonLus: liste.filter(function (m) { return !m.lu; }).length };
}
function envoyerMessageApi_(u, p, visibleDes) {
  var texte = texteCourtApi_(p.texte, 1000).trim();
  if (!texte) throw new Error("Message vide.");
  var a = String(p.a || "kevin").trim();
  if (a === "chauffeur") {   // R7 : chauffeur du jour = choix du jour dans l'appli, sinon planning de Kevin (Melangeuse.gs), sinon réglage
    var cd = "";
    try { cd = typeof mel_chauffeurDuJour_ === "function" ? mel_chauffeurDuJour_() : ""; } catch (x) { cd = ""; }
    cd = cd || reglageApi_("messages.chauffeur_du_jour", "");
    if (cd) a = cd;
  }
  var ok = ["tous", "kevin", "salarie", "chauffeur", "nutritionniste"].indexOf(a) >= 0 || personnesApi_(false).some(function (x) { return x.prenom === a; });
  if (!ok) throw new Error("Destinataire inconnu : " + a);
  if (u.role === "nutritionniste" && a !== "kevin") throw new Error("Les nutritionnistes écrivent à Kevin.");
  var id = String(p._id || Utilities.getUuid()).slice(0, 40), lien = String(p.lien || "");
  if (lien && !/^[a-z0-9_]+(\?[\w=&%.-]*)?$/.test(lien)) lien = "";
  /* v0.5 : p.heures = true (messages automatiques, envoyés par un module) : invisible hors des heures de travail de la personne */
  if (!(visibleDes instanceof Date) && p.heures === true) visibleDes = visibleDesPourApi_(a, new Date());
  var ligne = [id, new Date(), u.prenom, a, texte, lien, "", texteCourtApi_(p.module, 40)];
  ligne = ligne.map(celluleApi_);
  if (visibleDes instanceof Date) { ligne.push(visibleDes); ongletMessagesApi_().appendRow(ligne); }
  else ongletApi_(API_MESSAGES, MESSAGES_ENTETES).appendRow(ligne);
  messagesCacheEffacerApi_();
  return { message: { id: id, de: u.prenom, a: a, texte: texte, lien: lien, quand: quandApi_(new Date()), lu: true }, visibleDes: visibleDes instanceof Date ? visibleDes : null };
}
/* Pour les fichiers des modules : message automatique (ex. au chauffeur).
   v0.5 : opts.heures = true → si la personne (a = prénom ou « kevin ») est hors de ses heures de travail, le message reste
   invisible jusqu'au début de ses heures (pas de notification la nuit). Renvoie {message, visibleDes}. */
function messageApi_(de, a, texte, lien, module, opts) {
  return envoyerMessageApi_({ prenom: de || "Appli", role: "kevin" }, { a: a, texte: texte, lien: lien || "", module: module || "", heures: !!(opts && opts.heures) });
}
/* destinataire (prénom, ou « kevin ») hors de ses heures de travail → date du début de ses heures ; sinon null (groupes : null) */
function visibleDesPourApi_(a, d) {
  var qui = String(a || "");
  if (qui === "kevin") { var k = personnesApi_(false).filter(function (x) { return x.role === "kevin"; })[0]; qui = k ? k.prenom : ""; }
  if (!qui || ["tous", "salarie", "chauffeur", "nutritionniste"].indexOf(qui) >= 0) return null;
  return dansHeuresTravailApi_(qui, d) ? null : prochainDebutTravailApi_(qui, d);
}
function marquerLuApi_(u, p) {
  var sh = SpreadsheetApp.getActive().getSheetByName(API_MESSAGES);
  if (!sh || sh.getLastRow() < 2) return {};
  var n = Math.min(sh.getLastRow() - 1, 500), d0 = sh.getLastRow() - n + 1, ids = sh.getRange(d0, 1, n, 1).getDisplayValues();
  for (var i = ids.length - 1; i >= 0; i--) if (ids[i][0] === String(p.id)) {
    var c = sh.getRange(d0 + i, 7), lus = String(c.getValue() || "").split(",").map(function (x) { return x.trim(); }).filter(String);
    if (lus.indexOf(u.prenom) < 0) { lus.push(u.prenom); c.setValue(caseApi_(lus.join(", "))); messagesCacheEffacerApi_(); }
    break;
  }
  return {};
}

/* ---------- photos : dossier Drive (réglage photos.dossier), onglet « Photos » ; jamais sur GitHub ---------- */
var PHOTOS_ENTETES = ["Id", "Horodatage", "Prénom", "Module", "Étape", "Référence", "Fichier Drive", "Raison sans photo", "Exemple choisi", "Chiffre lu", "Chiffre retenu"];
function dossierPhotosApi_(sous) {
  var nom = reglageApi_("photos.dossier", "Arvorik – photos appli");
  var it = DriveApp.getFoldersByName(nom), d = it.hasNext() ? it.next() : DriveApp.createFolder(nom);
  if (sous) { var it2 = d.getFoldersByName(sous); d = it2.hasNext() ? it2.next() : d.createFolder(sous); }
  return d;
}
/* Pour les fichiers des modules : enregistre une photo {base64, type} et renvoie l'id du fichier Drive. */
function photoApi_(u, photo, module, nom) {
  if (!photo || !photo.base64) return "";
  var bytes = Utilities.base64Decode(String(photo.base64));
  if (bytes.length > 8 * 1024 * 1024) throw new Error("Photo trop lourde.");
  var type = /^image\/(jpeg|png|webp)$/.test(photo.type) ? photo.type : "image/jpeg";
  var fichier = Utilities.formatDate(new Date(), tzApi_(), "yyyy-MM-dd_HHmmss") + "_" + String(module || "appli").replace(/[^\w-]/g, "") + "_" + String(nom || "").replace(/[^\w-]/g, "").slice(0, 40) + "_" + String(u.prenom).replace(/[^\w-]/g, "") + (type === "image/png" ? ".png" : ".jpg");
  var mois = Utilities.formatDate(new Date(), tzApi_(), "yyyy-MM");
  return dossierPhotosApi_(String(module || "appli") + " " + mois).createFile(Utilities.newBlob(bytes, type, fichier)).getId();
}
/* chiffre d'une photo : un nombre reste un nombre, un texte reste un texte ; une liste ou un objet n'entre jamais tel quel dans la case */
function chiffrePhotoApi_(v) { return v === null || v === undefined ? "" : typeof v === "object" ? texteCourtApi_(JSON.stringify(v), 200) : v; }
function photosEnregistrerApi_(u, p) {
  var mod = String(p.module || "appli").replace(/[^a-z0-9_]/g, "").slice(0, 40);
  /* p.photoModule = true : la photo est gardée par le module lui-même (son action la range dans Drive) ;
     ici, seulement la trace de l'étape (pour Administration › Photos), sans la photo. */
  if (!p.photo && !p.raison && !p.photoModule) throw new Error("Ni photo ni raison.");
  var id = String(p._id || Utilities.getUuid()).slice(0, 40);
  var fichier = p.photo ? photoApi_(u, p.photo, mod, p.cle) : (p.photoModule ? "(photo gardée par le module)" : "");
  ongletApi_(API_PHOTOS, PHOTOS_ENTETES).appendRow([id, new Date(), u.prenom, mod, texteCourtApi_(p.cle, 60), texteCourtApi_(p.ref, 60), fichier,
    texteCourtApi_(p.raison, 200), texteCourtApi_(p.exemple, 120), chiffrePhotoApi_(p.chiffreLu), chiffrePhotoApi_(p.chiffreRetenu)].map(caseApi_));
  return { id: id, fichier: fichier };
}
function photosListeApi_(u, p) {
  kevinSeulApi_(u);
  var sh = SpreadsheetApp.getActive().getSheetByName(API_PHOTOS);
  if (!sh || sh.getLastRow() < 2) return { lignes: [] };
  var n = Math.min(sh.getLastRow() - 1, 200), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, 11).getValues(), out = [];
  for (var i = v.length - 1; i >= 0; i--) {
    var r = v[i];
    out.push({ id: String(r[0]), quand: quandApi_(r[1]), prenom: String(r[2]), module: String(r[3]), cle: String(r[4]), ref: String(r[5]), fichier: String(r[6] || ""),
      lienDrive: idDriveApi_(r[6]) ? "https://drive.google.com/file/d/" + idDriveApi_(r[6]) + "/view" : "", raison: String(r[7] || ""), exemple: String(r[8] || ""), chiffreLu: r[9], chiffreRetenu: r[10] });
  }
  return { lignes: out };
}

/* ---------- images de comparaison : onglet « Images » ----------
   Colonnes (lues par leur nom, l'ordre peut changer) : Id | Catégorie | Titre | Fichier Drive | Source | Actif
   + (v0.3, apps-script/Images.gs) Licence | Valeur | Légende | Type | bloque_accord_editeur.
   « Valeur » = réponse proposée quand le salarié touche l'image. Une ligne avec bloque_accord_editeur = oui
   (images du livre « Le bovin malade ») n'est servie que si le réglage images.bovin_malade_autorise = oui. */
var IMAGES_ENTETES = ["Id", "Catégorie", "Titre", "Fichier Drive", "Source", "Actif", "Licence", "Valeur", "Légende", "Type", "bloque_accord_editeur"];
function idDriveApi_(x) { var s = String(x || "").trim(), m = /\/d\/([\w-]{20,})/.exec(s) || /[?&]id=([\w-]{20,})/.exec(s); return m ? m[1] : (/^[\w-]{20,}$/.test(s) ? s : ""); }
function imagesColonnesApi_(tete) {
  var n = function (x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""); };
  var c = {}; tete.forEach(function (h, k) { c[n(h)] = k; });
  return function (r, nom, defaut) { var k = c[nom]; return k === undefined ? (defaut || "") : String(r[k] === undefined ? "" : r[k]).trim(); };
}
function imagesBloqueesAutoriseesApi_() { return /^(oui|vrai|true|1)$/i.test(String(reglageApi_("images.bovin_malade_autorise", "non")).trim()); }
function imagesListeApi_(u, p) {
  var cat = String(p.categorie || "").trim();
  if (!cat) throw new Error("Catégorie d'images manquante.");
  var sh = SpreadsheetApp.getActive().getSheetByName(API_IMAGES);
  if (!sh) { ongletApi_(API_IMAGES, IMAGES_ENTETES); return { images: [] }; }
  if (sh.getLastRow() < 2) return { images: [] };
  var nc = Math.max(sh.getLastColumn(), 6), v = sh.getRange(1, 1, sh.getLastRow(), nc).getDisplayValues(), col = imagesColonnesApi_(v[0]);
  var max = reglageApi_("images.taille_max_ko", 300) * 1024, cache = CacheService.getScriptCache(), out = [], bloqueesOk = imagesBloqueesAutoriseesApi_();
  v.slice(1).forEach(function (r) {
    if (col(r, "categorie").toLowerCase() !== cat.toLowerCase() || /^(non|faux|false|0)\b/i.test(col(r, "actif"))) return;
    if (/^(oui|vrai|true|1|x)$/i.test(col(r, "bloque_accord_editeur")) && !bloqueesOk) return;   // accord écrit de l'éditeur pas encore reçu
    var urlImg = "", f = col(r, "fichier_drive"), id = idDriveApi_(f);
    if (id) {
      var k = "img_" + id; urlImg = cache.get(k) || "";
      if (!urlImg) {
        try {
          var file = DriveApp.getFileById(id), b = file.getBlob();
          if (b.getBytes().length > max) b = file.getThumbnail();
          urlImg = "data:" + (b.getContentType() || "image/jpeg") + ";base64," + Utilities.base64Encode(b.getBytes());
          if (urlImg.length < 95000) cache.put(k, urlImg, 21600);
        } catch (e) { urlImg = ""; }
      }
    } else if (/^https:\/\//.test(f)) urlImg = f;      // image libre de droits déjà en ligne
    if (urlImg) out.push({ id: col(r, "id") || id, categorie: cat, titre: col(r, "titre"), url: urlImg, source: col(r, "source"),
      licence: col(r, "licence"), valeur: col(r, "valeur"), legende: col(r, "legende"), type: col(r, "type") });
  });
  return { images: out };
}

/* ---------- journal ---------- */
function journalListeApi_(u, p) {
  kevinSeulApi_(u);
  var sh = SpreadsheetApp.getActive().getSheetByName(API_JOURNAL);
  if (!sh || sh.getLastRow() < 2) return { lignes: [], parPersonne: [] };
  var n = Math.min(sh.getLastRow() - 1, 2000), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, 5).getValues();
  var nutri = {}; personnesApi_(true).forEach(function (x) { if (x.role === "nutritionniste") nutri[x.prenom] = 1; });
  var lignes = [], par = {};
  for (var i = v.length - 1; i >= 0; i--) {
    var r = v[i];
    if (p.filtre === "nutritionnistes" && !(r[4] === "nutritionniste" || nutri[r[1]])) continue;
    if (p.filtre === "nutritionnistes") par[r[1]] = (par[r[1]] || 0) + 1;
    if (lignes.length < 150) lignes.push({ quand: r[0] instanceof Date ? Utilities.formatDate(r[0], tzApi_(), "dd/MM HH:mm:ss") : String(r[0]), prenom: String(r[1]), action: String(r[2]), detail: String(r[3]) });
  }
  return { lignes: lignes, parPersonne: Object.keys(par).map(function (k) { return { prenom: k, nb: par[k] }; }) };
}

/* =====================================================================
   IDENTIFICATION v0.4 : première connexion par code reçu par mail (MailApp, gratuit)
   1. auth.demander {mail} : l'adresse doit être dans l'onglet Personnes (personne active) → code à 6 chiffres, 15 min.
   2. auth.confirmer {mail, code, appareil} : bon code → jeton d'appareil « ap_… » (gardé sur le téléphone seulement).
      5 codes faux → blocage 15 min. 3 codes envoyés au plus par quart d'heure.
   v0.6.5, sans mail : 1. socle.code_entree {prenom} (Kevin seul) : code à 6 chiffres montré à Kevin, qui le donne à la personne.
      2. auth.code {code, appareil} : bon code → le même jeton d'appareil. Un seul code en cours pour toute la ferme, 15 min, une seule
      fois, annulé après 5 codes faux (pas de blocage : Kevin en refait un). Jamais pour le compte de Kevin.
   Rien de secret n'est écrit en clair : les codes et les jetons sont gardés « hachés » (SHA-256) dans les propriétés
   du script (AUTH_CODES, API_APPAREILS). Kevin retire un appareil dans Administration › Personnes.
   ===================================================================== */
var AUTH_MINUTES = 15, AUTH_ESSAIS_MAX = 5, AUTH_ENVOIS_MAX = 3;
var AUTH_ACTIONS = {};
function hacherApi_(t) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(t), Utilities.Charset.UTF_8)
    .map(function (b) { var h = (b < 0 ? b + 256 : b).toString(16); return h.length < 2 ? "0" + h : h; }).join("");
}
function lireJsonPropApi_(nom) { var s = propLireApi_(nom); try { return JSON.parse(s || "{}") || {}; } catch (x) { return {}; } }
function ecrireJsonPropApi_(nom, o) { PropertiesService.getScriptProperties().setProperty(nom, JSON.stringify(o)); }
function appareilsApi_() { return lireJsonPropApi_("API_APPAREILS"); }
/* v0.6.5 : seule écriture de API_APPAREILS. Toujours sous verrou (verrouApi_), après une lecture faite sous le même verrou. */
function ecrireAppareilsApi_(ap) { ecrireJsonPropApi_("API_APPAREILS", ap); }
/* v0.6.5 : Google refuse une propriété de plus de 9 ko : Kevin est prévenu avant (à 70 %), à l'entrée d'un nouveau téléphone.
   Une seule fois tant que l'alerte est ouverte. Une panne ici n'empêche jamais d'entrer. */
var APPAREILS_TAILLE_MAX = 9216, APPAREILS_ALERTE_PCT = 70;
function appareilsAlerteApi_(ap) {
  try {
    var pct = Math.round(encodeURIComponent(JSON.stringify(ap)).replace(/%[0-9A-F]{2}/g, "x").length / APPAREILS_TAILLE_MAX * 100);
    if (pct <= APPAREILS_ALERTE_PCT) return;
    var texte = "Trop de téléphones enregistrés : préviens Claude (mémoire remplie à " + pct + " %). Pleine, plus personne ne pourra entrer.";
    if (!alerteApi_({ niveau: "orange", pour: "kevin", texte: texte, module: "socle", id: "appareils_memoire" }).doublon) messageApi_("Appli", "kevin", "URGENT : " + texte, "", "socle", { heures: true });
  } catch (x) {}
}
function masquerMailApi_(m) { m = normMailApi_(m); var i = m.indexOf("@"); return i < 1 ? "?" : m.charAt(0) + "***" + m.slice(i); }
function personneParMailApi_(mail) {
  mail = normMailApi_(mail); if (!mail) return null;
  var t = personnesTableApi_();
  for (var k in t) if (t[k].mail && t[k].mail === mail) return t[k];
  return null;
}
function codeAleatoireApi_() {
  var h = hacherApi_(Utilities.getUuid() + Utilities.getUuid() + new Date().getTime()), n = parseInt(h.slice(0, 12), 16) % 1000000;
  return ("000000" + n).slice(-6);
}
function nomAppareilApi_(x) { return String(typeof x === "string" && x || "téléphone").replace(/[^\wÀ-ÿ\u00b7 .,()'\/+-]/g, "").slice(0, 60) || "téléphone"; }
function journalAuthApi_(prenom, appareil, detail) {
  if (REQ_API) REQ_API.authNote = true;
  journalAppelApi_({ prenom: prenom || "?", role: "", appareil: nomAppareilApi_(appareil) }, "auth.connexion", {}, detail, "connexion");
}
/* état d'une adresse : {code (haché), expire, essais, envois: [ms], bloque} ; nettoyé à chaque passage */
function authEtatsApi_() {
  var o = lireJsonPropApi_("AUTH_CODES"), now = Date.now(), k;
  for (k in o) {
    var e = o[k];
    e.envois = (e.envois || []).filter(function (t) { return now - t < AUTH_MINUTES * 60000; });
    if (e.expire && e.expire < now) { delete e.code; delete e.expire; }
    if (e.bloque && e.bloque < now) { delete e.bloque; e.essais = 0; }
    if (!e.code && !e.bloque && !e.envois.length && !e.essais) delete o[k];
  }
  return o;
}
function minutesRestantApi_(t) { return Math.max(1, Math.ceil((t - Date.now()) / 60000)); }
AUTH_ACTIONS["auth.demander"] = function (p) {
  var mail = normMailApi_(p.mail);
  if (!mailValideApi_(mail)) throw new Error("Écris ton adresse mail en entier (exemple : prenom@domaine.fr).");
  return verrouApi_(function () {
    var pers = personneParMailApi_(mail), cle = hacherApi_(mail), o = authEtatsApi_(), e = o[cle] || (o[cle] = { envois: [], essais: 0 });
    if (!pers || !pers.actif) {
      journalAuthApi_("?", p.appareil, "code demandé pour une adresse inconnue (" + masquerMailApi_(mail) + ")");
      throw new Error("Cette adresse n'est pas dans la liste de la ferme. Demande à Kevin de l'ajouter (Administration › Personnes).");
    }
    if (!accesSemaineTestApi_(pers.prenom, pers.role)) {
      journalAuthApi_(pers.prenom, p.appareil, "code refusé : semaine de test");
      throw new Error(messageSemaineTestApi_());
    }
    if (e.bloque) throw new Error("Trop de codes faux : attends " + minutesRestantApi_(e.bloque) + " min avant de redemander un code.");
    if (e.envois.length >= AUTH_ENVOIS_MAX) throw new Error("Code déjà envoyé " + AUTH_ENVOIS_MAX + " fois : regarde tes mails (et le dossier spam), ou attends 15 min.");
    var code = codeAleatoireApi_();
    e.code = hacherApi_(cle + ":" + code); e.expire = Date.now() + AUTH_MINUTES * 60000; e.envois.push(Date.now()); e.prenom = pers.prenom;
    MailApp.sendEmail({ to: mail, name: "Appli Arvorik", subject: "Ton code pour l'appli de la ferme : " + code,
      body: "Bonjour " + pers.prenom + ",\n\nTon code pour l'appli de la ferme : " + code + "\nIl marche " + AUTH_MINUTES + " minutes.\n\n" +
            "Tape-le dans l'appli, sur le téléphone où tu l'as demandé.\nTu n'as rien demandé ? Ne fais rien et préviens Kevin." });
    ecrireJsonPropApi_("AUTH_CODES", o);
    journalAuthApi_(pers.prenom, p.appareil, "code envoyé par mail (" + masquerMailApi_(mail) + ")");
    return { envoye: true, masque: masquerMailApi_(mail), minutes: AUTH_MINUTES, prenom: pers.prenom };
  });
};
AUTH_ACTIONS["auth.confirmer"] = function (p) {
  var mail = normMailApi_(p.mail), code = String(p.code || "").replace(/\D/g, "");
  if (!mailValideApi_(mail)) throw new Error("Adresse mail manquante : recommence.");
  return verrouApi_(function () {
    var cle = hacherApi_(mail), o = authEtatsApi_(), e = o[cle], pers = personneParMailApi_(mail), prenom = pers ? pers.prenom : "?";
    if (e && e.bloque) throw new Error("Trop de codes faux : attends " + minutesRestantApi_(e.bloque) + " min.");
    if (!e || !e.code) { ecrireJsonPropApi_("AUTH_CODES", o); throw new Error("Pas de code en cours (ou code de plus de " + AUTH_MINUTES + " min) : demande un nouveau code."); }
    if (code.length !== 6 || hacherApi_(cle + ":" + code) !== e.code) {
      e.essais = (e.essais || 0) + 1;
      var reste = AUTH_ESSAIS_MAX - e.essais;
      if (reste <= 0) { e.bloque = Date.now() + AUTH_MINUTES * 60000; delete e.code; delete e.expire; e.essais = 0; }
      ecrireJsonPropApi_("AUTH_CODES", o);
      journalAuthApi_(prenom, p.appareil, reste <= 0 ? "code faux : " + AUTH_ESSAIS_MAX + " essais, bloqué " + AUTH_MINUTES + " min" : "code faux (" + e.essais + "/" + AUTH_ESSAIS_MAX + ")");
      throw new Error(reste <= 0 ? AUTH_ESSAIS_MAX + " codes faux : c'est bloqué " + AUTH_MINUTES + " minutes. Ensuite, demande un nouveau code." : "Code faux. Il te reste " + reste + " essai" + (reste > 1 ? "s" : "") + ".");
    }
    if (!pers || !pers.actif) { delete o[cle]; ecrireJsonPropApi_("AUTH_CODES", o); throw new Error("Cette adresse n'est plus dans la liste de la ferme. Demande à Kevin."); }
    delete o[cle]; ecrireJsonPropApi_("AUTH_CODES", o);
    return creerAppareilApi_(pers, p.appareil, "connecté : nouvel appareil enregistré");
  });
};
/* jeton d'un nouveau téléphone (gardé haché) : commun au code par mail et au code de Kevin. À appeler sous verrou, code déjà effacé. */
function creerAppareilApi_(pers, appareil, detail) {
  var jeton = "ap_" + (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "").toLowerCase();
  var ap = appareilsApi_(), maintenant = new Date().toISOString();
  ap[hacherApi_(jeton)] = { prenom: pers.prenom, appareil: nomAppareilApi_(appareil), cree: maintenant, dernier: maintenant, actif: true };
  ecrireAppareilsApi_(ap);
  journalAuthApi_(pers.prenom, appareil, detail);
  appareilsAlerteApi_(ap);
  return { jeton: jeton, prenom: pers.prenom, role: pers.role };
}

/* ---------- v0.6.5 : entrée par un code donné par Kevin ----------
   AUTH_CODES.entree = {prenom, sel, code (haché avec le sel), expire, essais} : UN seul code en cours (les autres clés de AUTH_CODES
   sont des adresses hachées, jamais « entree »). Le code n'est écrit nulle part en clair : ni journal, ni onglet, ni message d'erreur. */
var ENTREE_CLE = "entree";
/* le même refus dans tous les cas (faux, vieux, déjà utilisé, personne coupée) : il ne dit ni un prénom, ni s'il y a un code en cours */
var ENTREE_REFUS = "Ce code ne marche pas : chiffres faux, code déjà utilisé, ou code de plus de " + AUTH_MINUTES + " minutes. Vérifie-le, ou demande un nouveau code à Kevin.";
function codeEntreeCreerApi_(u, p) {
  kevinSeulApi_(u);
  return verrouApi_(function () {
    var pers = personneApi_(String(p.prenom || "").trim());
    if (!pers) throw new Error("Personne inconnue.");
    if (pers.role === "kevin") throw new Error("Pas de code pour le compte de Kevin : il se connecte avec son adresse mail.");
    if (!pers.actif) throw new Error(pers.prenom + " est coupé dans la liste : touche « Activer » d'abord.");
    if (!accesSemaineTestApi_(pers.prenom, pers.role)) throw new Error("L'appli n'est pas encore ouverte pour " + pers.prenom + " : change d'abord le réglage acces.semaine_test (Administration › Réglages).");
    var code = codeAleatoireApi_(), sel = Utilities.getUuid(), o = authEtatsApi_();
    o[ENTREE_CLE] = { prenom: pers.prenom, sel: sel, code: hacherApi_(sel + ":" + code), expire: Date.now() + AUTH_MINUTES * 60000, essais: 0 };   // remplace l'ancien
    ecrireJsonPropApi_("AUTH_CODES", o);
    journalApi_(u, "code d'entrée", "créé pour " + pers.prenom + " (" + AUTH_MINUTES + " min)");
    return { code: code, prenom: pers.prenom, minutes: AUTH_MINUTES };
  });
}
AUTH_ACTIONS["auth.code"] = function (p) {
  var code = String(p.code || "").replace(/\D/g, "");
  if (code.length !== 6) throw new Error("Le code de Kevin a 6 chiffres.");   // pas un essai : aucun code n'a cette forme
  return verrouApi_(function () {
    var o = authEtatsApi_(), e = o[ENTREE_CLE];
    if (!e || !e.code) {
      delete o[ENTREE_CLE]; ecrireJsonPropApi_("AUTH_CODES", o);
      journalAuthApi_("?", p.appareil, "code de Kevin refusé : aucun code en cours");
      throw new Error(ENTREE_REFUS);
    }
    if (hacherApi_(e.sel + ":" + code) !== e.code) {
      e.essais = (e.essais || 0) + 1;
      var fini = e.essais >= AUTH_ESSAIS_MAX;
      if (fini) delete o[ENTREE_CLE];
      ecrireJsonPropApi_("AUTH_CODES", o);
      journalAuthApi_("?", p.appareil, "code de Kevin faux (" + e.essais + "/" + AUTH_ESSAIS_MAX + ")" + (fini ? " : code annulé" : ""));
      throw new Error(ENTREE_REFUS);
    }
    delete o[ENTREE_CLE]; ecrireJsonPropApi_("AUTH_CODES", o);   // effacé AVANT le jeton : il ne peut pas servir deux fois
    var pers = personneApi_(e.prenom);
    if (!pers || !pers.actif || pers.role === "kevin" || !accesSemaineTestApi_(pers.prenom, pers.role)) {
      journalAuthApi_(e.prenom, p.appareil, "code de Kevin refusé : la personne n'a plus accès");
      throw new Error(ENTREE_REFUS);
    }
    return creerAppareilApi_(pers, p.appareil, "connecté avec le code de Kevin : nouvel appareil enregistré");
  });
};
function utilisateurAppareilApi_(jeton) {
  if (!/^ap_[a-f0-9]{40,80}$/.test(jeton)) return null;
  var h = hacherApi_(jeton), ap = appareilsApi_(), a = ap[h];
  if (!a || a.actif === false) return null;
  var pers = personneApi_(a.prenom);
  if (!pers || !pers.actif) return null;
  var c = CacheService.getScriptCache();
  if (!c.get("vu_" + h.slice(0, 20))) {           // « dernière utilisation » : notée au plus une fois toutes les 6 h
    /* v0.6.5 : sous le verrou, sur une liste relue. Verrou pris par un autre : noté au prochain appel (on n'attend pas). */
    var l = LockService.getScriptLock(), pris = false;
    try { pris = l.tryLock(200); } catch (x) {}
    if (pris) {
      try {
        ap = appareilsApi_(); a = ap[h];
        if (!a || a.actif === false) return null;      // retiré entre-temps
        a.dernier = new Date().toISOString(); ecrireAppareilsApi_(ap); c.put("vu_" + h.slice(0, 20), "1", 21600);
      } catch (x) {} finally { l.releaseLock(); }
    }
  }
  return { prenom: pers.prenom, role: pers.role, actif: true, appareil: a.appareil || "téléphone", appareilId: h.slice(0, 10) };
}
function appareilsListeApi_() {
  var ap = appareilsApi_(), out = [];
  for (var h in ap) { var a = ap[h]; out.push({ id: h.slice(0, 10), prenom: a.prenom, appareil: a.appareil, cree: a.cree, dernier: a.dernier, actif: a.actif !== false, retire: a.retire || "" }); }
  return out.sort(function (x, y) { return String(y.dernier).localeCompare(String(x.dernier)); });
}

/* =====================================================================
   HISTORIQUE COMPLET v0.4 : onglet « Journal appli »
   Horodatage | Prénom | Action | Détail | Rôle | Appareil | Module | Type | Objet | Photo
   - UNE ligne par appel à l'API (lecture comprise : « qui a regardé quoi »), écrite à la fin de l'appel ; les détails
     donnés par les modules (journalApi_) pendant l'appel vont dans la colonne Détail de cette même ligne.
   - Seule exception : la relève automatique des messages (toutes les minutes, _auto), qui n'est pas un geste de la personne.
   - Rien n'est jamais effacé ni modifié : seulement des ajouts. Gros onglet → journalArchiver() range les mois finis
     dans un classeur « Arvorik – Historique AAAA-MM » (liste dans l'onglet « Historique archives »).
   ===================================================================== */
function ongletJournalApi_() {
  var sh = ongletApi_(API_JOURNAL, JOURNAL_ENTETES), c = CacheService.getScriptCache();
  if (c.get("journal_entete_ok")) return sh;               // v0.5.8 : vérifié au plus une fois par heure
  if (sh.getLastColumn() < JOURNAL_ENTETES.length || sh.getRange(1, JOURNAL_ENTETES.length).getValue() === "")
    sh.getRange(1, 1, 1, JOURNAL_ENTETES.length).setValues([JOURNAL_ENTETES]).setFontWeight("bold");
  c.put("journal_entete_ok", "1", 3600);
  return sh;
}
var OBJET_CHAMPS_API = ["numero", "animal", "vache", "veau", "mere", "ref", "machine", "lot", "code_lot", "tournee", "silo", "code", "fourrage", "signe",
  "carte", "fiche", "soin", "alerte", "categorie", "onglet", "ecran", "prenom", "id"];   // v0.6.0 : carte, fiche (T), soin, alerte (santé v6)
/* v0.6.7 : au journal, seulement une action bien écrite (et sans 6 chiffres qui se suivent : un code d'entrée) */
function actionJournalApi_(a) { a = String(a); return /^[a-z0-9_.]{1,60}$/.test(a) && !/\d{6}/.test(a) ? a : "action illisible"; }
function objetApi_(a, p) {
  if (/auth/i.test(a) || actionJournalApi_(a) !== a) return "";   // v0.6.5 : jamais un code de connexion dans le journal, même avec une action mal écrite
  for (var i = 0; i < OBJET_CHAMPS_API.length; i++) {
    var k = OBJET_CHAMPS_API[i], v = p[k];
    if (k === "code" && /^\D*(\d\D*){6}$/.test(texteCourtApi_(v, 60)) && !/[a-z]/i.test(texteCourtApi_(v, 60))) continue;   // v0.6.7 : un code d'entrée n'est jamais noté
    if (v !== undefined && v !== null && v !== "" && typeof v !== "object") return k + " " + texteCourtApi_(v, 60);
  }
  if (typeof p.cle === "string" && p.cle && /^(photos|socle)\./.test(a)) return "étape " + texteCourtApi_(p.cle, 60);
  return "";
}
function photoInfoApi_(p) {
  var n = 0, raisons = [];
  for (var k in p) {
    var v = p[k];
    if (v && typeof v === "object" && v.base64) n++;
    else if (Object.prototype.toString.call(v) === "[object Array]") v.forEach(function (x) { if (x && typeof x === "object" && x.base64) n++; });
    if (/^raison/.test(k) && v && typeof v === "string") raisons.push(v);
  }
  if (p.photoModule) return "oui (gardée par le module)";
  if (n) return "oui" + (n > 1 ? " (" + n + ")" : "");
  return raisons.length ? texteCourtApi_("non : " + raisons.join(" / "), 200) : "";
}
function moduleDeApi_(a) { if (propreApi_(LEGACY_API, a)) return "v0.2"; var m = /^([a-z0-9_]+)\./.exec(a); return m ? m[1] : ""; }
/* une ligne par appel (sauf relève automatique des messages) */
function journalAppelApi_(u, a, p, detailFin, type) {
  p = p || {}; a = actionJournalApi_(a);
  var lignes = journalVusLignesApi_(u);
  if (!(p._auto && a === "socle.messages") && !propreApi_(ACTIONS_SANS_JOURNAL_API, a)) {
    var det = (REQ_API && REQ_API.details.length ? REQ_API.details.join(" | ") : "");
    if (detailFin) det = det ? det + " | " + detailFin : detailFin;
    var t = type || ((p._ecriture || LEGACY_ECRITURES.indexOf(a) >= 0) ? "écriture" : "lecture");
    lignes.unshift([new Date(), u.prenom || "?", a, texteCourtApi_(det, 1000), u.role || "", texteCourtApi_(u.appareil || "", 60),
      ((a === "socle.vu" || a === "photos.enregistrer") && /^[a-z0-9_]+$/.test(String(p.module || ""))) ? String(p.module) : moduleDeApi_(a), t, objetApi_(a, p), photoInfoApi_(p)]);
    /* v0.5.8 : une simple lecture (sans détail ajouté par le module, sans refus) attend dans le cache et part avec le prochain paquet */
    if (t === "lecture" && !det) { if (journalTamponAjouterApi_(lignes)) lignes = []; }
  } else if (lignes.length) { if (journalTamponAjouterApi_(lignes)) lignes = []; }
  if (lignes.length) journalEcrireLignesApi_(lignes);
  if (REQ_API) REQ_API.details = [];
}
/* v0.5.8 : écrans ouverts reçus avec l'appel (_vus : [{ecran, module, onglet, quand}]) → lignes « socle.vu » du journal */
function journalVusLignesApi_(u) {
  var l = (REQ_API && REQ_API.vus) || [], out = [], maintenant = Date.now();
  if (REQ_API) REQ_API.vus = null;
  l.forEach(function (v) {
    if (!v || typeof v !== "object") return;
    var q = new Date(Number(v.quand) || maintenant); if (isNaN(q.getTime()) || q.getTime() > maintenant + 60000 || q.getTime() < maintenant - 7 * 86400000) q = new Date(maintenant);
    var mod = /^[a-z0-9_]+$/.test(String(v.module || "")) ? String(v.module) : "socle";
    var obj = v.onglet ? "onglet " + texteCourtApi_(v.onglet, 60) : (v.ecran ? "ecran " + texteCourtApi_(v.ecran, 60) : "");
    out.push([q, u.prenom || "?", "socle.vu", "", u.role || "", texteCourtApi_(u.appareil || "", 60), mod, "lecture", obj, ""]);
  });
  return out;
}
/* tampon du journal (cache du script, verrou « utilisateur » très court, distinct du verrou des écritures) */
var JOURNAL_TAMPON_CLE = "journal_tampon_v1", JOURNAL_TAMPON_MAX = 120;
function journalTamponAjouterApi_(lignes) {
  var l = null;
  try { l = LockService.getUserLock(); if (!l.tryLock(1500)) return false; } catch (x) { return false; }   // occupé : écrit tout de suite (rien n'est perdu)
  var plein = null;
  try {
    var c = CacheService.getScriptCache(), s = c.get(JOURNAL_TAMPON_CLE), t = [];
    if (s) { try { t = JSON.parse(s) || []; } catch (x) { t = []; } }
    lignes.forEach(function (r) { var r2 = r.slice(); r2[0] = r[0] instanceof Date ? r[0].getTime() : Number(r[0]) || Date.now(); t.push(r2); });
    var txt = JSON.stringify(t);
    if (t.length >= JOURNAL_TAMPON_MAX || txt.length > 90000) { plein = t; c.remove(JOURNAL_TAMPON_CLE); }
    else c.put(JOURNAL_TAMPON_CLE, txt, 21600);
  } catch (x) { return false; } finally { l.releaseLock(); }
  if (plein) journalEcrireLignesApi_(plein.map(function (r) { var r2 = r.slice(); r2[0] = new Date(r[0]); return r2; }));
  return true;
}
/* vide le tampon dans l'onglet (appelé par la veille toutes les 10 min, et quand le tampon est plein) */
function journalTamponViderApi_() {
  var l = null, t = [];
  try { l = LockService.getUserLock(); if (!l.tryLock(5000)) return 0; } catch (x) { return 0; }
  try {
    var c = CacheService.getScriptCache(), s = c.get(JOURNAL_TAMPON_CLE);
    if (s) { try { t = JSON.parse(s) || []; } catch (x) { t = []; } }
    c.remove(JOURNAL_TAMPON_CLE);
  } finally { l.releaseLock(); }
  if (!t.length) return 0;
  t.sort(function (x, y) { return x[0] - y[0]; });
  try { journalEcrireLignesApi_(t.map(function (r) { var r2 = r.slice(); r2[0] = new Date(r[0]); return r2; })); }
  catch (e) { try { CacheService.getScriptCache().put(JOURNAL_TAMPON_CLE, JSON.stringify(t), 21600); } catch (x) {} throw e; }
  return t.length;
}
/* À lancer depuis l'éditeur si besoin : écrit tout de suite les lignes en attente */
function journalVider() { return journalTamponViderApi_() + " ligne(s) écrite(s) dans « " + API_JOURNAL + " »"; }
function journalEcrireLignesApi_(lignes) {
  if (!lignes || !lignes.length) return;
  var sh = ongletJournalApi_();
  sh.getRange(sh.getLastRow() + 1, 1, lignes.length, JOURNAL_ENTETES.length).setValues(lignes.map(function (r) {
    var r2 = r.slice(0, JOURNAL_ENTETES.length); while (r2.length < JOURNAL_ENTETES.length) r2.push(""); return r2.map(celluleApi_); }));
}
/* Pour les fichiers des modules : un détail de plus sur la ligne de l'appel en cours (ou une ligne à part hors appel : déclencheurs) */
function journalApi_(u, action, detail) {
  var t = (action ? action + " : " : "") + String(detail || "");
  if (REQ_API) { REQ_API.details.push(texteCourtApi_(t, 500)); return; }
  ongletJournalApi_().appendRow([new Date(), (u && u.prenom) || "?", action, texteCourtApi_(detail, 500), (u && u.role) || "", "automatique", "", "écriture", "", ""].map(celluleApi_));
}
function journalLignesApi_(sh, maxLignes) {
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, maxLignes || 100000), nc = Math.max(5, Math.min(sh.getLastColumn(), JOURNAL_ENTETES.length));
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, nc).getValues();
}
function jourIsoApi_(d) { return d instanceof Date ? Utilities.formatDate(d, tzApi_(), "yyyy-MM-dd") : String(d || "").slice(0, 10); }
/* Administration › Historique (Kevin seul) : filtres personne, module, du, au, type (lecture | écriture | connexion), role ;
   max lignes (200), « avant » = nombre de lignes déjà montrées (bouton « Plus ancien »). Lit aussi les archives. */
function historiqueApi_(u, p) {
  kevinSeulApi_(u);
  var max = Math.min(Number(p.max) || 200, 500), saut = Math.max(Number(p.avant) || 0, 0), du = String(p.du || ""), au = String(p.au || "");
  var pr = String(p.prenom || "").toLowerCase(), mod = String(p.module || ""), ty = String(p.type || ""), role = String(p.role || "");
  var garde = function (r) {
    var j = jourIsoApi_(r[0]);
    if (du && j < du) return false;
    if (au && j > au) return false;
    if (pr && String(r[1]).toLowerCase() !== pr) return false;
    if (mod && String(r[6] || moduleDeApi_(String(r[2]))) !== mod) return false;
    if (ty && String(r[7] || "") !== ty) return false;
    if (role && String(r[4] || "") !== role) return false;
    return true;
  };
  var sources = [journalLignesApi_(SpreadsheetApp.getActive().getSheetByName(API_JOURNAL))];
  archivesApi_().forEach(function (x) {
    if ((du && x.mois < du.slice(0, 7)) || (au && x.mois > au.slice(0, 7))) return;
    try { sources.push(journalLignesApi_(SpreadsheetApp.openById(x.fichier).getSheets()[0])); } catch (e) { /* archive illisible : on continue */ }
  });
  var lignes = [], vus = 0, suite = false;
  for (var s = 0; s < sources.length && !suite; s++) {
    var v = sources[s];
    for (var i = v.length - 1; i >= 0; i--) {
      if (!garde(v[i])) continue;
      if (vus++ < saut) continue;
      if (lignes.length >= max) { suite = true; break; }
      var r = v[i];
      lignes.push({ quand: r[0] instanceof Date ? Utilities.formatDate(r[0], tzApi_(), "dd/MM/yyyy HH:mm:ss") : String(r[0]), prenom: String(r[1]), action: String(r[2]),
        detail: String(r[3] || ""), role: String(r[4] || ""), appareil: String(r[5] || ""), module: String(r[6] || moduleDeApi_(String(r[2]))), type: String(r[7] || ""),
        objet: String(r[8] || ""), photo: String(r[9] || "") });
    }
  }
  return { lignes: lignes, suite: suite, personnes: personnesApi_(true).map(function (x) { return x.prenom; }) };
}
function archivesApi_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(API_ARCHIVES);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues().filter(function (r) { return r[0] && r[1]; })
    .map(function (r) { return { mois: String(r[0]).slice(0, 7), fichier: idDriveApi_(r[1]) || String(r[1]), lignes: Number(r[2]) || 0 }; })
    .sort(function (a, b) { return a.mois < b.mois ? 1 : -1; });
}
/* À lancer par un déclencheur (journalInstallerDeclencheur) : si l'onglet dépasse le réglage journal.archive_lignes
   (20 000 lignes), les mois FINIS sont recopiés dans un classeur par mois, vérifiés, puis seulement retirés de l'onglet. */
function journalArchiver() {
  var l = LockService.getScriptLock(); if (!l.tryLock(30000)) return "occupé";
  try {
    var sh = ongletJournalApi_(), seuil = reglageApi_("journal.archive_lignes", 20000);
    if (sh.getLastRow() - 1 <= seuil) return "rien à archiver";
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, JOURNAL_ENTETES.length).getValues(), moisCourant = Utilities.formatDate(new Date(), tzApi_(), "yyyy-MM");
    var parMois = {}, n = 0;
    for (var i = 0; i < v.length; i++) {
      var m = v[i][0] instanceof Date ? Utilities.formatDate(v[i][0], tzApi_(), "yyyy-MM") : String(v[i][0]).slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(m) || m >= moisCourant) break;     // lignes dans l'ordre : on s'arrête au mois en cours
      (parMois[m] = parMois[m] || []).push(v[i]); n++;
    }
    if (!n) return "rien à archiver";
    var arch = ongletApi_(API_ARCHIVES, ["Mois", "Fichier", "Lignes", "Archivé le"]), dejaArch = {};
    archivesApi_().forEach(function (x) { dejaArch[x.mois] = x.fichier; });
    var dossier = null; try { dossier = DriveApp.getFileById(SpreadsheetApp.getActive().getId()).getParents().next(); } catch (e) {}
    Object.keys(parMois).forEach(function (mois) {
      var lignes = parMois[mois], f;
      if (dejaArch[mois]) f = SpreadsheetApp.openById(dejaArch[mois]);
      else {
        f = SpreadsheetApp.create("Arvorik – Historique " + mois);
        f.getSheets()[0].getRange(1, 1, 1, JOURNAL_ENTETES.length).setValues([JOURNAL_ENTETES]).setFontWeight("bold");
        if (dossier) { try { DriveApp.getFileById(f.getId()).moveTo(dossier); } catch (e) {} }
        arch.appendRow([mois, f.getId(), lignes.length, new Date()]);
      }
      var fs = f.getSheets()[0], avant = fs.getLastRow();
      fs.getRange(avant + 1, 1, lignes.length, JOURNAL_ENTETES.length).setValues(lignes.map(function (r) { return r.map(celluleApi_); }));
      SpreadsheetApp.flush();
      if (fs.getLastRow() !== avant + lignes.length) throw new Error("Archive " + mois + " incomplète : rien n'est retiré du journal.");
    });
    sh.deleteRows(2, n);                                           // seulement après la copie vérifiée de TOUTES les lignes
    return n + " ligne(s) archivée(s)";
  } finally { l.releaseLock(); }
}
function journalInstallerDeclencheur() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "journalArchiver") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("journalArchiver").timeBased().onMonthDay(2).atHour(3).create();
  try { ongletJournalApi_().protect().setDescription("Historique de l'appli : on ne modifie rien à la main").setWarningOnly(true); } catch (e) {}
  return "déclencheur posé : le 2 de chaque mois vers 3 h";
}

/* =====================================================================
   v0.5 : SEMAINE DE TEST, RESPONSABLES, HEURES DE TRAVAIL, ALERTES, FILE « À VALIDER »
   ===================================================================== */
function listePrenomsApi_(v) {
  return (Object.prototype.toString.call(v) === "[object Array]" ? v : String(v === null || v === undefined ? "" : v).split(/\s*[;,]\s*/))
    .map(function (x) { return String(x).trim(); }).filter(String);
}
/* Semaine de test : réglage acces.semaine_test = prénoms qui peuvent ouvrir l'appli (défaut « Kevin ; Xavier ») ;
   « non » ou « tous » = ouvert à tout le monde. Kevin passe toujours. Le téléphone d'une personne tenue à l'écart reste
   reconnu (rien n'est effacé) : elle voit « Semaine de test » ; ses saisies hors réseau restent dans son téléphone. */
var SEMAINE_TEST_DEFAUT = "Kevin ; Xavier";
function semaineTestListeApi_() {
  var v = String(reglageApi_("acces.semaine_test", SEMAINE_TEST_DEFAUT)).trim();
  if (!v || /^(non|tous|aucun|aucune|off|false|0)$/i.test(v)) return null;
  return listePrenomsApi_(v);
}
function accesSemaineTestApi_(prenom, role) {
  if (role === "kevin") return true;
  var l = semaineTestListeApi_();
  if (!l) return true;
  return l.some(function (x) { return clePersApi_(x) === clePersApi_(prenom); });
}
function messageSemaineTestApi_() {
  var l = semaineTestListeApi_() || [];
  return "Semaine de test : l'appli est ouverte à " + (l.join(" et ") || "Kevin") + " seulement. Kevin te dira quand elle s'ouvre pour toi.";
}
/* Responsables (chef d'équipe) : réglage equipe.responsables (défaut « Xavier »). Kevin a toujours les mêmes droits. */
function responsablesApi_() {
  return listePrenomsApi_(reglageApi_("equipe.responsables", "Xavier")).map(function (x) { var p = personneApi_(x); return p ? p.prenom : x; });
}
function estResponsableApi_(u) {
  if (!u) return false;
  if (u.role === "kevin" || u.role === "responsable") return true;
  return responsablesApi_().some(function (x) { return clePersApi_(x) === clePersApi_(u.prenom); });
}
function responsableSeulApi_(u) { if (!estResponsableApi_(u)) throw new Error("Réservé à Kevin et au responsable d'équipe."); }

/* Heures de travail par personne : réglage journee.heures_travail = JSON {"defaut": "05:30-20:00", "Xavier": "06:00-19:00"}.
   Chacun peut changer les siennes (Ma journée › Mes heures). Hors de ces heures : pas de message automatique visible. */
var HEURES_DEFAUT = "05:30-20:00";
function heuresTravailTableApi_() {
  var v = reglageApi_("journee.heures_travail", "");
  if (v && typeof v === "object") return v;
  try { var o = JSON.parse(String(v || "{}")); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; }
}
function lireHeuresApi_(t) {
  var m = /^(\d{1,2})\s*[:h]\s*(\d{2})\s*-\s*(\d{1,2})\s*[:h]\s*(\d{2})$/i.exec(String(t || "").trim());
  if (!m || +m[1] > 23 || +m[3] > 24 || +m[2] > 59 || +m[4] > 59) return null;
  var p2 = function (n) { return (n < 10 ? "0" : "") + n; };
  return { debut: +m[1] * 60 + +m[2], fin: +m[3] * 60 + +m[4], texte: p2(+m[1]) + ":" + m[2] + "-" + p2(+m[3]) + ":" + m[4] };
}
function heuresTravailApi_(prenom) {
  var o = heuresTravailTableApi_(), v = "";
  for (var k in o) if (k !== "defaut" && clePersApi_(k) === clePersApi_(prenom)) v = o[k];
  return lireHeuresApi_(v) || lireHeuresApi_(o.defaut) || lireHeuresApi_(HEURES_DEFAUT);
}
function minutesDuJourApi_(d) { return Number(Utilities.formatDate(d, tzApi_(), "H")) * 60 + Number(Utilities.formatDate(d, tzApi_(), "m")); }
function dansHeuresTravailApi_(prenom, d) {
  var h = heuresTravailApi_(prenom), m = minutesDuJourApi_(d || new Date());
  return h.debut <= h.fin ? (m >= h.debut && m < h.fin) : (m >= h.debut || m < h.fin);
}
/* début des prochaines heures de travail (aujourd'hui si on est avant, sinon demain) */
function prochainDebutTravailApi_(prenom, d) {
  d = d || new Date();
  var h = heuresTravailApi_(prenom), m = minutesDuJourApi_(d);
  var x = new Date(d.getTime() + (h.debut - m) * 60000 - d.getSeconds() * 1000 - d.getMilliseconds());
  if (m >= h.debut) x = new Date(x.getTime() + 86400000);
  return x;
}

/* Niveaux : rouge = urgent, orange = en retard, jaune = à faire, vert = fait, bleu = en cours */
var NIVEAUX_API = { rouge: "rouge", b: "rouge", urgent: "rouge", alerte: "rouge", orange: "orange", w: "orange", retard: "orange", attention: "orange", jaune: "jaune", a_faire: "jaune",
  bleu: "bleu", i: "bleu", info: "bleu", en_cours: "bleu", vert: "vert", o: "vert", ok: "vert", fait: "vert" };
function niveauApi_(n) { return NIVEAUX_API[String(n || "").toLowerCase()] || "jaune"; }
/* destinataires : un prénom, « responsables », « kevin », « tous », un rôle, ou une liste « a ; b » */
function destinatairesApi_(pour) {
  var out = [], ajouter = function (x) { if (x && !out.some(function (y) { return clePersApi_(y) === clePersApi_(x); })) out.push(x); };
  var actives = personnesApi_(false);
  listePrenomsApi_(pour || "responsables").forEach(function (q) {
    if (q === "responsables") responsablesApi_().forEach(ajouter);
    else if (q === "tous") actives.forEach(function (x) { if (x.role !== "nutritionniste") ajouter(x.prenom); });
    else if (ROLES_API.indexOf(q) >= 0) actives.forEach(function (x) { if (x.role === q || (q === "salarie" && x.role === "responsable")) ajouter(x.prenom); });
    else { var p = personneApi_(q); ajouter(p ? p.prenom : q); }
  });
  return out;
}

/* ALERTES stockées (onglet « Alertes ») : pour les fichiers des modules.
   alerteApi_({niveau, pour, texte, lien, module, id}) : rouge → message à chaque destinataire (dans ses heures de travail) ;
   orange / jaune → liste seulement (Ma journée, Équipe, résumé du matin). id = dédoublonnage (même id encore ouvert : rien). */
var API_ALERTES = "Alertes";
var ALERTES_ENTETES = ["Id", "Horodatage", "Niveau", "Pour", "Texte", "Lien", "Module", "Statut", "Vu par", "Vu le"];
function alertesLignesApi_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(API_ALERTES);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 1000), d0 = sh.getLastRow() - n + 1, v = sh.getRange(d0, 1, n, 10).getValues();
  return v.map(function (r, i) { return { id: String(r[0]), quand: r[1], niveau: niveauApi_(r[2]), pour: String(r[3]), texte: String(r[4]), lien: String(r[5] || ""), module: String(r[6] || ""), statut: String(r[7] || ""), ligne: d0 + i }; });
}
function alerteApi_(o) {
  o = o || {};
  var texte = texteCourtApi_(o.texte, o.long === true ? 990 : 500).trim();   // long : liste de vaches complète (un message tient 1 000 signes)
  if (!texte) throw new Error("Alerte sans texte.");
  var niveau = niveauApi_(o.niveau), pour = String(o.pour || "responsables"), id = String(o.id || Utilities.getUuid()).slice(0, 80);
  if (o.id && alertesLignesApi_().some(function (a) { return a.id === id && a.statut === "ouverte"; })) return { id: id, doublon: true };
  var lien = String(o.lien || ""); if (lien && !/^[a-z0-9_]+(\?[\w=&%.-]*)?$/.test(lien)) lien = "";
  ongletApi_(API_ALERTES, ALERTES_ENTETES).appendRow([id, new Date(), niveau, pour, texte, lien, texteCourtApi_(o.module, 40), "ouverte", "", ""].map(celluleApi_));
  var messages = 0;
  if (niveau === "rouge") destinatairesApi_(pour).forEach(function (q) { messageApi_("Appli", q, "URGENT : " + texte, lien, o.module || "", { heures: true }); messages++; });
  return { id: id, messages: messages };
}
/* alertes ouvertes pour une personne (Kevin : toutes) */
function alertesPourApi_(u) {
  var L = alertesLignesApi_().filter(function (a) { return a.statut === "ouverte"; });
  if (u.role === "kevin") return L;
  return L.filter(function (a) { return destinatairesApi_(a.pour).some(function (q) { return clePersApi_(q) === clePersApi_(u.prenom); }); });
}
function alerteFermerApi_(u, id) {
  var sh = SpreadsheetApp.getActive().getSheetByName(API_ALERTES); if (!sh) return false;
  var a = alertesLignesApi_().filter(function (x) { return x.id === String(id) && x.statut === "ouverte"; })[0];
  if (!a) return false;
  if (u && u.role !== "kevin" && !estResponsableApi_(u) && !destinatairesApi_(a.pour).some(function (q) { return clePersApi_(q) === clePersApi_(u.prenom); })) throw new Error("Cette alerte n'est pas pour toi.");
  sh.getRange(a.ligne, 8, 1, 3).setValues(casesApi_([["vue", (u && u.prenom) || "Appli", new Date()]]));
  return true;
}

/* FILE « À VALIDER » (onglet « À valider ») : saisies des salariés que Xavier (responsable) ou Kevin valide.
   Un module y met une saisie en ajoutant _a_valider: "résumé" à son écriture (et _a_valider_lien: "module?cle=valeur"),
   ou depuis son fichier .gs avec aValiderApi_(u, {module, resume, lien, ref}). À la décision, la base appelle
   mod_<module>_valide_(u, {id, ref, module, action, resume, prenom}, "valide" | "refuse", remarque) si le module l'a. */
var API_A_VALIDER = "À valider";
var A_VALIDER_ENTETES = ["Id", "Horodatage", "Prénom", "Module", "Action", "Objet", "Résumé", "Lien", "Statut", "Décidé par", "Décidé le", "Remarque", "Réf"];
function aValiderApi_(u, o) {
  o = o || {};
  var id = "v" + Utilities.getUuid().replace(/-/g, "").slice(0, 12), mod = String(o.module || "").replace(/[^a-z0-9_]/g, "").slice(0, 40);
  var lien = String(o.lien || mod); if (!/^[a-z0-9_]+(\?[\w=&%.-]*)?$/.test(lien)) lien = mod;
  var resume = typeof o.resume === "string" ? o.resume : (o.objet || "saisie");
  ongletApi_(API_A_VALIDER, A_VALIDER_ENTETES).appendRow([id, new Date(), u.prenom, mod, texteCourtApi_(o.action, 60), texteCourtApi_(o.objet, 100), texteCourtApi_(resume, 300), lien, "à valider", "", "", "", texteCourtApi_(o.ref, 60)].map(celluleApi_));
  return id;
}
function aValiderLignesApi_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(API_A_VALIDER);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 1500), d0 = sh.getLastRow() - n + 1, v = sh.getRange(d0, 1, n, 13).getValues();
  return v.map(function (r, i) { return { id: String(r[0]), quand: quandApi_(r[1]), prenom: String(r[2]), module: String(r[3]), action: String(r[4]), objet: String(r[5]), resume: String(r[6]), lien: String(r[7] || ""),
    statut: String(r[8] || ""), decidePar: String(r[9] || ""), decideLe: quandApi_(r[10]), remarque: String(r[11] || ""), ref: String(r[12] || ""), ligne: d0 + i }; });
}
function aValiderCompteApi_() { return aValiderLignesApi_().filter(function (x) { return x.statut === "à valider"; }).length; }
function aValiderListeApi_(tout) {
  var L = aValiderLignesApi_().reverse();
  var a = L.filter(function (x) { return x.statut === "à valider"; }), b = tout ? L.filter(function (x) { return x.statut !== "à valider"; }).slice(0, 40) : [];
  return a.concat(b).map(function (x) { var y = {}; for (var k in x) if (k !== "ligne") y[k] = x[k]; return y; });
}
function aValiderDeciderApi_(u, id, decision, remarque) {
  responsableSeulApi_(u);
  if (["valide", "refuse"].indexOf(decision) < 0) throw new Error("Décision : valide ou refuse.");
  var x = aValiderLignesApi_().filter(function (l) { return l.id === String(id); })[0];
  if (!x) throw new Error("Saisie introuvable.");
  if (x.statut !== "à valider") throw new Error("Déjà décidé par " + (x.decidePar || "quelqu'un") + ".");
  if (decision === "refuse" && !String(remarque || "").trim()) throw new Error("Dis pourquoi (quelques mots) : la personne le lira.");
  SpreadsheetApp.getActive().getSheetByName(API_A_VALIDER).getRange(x.ligne, 9, 1, 4).setValues(casesApi_([[decision === "valide" ? "validé" : "refusé", u.prenom, new Date(), texteCourtApi_(remarque, 300)]]));
  var f = GLOBAL_API["mod_" + x.module + "_valide_"];
  if (typeof f === "function") { try { f(u, { id: x.id, ref: x.ref, module: x.module, action: x.action, resume: x.resume, prenom: x.prenom }, decision, String(remarque || "")); } catch (e) { journalApi_(u, "validation", x.module + " : " + e.message); } }
  if (decision === "refuse") messageApi_(u.prenom, x.prenom, "Ta saisie « " + texteCourtApi_(x.resume, 120) + " » n'est pas validée : " + texteCourtApi_(remarque, 300), x.lien, "equipe", { heures: true });
  journalApi_(u, decision === "valide" ? "validé" : "refusé", x.prenom + " · " + x.module + " · " + texteCourtApi_(x.resume, 120));
  return { id: x.id, statut: decision === "valide" ? "validé" : "refusé" };
}

/* ---------- actions du socle ---------- */
SOCLE_ACTIONS["socle.demarrer"] = function (u, p) {
  var out = { utilisateur: { prenom: u.prenom, role: u.role, responsable: estResponsableApi_(u) }, droits: droitsApi_()[u.prenom] || {}, reglages: reglagesEnObjetApi_(),
           personnes: personnesApi_(false).map(function (x) { return { prenom: x.prenom, role: x.role }; }), messages: messagesPourApi_(u),
           acces: { appareil: u.appareil || "", ancienLien: u.appareil === "ancien lien personnel" } };
  if (typeof mel_chauffeurInfo_ === "function") {   // rôles du jour lus dans le planning de Kevin (facultatif, en cache 10 min)
    try { var ci = mel_chauffeurInfo_(); out.rolesDuJour = { chauffeur: ci.prenom || "", roles: ci.roles || {}, source: ci.rolesSource || ci.source || "" }; } catch (x) {}
  }
  return out;
};
SOCLE_ACTIONS["socle.messages"] = function (u, p) { return messagesPourApi_(u); };
SOCLE_ACTIONS["socle.personnes_simple"] = function (u, p) { return { personnes: personnesApi_(false).map(function (x) { return { prenom: x.prenom, role: x.role }; }) }; };
SOCLE_ACTIONS["messages.envoyer"] = function (u, p) { return envoyerMessageApi_(u, p); };
SOCLE_ACTIONS["messages.lu"] = function (u, p) { return verrouApi_(function () { return marquerLuApi_(u, p); }); };
SOCLE_ACTIONS["messages.chauffeur"] = function (u, p) {
  if (["kevin", "salarie", "responsable", "chauffeur"].indexOf(u.role) < 0) throw new Error("Pas autorisé.");
  var pr = String(p.prenom || "").trim();
  if (pr && !personnesApi_(false).some(function (x) { return x.prenom === pr; })) throw new Error("Personne inconnue : " + pr);
  ecrireReglageApi_(u, "messages.chauffeur_du_jour", pr, "Chauffeur du jour (prénom) : reçoit les messages « au chauffeur »", "messages");
  journalApi_(u, "chauffeur du jour", pr || "tous");
  return {};
};
SOCLE_ACTIONS["socle.personnes"] = function (u, p) {
  kevinSeulApi_(u);
  verrouApi_(function () { personnesInstallerApi_(); });
  var t = personnesTableApi_(), ap = appareilsListeApi_(), out = [];
  for (var k in t) out.push({ prenom: t[k].prenom, role: t[k].role, actif: t[k].actif, mail: t[k].mail || "",
    appareils: ap.filter(function (a) { return clePersApi_(a.prenom) === k; }) });
  out.sort(function (a, b) { return a.prenom < b.prenom ? -1 : 1; });
  return { personnes: out, ancienLien: ancienLienActifApi_() };
};
SOCLE_ACTIONS["socle.personne_ecrire"] = function (u, p) {
  kevinSeulApi_(u);
  return verrouApi_(function () {
    var prenom = String(p.prenom || "").trim(), m = clesApi_(), cle = null;
    if (!/^[A-Za-zÀ-ÿ '-]{2,40}$/.test(prenom)) throw new Error("Prénom invalide.");
    for (var c in m) if (clePersApi_(m[c].prenom) === clePersApi_(prenom)) cle = c;
    var pers = personneApi_(prenom);
    if (p.mail !== undefined) {
      var mail = normMailApi_(p.mail);
      if (mail && !mailValideApi_(mail)) throw new Error("Adresse mail pas valable.");
      if (mail) { var autre = personneParMailApi_(mail); if (autre && clePersApi_(autre.prenom) !== clePersApi_(prenom)) throw new Error("Cette adresse est déjà celle de " + autre.prenom + "."); }
    }
    if (p.nouveau) {
      if (cle || pers) throw new Error(prenom + " existe déjà.");
      var role = ROLES_API.indexOf(p.role) >= 0 ? p.role : "salarie";
      cle = Utilities.getUuid().replace(/-/g, "").slice(0, 20);
      m[cle] = { prenom: prenom, role: role, actif: true }; ecrireClesApi_(m);
      ecrirePersonneFeuilleApi_(prenom, { role: role, actif: true, mail: p.mail !== undefined ? normMailApi_(p.mail) : "" });
      journalApi_(u, "personne ajoutée", prenom + " (" + role + ")" + (p.mail ? " avec adresse mail" : ""));
      return { lien: ancienLienActifApi_() ? lienAppliApi_(p.appli, cle) : "" };
    }
    if (!cle && !pers) throw new Error("Personne inconnue : " + prenom);
    var estKevin = pers ? pers.role === "kevin" : (m[cle].role === "kevin" || m[cle].role === "admin");
    if (p.role) { if (ROLES_API.indexOf(p.role) < 0) throw new Error("Rôle inconnu."); if (estKevin && p.role !== "kevin") throw new Error("Kevin reste administrateur."); if (cle) m[cle].role = p.role; }
    if (typeof p.actif === "boolean") { if (estKevin && !p.actif) throw new Error("Impossible de couper le compte de Kevin."); if (cle) m[cle].actif = p.actif; }
    if (cle) ecrireClesApi_(m);
    var champs = {};
    if (p.role) champs.role = p.role;
    if (typeof p.actif === "boolean") champs.actif = p.actif;
    if (p.mail !== undefined) champs.mail = normMailApi_(p.mail);
    ecrirePersonneFeuilleApi_(pers ? pers.prenom : prenom, champs);
    journalApi_(u, "personne modifiée", prenom + (p.role ? " rôle " + p.role : "") + (typeof p.actif === "boolean" ? (p.actif ? " activé" : " coupé") : "") + (p.mail !== undefined ? " adresse mail " + (p.mail ? "changée" : "effacée") : ""));
    return {};
  });
};
/* v0.6.5 : Kevin seul → {code, prenom, minutes} ; le code n'est rendu qu'ici, une fois */
SOCLE_ACTIONS["socle.code_entree"] = function (u, p) { return codeEntreeCreerApi_(u, p); };
/* v0.6.5 : messages « URGENT… » des 14 derniers jours, du plus récent au plus vieux : [{id, quand, texte, a, luPar, pasLu, sansAppli}]
   (rendu dans « donnees », comme toute liste). Chaque destinataire est dans UNE liste : luPar, sinon sansAppli (aucun téléphone actif
   dans API_APPAREILS ; une entrée par l'ancien lien n'y est pas notée), sinon pasLu. Kevin ou responsable. */
var URGENTS_JOURS = 14;
SOCLE_ACTIONS["socle.urgents"] = function (u, p) {
  responsableSeulApi_(u);
  var depuis = Date.now() - URGENTS_JOURS * 86400000, avec = {}, ap = appareilsApi_(), pers = personnesApi_(false);
  for (var h in ap) if (ap[h].actif !== false) avec[clePersApi_(ap[h].prenom)] = 1;
  return messagesLignesApi_().filter(function (r) {
    var q = r[1] instanceof Date ? r[1].getTime() : new Date(r[1]).getTime();
    return /^URGENT\b/.test(String(r[4] || "").trim()) && q >= depuis;
  }).reverse().map(function (r) {
    var a = String(r[3]), de = String(r[2]), lus = String(r[6] || "").split(",").map(function (x) { return x.trim(); }).filter(String), pasLu = [], sans = [];
    pers.forEach(function (x) {
      if (x.prenom === de || lus.indexOf(x.prenom) >= 0 || !messagePourApi_(a, x)) return;
      (avec[clePersApi_(x.prenom)] ? pasLu : sans).push(x.prenom);
    });
    return { id: String(r[0]), quand: quandApi_(r[1]), texte: String(r[4]), a: a, luPar: lus, pasLu: pasLu, sansAppli: sans };
  });
};
SOCLE_ACTIONS["socle.lien"] = function (u, p) {
  kevinSeulApi_(u);
  if (!ancienLienActifApi_()) throw new Error("Les anciens liens personnels sont coupés (réglage acces.ancien_lien = non) : la personne se connecte avec son adresse mail.");
  var m = clesApi_(), prenom = String(p.prenom || "");
  for (var c in m) if (clePersApi_(m[c].prenom) === clePersApi_(prenom)) { journalApi_(u, "lien affiché", prenom); return { lien: lienAppliApi_(p.appli, c) }; }
  throw new Error("Personne inconnue : " + prenom);
};
SOCLE_ACTIONS["socle.appareils"] = function (u, p) { kevinSeulApi_(u); return { appareils: appareilsListeApi_() }; };
SOCLE_ACTIONS["socle.appareil_retirer"] = function (u, p) {
  kevinSeulApi_(u);
  return verrouApi_(function () {
    var ap = appareilsApi_(), id = String(p.id || ""), trouve = null;
    if (!/^[a-f0-9]{10}$/.test(id)) throw new Error("Appareil inconnu.");
    for (var h in ap) if (h.slice(0, 10) === id) trouve = h;
    if (!trouve) throw new Error("Appareil inconnu.");
    ap[trouve].actif = false; ap[trouve].retire = new Date().toISOString() + " par " + u.prenom;
    ecrireAppareilsApi_(ap);
    journalApi_(u, "appareil retiré", ap[trouve].prenom + " · " + ap[trouve].appareil);
    return {};
  });
};
/* v0.5 : alerte ROUGE d'un module du téléphone (alertes(ctx)) qui n'a pas envoyé son message lui-même :
   enregistrée une seule fois par id (quel que soit le téléphone), message aux responsables et à Kevin dans leurs heures. */
SOCLE_ACTIONS["socle.alerte"] = function (u, p) {
  var mod = String(p.module || "").replace(/[^a-z0-9_]/g, "");
  if (!mod || !droitModuleApi_(u, mod)) throw new Error("Pas autorisé.");
  return alerteApi_({ niveau: "rouge", pour: "responsables ; kevin", texte: texteCourtApi_(p.texte, 300), lien: p.lien, module: mod, id: "tel:" + texteCourtApi_(p.id, 70) });
};
/* ouverture d'un écran sans autre appel : « qui a regardé quoi » (la ligne du journal est écrite par api_) */
SOCLE_ACTIONS["socle.vu"] = function (u, p) { return {}; };
SOCLE_ACTIONS["socle.historique"] = function (u, p) { return historiqueApi_(u, p); };
SOCLE_ACTIONS["socle.droits"] = function (u, p) { kevinSeulApi_(u); return { table: droitsApi_(), personnes: personnesApi_(false) }; };
SOCLE_ACTIONS["socle.droit_ecrire"] = function (u, p) {
  kevinSeulApi_(u);
  var mod = String(p.module || ""), prenom = String(p.prenom || "");
  if (!/^[a-z0-9_]+$/.test(mod)) throw new Error("Module invalide.");
  if (!personnesApi_(true).some(function (x) { return x.prenom === prenom; })) throw new Error("Personne inconnue : " + prenom);
  verrouApi_(function () { ecrireDroitApi_(prenom, mod, p.voit === true ? true : p.voit === false ? false : null); });
  journalApi_(u, "droit", prenom + " / " + mod + " : " + (p.voit === true ? "oui" : p.voit === false ? "non" : "défaut"));
  return {};
};
SOCLE_ACTIONS["socle.reglages"] = function (u, p) { kevinSeulApi_(u); return { liste: reglagesApi_() }; };
SOCLE_ACTIONS["socle.reglage_ecrire"] = function (u, p) {
  kevinSeulApi_(u);
  var v = String(p.valeur === undefined ? "" : p.valeur);
  if (/€|\beur\b|prix|montant|co[uû]t/i.test(v)) throw new Error("Pas de prix dans les réglages de la ferme : c'est dans la Partie Kevin.");
  /* v0.5 : un réglage JSON (veaux.plan_lacte, veaux.consignes_excel, journee.postes…) n'est plus coupé à 1 000 caractères ;
     il doit rester du JSON valable (sinon rien n'est changé) */
  var json = /^\s*[\[{]/.test(v);
  if (json) { try { JSON.parse(v); } catch (e) { throw new Error("JSON pas valable : rien n'est changé."); } }
  verrouApi_(function () { ecrireReglageApi_(u, String(p.cle || ""), v, p.description, p.module, json ? 45000 : 1000); });
  journalApi_(u, "réglage", p.cle + " = " + v);
  return {};
};
SOCLE_ACTIONS["socle.photos"] = function (u, p) { return photosListeApi_(u, p); };
SOCLE_ACTIONS["socle.journal"] = function (u, p) { return journalListeApi_(u, p); };
SOCLE_ACTIONS["photos.enregistrer"] = function (u, p) { return photosEnregistrerApi_(u, p); };
SOCLE_ACTIONS["images.liste"] = function (u, p) { return imagesListeApi_(u, p); };

/* ---------- Partie Kevin (K4) : la clé de Kevin, donnée par la base au téléphone de Kevin seulement ----------
   Propriété PK_JETON_KEVIN (rangée par Claude Arvorik). Jamais dans le journal (seule l'action y est notée), jamais en file ni en cache. */
function mod_kevin_jeton_(u, p) {
  kevinSeulApi_(u);
  var j = String(PropertiesService.getScriptProperties().getProperty("PK_JETON_KEVIN") || "").trim();
  return { jeton: /^[A-Za-z0-9_-]{20,100}$/.test(j) ? j : "" };
}
