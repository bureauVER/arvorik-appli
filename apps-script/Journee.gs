/* =====================================================================
   Journee.gs – module « Ma journée » (v0.5, 06/12/2026) : l'accueil de la personne connectée.
   À coller dans le script de la BASE avec Api.gs (et Melangeuse.gs pour lire le planning, Consignes.gs, Equipe.gs).
   - Tâches du jour de la personne :
       postes du planning de Kevin (fichier Drive roles_planning.json, lu par Melangeuse.gs › mel_planningRoles_) ;
       tâches de chaque poste (réglage journee.postes, JSON) ; tâches récurrentes (réglage journee.recurrentes, JSON) ;
       tâches reportées d'hier (orange) ; consignes reçues (Consignes.gs).
     Un poste que personne ne tient aujourd'hui (ou planning illisible) : ses tâches deviennent des tâches « équipe »
     (visibles par tous, faites par n'importe qui), pour qu'aucune ne se perde.
   - Alertes : alertes stockées (alerteApi_, Api.gs) + alertes calculées par les modules (mod_<module>_alertes_(u)).
     v0.6.0 : + « Santé du troupeau » (troupeau, Sante6Troupeau.gs) : alertes orange et rouges des fiches T et rappels des
     routines (pédiluve, tarissement, naissance…), seulement pour ceux qui ont la santé v6 (mod_troupeau_ouvert_).
   - Soir (journeeSoir, déclencheur vers 20 h 30) : chaque tâche pas faite est reportée au lendemain (en orange
     « reportée d'hier ») ET signalée aux responsables (Xavier) par un message (dans ses heures de travail).
   - Matin (journeeResumeMatin, déclencheur vers 7 h 30) : résumé pour Xavier et Kevin (réglage journee.resume_pour) :
     un message dans l'appli (rouge = dans le message ; orange = liste seulement) + un BROUILLON de mail (GmailApp.createDraft).
     Aucun mail n'est jamais envoyé.
   - journeeInstallerDeclencheurs() : à lancer UNE fois par Kevin depuis l'éditeur (pose les 2 déclencheurs).
   Onglet « Ma journée » : Horodatage | Jour | Prénom (ou poste:…, équipe) | Tâche | Titre | Événement (fait, annule, reportee) | Par | Détail
   Aucun prix, aucune donnée vache ici.
   ===================================================================== */
var JR_ONGLET = "Ma journée";
var JR_ENTETES = ["Horodatage", "Jour", "Prénom", "Tâche", "Titre", "Événement", "Par", "Détail"];
var JR_TOUS_JOURS = [0, 1, 2, 3, 4, 5, 6];
/* tâches de chaque poste du planning (modifiable par Kevin : réglage journee.postes, même forme) ;
   « avant » (HH:MM, facultatif) : après cette heure, une tâche pas faite passe en orange (en retard) ;
   « auto » : la tâche est cochée toute seule quand l'écran du module dit que c'est fait (sa tuile est « ok »). */
var JR_POSTES_DEFAUT = {
  refus: { titre: "Refus", taches: [{ id: "auge6h", titre: "Auge 6 h", sous: "4 photos, ce qu'il reste, et si ça chauffe", module: "auge", auto: true, premier: ["05:30", "08:00"], duJour: true }, { id: "refus", titre: "Refus de tous les lots", sous: "avant de charger la mélangeuse", module: "refus", auto: true }] },
  melangeuse: { titre: "Mélangeuse", taches: [{ id: "melangeuse", titre: "Chargements de la mélangeuse", sous: "plan du jour, pesées", module: "melangeuse", auto: true }] },
  vaches: { titre: "Vaches", taches: [{ id: "vaches_revoir", titre: "Vaches à revoir", sous: "liste du matin et soins à suivre", module: "sante" }] },
  veaux: { titre: "Veaux", taches: [{ id: "veaux_matin", titre: "Buvées des veaux, matin", module: "veaux" }, { id: "veaux_soir", titre: "Buvées des veaux, soir", module: "veaux" }] }
};
/* tâches récurrentes (reprises des tâches v0.2) : jours 0 = dimanche … 6 = samedi ; « poste » ou « qui » facultatifs */
var JR_RECURRENTES_DEFAUT = [
  { id: "bottes", titre: "Bottes coupées", sous: "foin, paille : nombre et ration en remarque", jours: JR_TOUS_JOURS },
  { id: "aliments_sol", titre: "Aliments stockés au sol", sous: "nettoyer, repousser, remettre en tas", jours: [1, 4, 6] },
  { id: "inventaire", titre: "Inventaire du stock", sous: "le mercredi", jours: [3], module: "stocks", params: { onglet: "inventaire" } },
  { id: "releve_silos", titre: "Relevé du front des silos", sous: "trait sur le mur, mètres avancés", jours: [3], module: "stocks", params: { onglet: "releve" } }
];
/* modules dont la base demande les alertes (mod_<module>_alertes_(u) → [{niveau, texte, lien, id}]) ; les autres
   fonctions mod_*_alertes_ trouvées dans le script sont prises aussi. Jamais la Partie Kevin (prix). */
var JR_MODULES_ALERTES = ["sante", "troupeau", "pharmacie", "stocks", "veaux", "refus", "melangeuse", "gnr", "repro", "consignes", "equipe"];
var JR_ROLES_JOURNEE = ["salarie", "responsable", "chauffeur", "kevin"];

function mod_journee_roles_() { return JR_ROLES_JOURNEE; }

/* ---------- outils ---------- */
function jr_iso_(d) { return Utilities.formatDate(d, tzApi_(), "yyyy-MM-dd"); }
function jr_dateDe_(iso) { var p = String(iso).split("-"); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0); }
function jr_decaler_(iso, n) { var d = jr_dateDe_(iso); d.setDate(d.getDate() + n); return jr_iso_(d); }
function jr_jourSemaine_(iso) { return jr_dateDe_(iso).getDay(); }
function jr_frCourt_(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] : String(iso || ""); }
function jr_isoValide_(x) { return /^\d{4}-\d{2}-\d{2}$/.test(String(x || "")) ? String(x) : ""; }
function jr_hm_(d) { return d instanceof Date ? Utilities.formatDate(d, tzApi_(), "HH:mm") : ""; }
function jr_meme_(a, b) { return clePersApi_(a) === clePersApi_(b); }
function jr_json_(cle, defaut) {
  var v = reglageApi_(cle, "");
  if (v === "" || v === null || v === undefined) return defaut;
  if (typeof v === "object") return v;
  try { var o = JSON.parse(String(v)); return o && typeof o === "object" ? o : defaut; } catch (e) { return defaut; }
}
function jr_onglet_() { return ongletApi_(JR_ONGLET, JR_ENTETES); }

/* ---------- planning : rôles (postes) d'un jour ---------- */
function jr_roles_(iso) {
  var out = { roles: {}, source: "", erreur: "" };
  try {
    if (typeof mel_planningRoles_ === "function") {
      var r = mel_planningRoles_(iso) || {};
      out.roles = r.roles || {}; out.source = r.source || ""; out.erreur = r.erreur || "";
    } else out.erreur = "planning pas relié (fichier Melangeuse.gs absent)";
    if (iso === jr_iso_(new Date()) && typeof mel_chauffeurInfo_ === "function") {   // échange de dernière minute choisi dans l'appli
      var ci = mel_chauffeurInfo_();
      if (ci && ci.prenom && ci.source === "manuel") out.roles.melangeuse = [ci.prenom];
    }
  } catch (e) { out.erreur = String((e && e.message) || e).slice(0, 200); }
  var propre = {};
  for (var k in out.roles) {
    var l = out.roles[k]; if (Object.prototype.toString.call(l) !== "[object Array]") l = [l];
    l = l.filter(function (x) { return x; }).map(function (x) { var p = personneApi_(String(x)); return p ? p.prenom : String(x); });
    if (l.length && /^[a-z0-9_]+$/i.test(k)) propre[k.toLowerCase()] = l;
  }
  out.roles = propre;
  return out;
}

/* ---------- événements (onglet « Ma journée ») ---------- */
function jr_evenements_(isos) {
  var sh = SpreadsheetApp.getActive().getSheetByName(JR_ONGLET), out = [];
  if (!sh || sh.getLastRow() < 2) return out;
  var n = Math.min(sh.getLastRow() - 1, 4000), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, 8).getValues();
  v.forEach(function (r) {
    var j = jourIsoApi_(r[1]); if (!isos[j]) return;
    out.push({ quand: r[0], jour: j, owner: String(r[2]), tache: String(r[3]), titre: String(r[4]), evt: String(r[5]), par: String(r[6]), detail: String(r[7] || "") });
  });
  return out;
}

/* ---------- contexte d'un jour (lu une fois, partagé par toutes les personnes : écran Équipe, résumé, soir) ---------- */
function jr_contexte_(iso) {
  var c = { iso: iso, maintenant: new Date() };
  c.planning = jr_roles_(iso);
  c.postesDef = jr_json_("journee.postes", JR_POSTES_DEFAUT);
  c.recurrentes = jr_json_("journee.recurrentes", JR_RECURRENTES_DEFAUT);
  if (Object.prototype.toString.call(c.recurrentes) !== "[object Array]") c.recurrentes = JR_RECURRENTES_DEFAUT;
  var isos = {}; isos[iso] = true;
  c.evts = jr_evenements_(isos);
  c.consignes = typeof cs_lignes_ === "function" ? cs_lignes_() : [];
  return c;
}
function jr_titulaires_(c, poste) { return c.planning.roles[poste] || []; }
function jr_postesDe_(c, prenom) { return Object.keys(c.planning.roles).filter(function (p) { return jr_titulaires_(c, p).some(function (x) { return jr_meme_(x, prenom); }); }); }
function jr_titrePoste_(c, p) { var d = (c.postesDef || {})[p]; return (d && d.titre) || (p.charAt(0).toUpperCase() + p.slice(1)); }
function jr_tache_(t, owner, origine, poste, posteTitre) {
  return { id: String(t.id).slice(0, 60), owner: owner, titre: texteCourtApi_(t.titre || t.id, 200), sous: texteCourtApi_(t.sous || "", 200), module: String(t.module || "").replace(/[^a-z0-9_]/g, ""),
    params: t.params && typeof t.params === "object" ? t.params : {}, avant: /^\d{1,2}:\d{2}$/.test(String(t.avant || "")) ? String(t.avant) : "",
    origine: origine, poste: poste || "", posteTitre: posteTitre || "", reporteeDe: "", fait: null, auto: t.auto === true, premier: t.premier || null, duJour: t.duJour === true };
}

/* Toutes les tâches du jour (hors consignes), chacune une seule fois, avec son « propriétaire » :
   « poste:<poste> » (les titulaires du poste), un prénom (tâche « qui »), ou « équipe » (tout le monde). */
function jr_tachesDuJour_(c) {
  if (c.toutes) return c.toutes;
  var L = [], vu = {}, js = jr_jourSemaine_(c.iso);
  var ajouter = function (t) {
    var x = vu[t.id];
    if (x) { if (t.reporteeDe && (!x.reporteeDe || t.reporteeDe < x.reporteeDe)) x.reporteeDe = t.reporteeDe; return; }
    vu[t.id] = t; L.push(t);
  };
  var defs = c.postesDef || {};
  Object.keys(defs).forEach(function (p) {
    var d = defs[p] || {}, owner = jr_titulaires_(c, p).length ? "poste:" + p : "équipe";
    (d.taches || []).forEach(function (t) {
      if (!t || !t.id || (Object.prototype.toString.call(t.jours) === "[object Array]" && t.jours.indexOf(js) < 0)) return;
      if (t.module === "auge" && reglageApi_("refus.auge6h", true) === false) return;   // v0.6.8 : écran fermé par Kevin
      ajouter(jr_tache_(t, owner, "poste", p, jr_titrePoste_(c, p)));
    });
  });
  (c.recurrentes || []).forEach(function (t) {
    if (!t || !t.id || (Object.prototype.toString.call(t.jours) === "[object Array]" && t.jours.indexOf(js) < 0)) return;
    var owner = t.qui ? (personneApi_(t.qui) ? personneApi_(t.qui).prenom : String(t.qui)) : (t.poste && jr_titulaires_(c, t.poste).length ? "poste:" + t.poste : "équipe");
    ajouter(jr_tache_(t, owner, "recurrente", t.poste || "", t.poste ? jr_titrePoste_(c, t.poste) : ""));
  });
  c.evts.forEach(function (e) {
    if (e.evt !== "reportee" || e.jour !== c.iso) return;
    var d = {}; try { d = JSON.parse(e.detail || "{}") || {}; } catch (x) { d = {}; }
    var owner = e.owner;
    if (/^poste:/.test(owner) && !jr_titulaires_(c, owner.slice(6)).length) owner = "équipe";
    var t = jr_tache_({ id: e.tache, titre: e.titre || d.titre, sous: d.sous, module: d.module, params: d.params, avant: d.avant, auto: d.auto }, owner, d.origine || "reportee", d.poste || "", d.posteTitre || "");
    t.reporteeDe = jr_isoValide_(d.de) || jr_decaler_(c.iso, -1);
    ajouter(t);
  });
  var etat = {};
  c.evts.forEach(function (e) {
    if (e.jour !== c.iso) return;
    if (e.evt === "fait") etat[e.tache] = { par: e.par, a: jr_hm_(e.quand), auto: /^auto/.test(e.detail) };
    else if (e.evt === "annule") delete etat[e.tache];
  });
  L.forEach(function (t) { t.fait = etat[t.id] || null; });
  c.toutes = L;
  return L;
}
function jr_consignesPour_(c, prenom) {
  if (typeof cs_pourPersonne_ !== "function") return [];
  return cs_pourPersonne_(c.consignes, prenom, c.iso).map(function (x) {
    var grp = x.pour === "tous" || x.pour === "salarie";
    return { id: "c:" + x.id, owner: grp ? x.pour : prenom, titre: x.texte, sous: "consigne de " + x.de + (x.pour === "tous" ? " pour tout le monde" : x.pour === "salarie" ? " pour les salariés" : "") + (x.jour < c.iso ? " (du " + jr_frCourt_(x.jour) + ")" : ""),
      module: "consignes", params: { id: x.id }, avant: "", origine: "consigne", poste: "", posteTitre: "", reporteeDe: x.jour < c.iso ? x.jour : "",
      fait: x.fait ? { par: x.faitPar, a: x.faitHeure } : null, de: x.de, photo: !!x.photo, urgent: !!x.urgent, consigne: x.id };
  });
}
function jr_etat_(c, t) {
  if (t.fait) return "fait";
  if (t.urgent) return "urgent";
  if (t.reporteeDe) return "retard";
  if (t.avant && c.iso === jr_iso_(c.maintenant) && jr_hm_(c.maintenant) > (t.avant.length === 4 ? "0" + t.avant : t.avant)) return "retard";
  return "a_faire";
}
var JR_ORDRE_ETAT = { urgent: 0, retard: 1, a_faire: 2, fait: 3 };
var JR_ORDRE_ORIGINE = { consigne: 0, poste: 1, reportee: 1, recurrente: 2 };
function jr_trier_(L) {
  var h = jr_hm_(new Date()), p = function (t) { return !t.fait && t.premier && h >= t.premier[0] && h < t.premier[1] ? 0 : 1; };   // v0.6.8 : « Auge 6 h » en tête de 5 h 30 à 8 h
  return L.sort(function (a, b) {
    return (p(a) - p(b)) || (JR_ORDRE_ETAT[a.etat] - JR_ORDRE_ETAT[b.etat]) || ((a.owner === "équipe") - (b.owner === "équipe")) || ((JR_ORDRE_ORIGINE[a.origine] || 0) - (JR_ORDRE_ORIGINE[b.origine] || 0));
  });
}
/* tâches d'une personne : celles de ses postes, les siennes (« qui »), celles de l'équipe, ses consignes */
function jr_tachesPour_(c, prenom) {
  var postes = jr_postesDe_(c, prenom);
  var L = jr_tachesDuJour_(c).filter(function (t) {
    if (t.owner === "équipe") return true;
    if (/^poste:/.test(t.owner)) return postes.indexOf(t.owner.slice(6)) >= 0;
    return jr_meme_(t.owner, prenom);
  }).map(function (t) { return JSON.parse(JSON.stringify(t)); });
  L = L.concat(jr_consignesPour_(c, prenom));
  L.forEach(function (t) { t.etat = jr_etat_(c, t); });
  return { postes: postes.map(function (p) { return { id: p, titre: jr_titrePoste_(c, p) }; }), taches: jr_trier_(L) };
}
/* personnes suivies par Ma journée (et par le soir) : actives, salariés/chauffeurs/Kevin, dans la semaine de test */
function jr_personnesConcernees_() {
  return personnesApi_(false).filter(function (p) { return JR_ROLES_JOURNEE.indexOf(p.role) >= 0 && accesSemaineTestApi_(p.prenom, p.role); });
}

/* ---------- alertes pour une personne : stockées (Alertes) + calculées par les modules ---------- */
/* opts.resume : pour le résumé du matin, les alertes rouges venues des téléphones (socle.alerte, id « tel:… ») des
   dernières 24 h sont reprises ; dans Ma journée, elles ne sont pas montrées (le module les montre lui-même, à jour). */
function jr_alertesPour_(u, opts) {
  var out = [], depuis = Date.now() - 24 * 3600000;
  alertesPourApi_(u).forEach(function (a) {
    if (/^tel:/.test(a.id) && !(opts && opts.resume && a.quand instanceof Date && a.quand.getTime() >= depuis)) return;
    out.push({ id: a.id, niveau: a.niveau, texte: a.texte, lien: a.lien, module: a.module, stockee: true, quand: quandApi_(a.quand) }); });
  var noms = JR_MODULES_ALERTES.slice();
  try { for (var k in GLOBAL_API) { var m = /^mod_([a-z0-9_]+)_alertes_$/.exec(k); if (m && noms.indexOf(m[1]) < 0) noms.push(m[1]); } } catch (e) {}
  noms.forEach(function (mod) {
    if (mod === "kevin" || mod === "nutritionniste") return;
    var f = GLOBAL_API["mod_" + mod + "_alertes_"];
    if (typeof f !== "function" || !droitModuleApi_(u, mod)) return;
    try {
      var l = f(u, {}) || [];
      if (l && Object.prototype.toString.call(l) !== "[object Array]") l = l.alertes || [];   // {alertes: […]} (santé, pharmacie)
      (Object.prototype.toString.call(l) === "[object Array]" ? l : []).forEach(function (a) {
        if (a && (a.texte || a.titre)) out.push({ id: String(a.id || ""), niveau: niveauApi_(a.couleur || a.niveau), texte: texteCourtApi_(a.texte || a.titre, 300),
          titre: a.texte && a.titre ? texteCourtApi_(a.titre, 80) : "", sous: texteCourtApi_(a.sous || "", 200), lien: String(a.lien || mod), module: mod, messageEnvoye: !!a.messageEnvoye });
      });
    } catch (e) { out.push({ id: "", niveau: "jaune", texte: "Alertes « " + mod + " » illisibles : " + texteCourtApi_((e && e.message) || e, 120), lien: mod, module: mod }); }
  });
  var ordre = { rouge: 0, orange: 1, jaune: 2, bleu: 3, vert: 4 };
  return out.sort(function (a, b) { return ordre[a.niveau] - ordre[b.niveau]; });
}

/* ---------- actions de l'appli ---------- */
function mod_journee_jour_(u, p) {
  var iso = jr_iso_(new Date()), c = jr_contexte_(iso), r = jr_tachesPour_(c, u.prenom), h = heuresTravailApi_(u.prenom), resp = estResponsableApi_(u);
  var out = { date: iso, heure: jr_hm_(new Date()), prenom: u.prenom, postes: r.postes, taches: r.taches,
    faits: r.taches.filter(function (t) { return t.fait; }).length, total: r.taches.length,
    planning: { source: c.planning.source, erreur: c.planning.erreur, lu: Object.keys(c.planning.roles).length > 0 },
    alertes: jr_alertesPour_(u), heures: h.texte, responsable: resp };
  if (resp) out.aValider = aValiderCompteApi_();
  return out;
}
/* {tache, fait (défaut true), auto (texte : « écran Refus rempli »), remarque} */
function mod_journee_fait_(u, p) {
  var id = String(p.tache || "").slice(0, 80), fait = p.fait !== false;
  if (!id) throw new Error("Tâche manquante.");
  var iso = jr_iso_(new Date());
  if (/^c:/.test(id)) {
    if (typeof cs_marquerFait_ !== "function") throw new Error("Consignes pas installées (Consignes.gs).");
    cs_marquerFait_(u, id.slice(2), fait);
    return mod_journee_jour_(u, {});
  }
  var c = jr_contexte_(iso), t = jr_tachesPour_(c, u.prenom).taches.filter(function (x) { return x.id === id; })[0];
  if (!t && estResponsableApi_(u)) t = jr_tachesDuJour_(c).filter(function (x) { return x.id === id; })[0];   // depuis l'écran Équipe
  if (!t) throw new Error("Cette tâche n'est pas (ou plus) dans ta journée.");
  if (fait && t.fait && !p.auto) return mod_journee_jour_(u, {});
  if (p.auto && (t.fait || !fait)) return mod_journee_jour_(u, {});
  jr_onglet_().appendRow([new Date(), iso, t.owner, t.id, t.titre, fait ? "fait" : "annule", u.prenom, p.auto ? "auto : " + texteCourtApi_(p.auto, 100) : texteCourtApi_(p.remarque, 300)].map(caseApi_));
  journalApi_(u, fait ? "tâche faite" : "tâche pas faite", t.titre + (p.auto ? " (" + texteCourtApi_(p.auto, 60) + ")" : ""));
  return mod_journee_jour_(u, {});
}
/* mes heures de travail {debut: "06:00", fin: "19:00"} ; Kevin peut régler celles de quelqu'un d'autre (prenom) */
function mod_journee_heures_(u, p) {
  var qui = u.prenom;
  if (p.prenom && !jr_meme_(p.prenom, u.prenom)) { kevinSeulApi_(u); var pp = personneApi_(p.prenom); if (!pp) throw new Error("Personne inconnue : " + p.prenom); qui = pp.prenom; }
  var h = lireHeuresApi_(String(p.debut || "") + "-" + String(p.fin || ""));
  if (!h || h.debut === h.fin) throw new Error("Heures pas lisibles : écris par exemple 06:00 et 19:00.");
  var o = heuresTravailTableApi_(), n = {};
  for (var k in o) if (!jr_meme_(k, qui) || k === "defaut") n[k] = o[k];
  n[qui] = h.texte;
  reglageEcrireApi_("journee.heures_travail", n);
  journalApi_(u, "heures de travail", qui + " " + h.texte);
  return { prenom: qui, heures: h.texte };
}
function mod_journee_alerte_vue_(u, p) {
  if (!alerteFermerApi_(u, String(p.id || ""))) throw new Error("Alerte déjà vue ou introuvable.");
  return {};
}

/* Pour Assistant.gs (« je fais quoi aujourd'hui ? ») : tâches d'une personne pour un jour (AAAA-MM-JJ ou Date ; défaut aujourd'hui).
   → [{prenom, texte, fait, reportee, etat, module, poste}] ; aucun prix. */
function journee_tachesPour_(u, jour) {
  var iso = jour instanceof Date ? jr_iso_(jour) : (jr_isoValide_(jour) || jr_iso_(new Date()));
  var r = jr_tachesPour_(jr_contexte_(iso), u.prenom);
  return r.taches.map(function (t) { return { prenom: u.prenom, texte: t.titre, fait: !!t.fait, reportee: !!t.reporteeDe, etat: t.etat, module: t.module, poste: t.posteTitre || (t.owner === "équipe" ? "équipe" : "") }; });
}

/* ---------- soir : report des tâches pas faites + message aux responsables ---------- */
/* propriétaire → prénoms concernés (dans la semaine de test) */
function jr_quiDe_(c, t, pers) {
  if (t.owner === "équipe") return pers.length ? ["Équipe"] : [];
  if (/^poste:/.test(t.owner)) return jr_titulaires_(c, t.owner.slice(6)).filter(function (x) { return pers.some(function (p) { return jr_meme_(p.prenom, x); }); });
  return pers.some(function (p) { return jr_meme_(p.prenom, t.owner); }) ? [t.owner] : [];
}
/* lancée par le déclencheur du soir (ou à la main : journeeSoir(true) refait même si déjà fait aujourd'hui) */
function journeeSoir(e) {
  var iso = jr_iso_(new Date()), demain = jr_decaler_(iso, 1), props = PropertiesService.getScriptProperties();
  if (e !== true && props.getProperty("JR_SOIR_FAIT") === iso) return "déjà fait aujourd'hui";
  return verrouApi_(function () {
    var c = jr_contexte_(iso), pers = jr_personnesConcernees_(), isos = {}; isos[demain] = true;
    var deja = {}; jr_evenements_(isos).forEach(function (x) { if (x.evt === "reportee") deja[x.tache] = 1; });
    var lignes = [], parQui = {}, nb = 0;
    var noter = function (qui, txt) { (parQui[qui] = parQui[qui] || []).push(txt); nb++; };
    jr_tachesDuJour_(c).forEach(function (t) {
      if (t.fait || t.duJour) return;   // v0.6.8 : l'auge de ce matin ne se reporte pas à demain
      var qui = jr_quiDe_(c, t, pers);
      if (!qui.length) return;
      if (!deja[t.id]) lignes.push([new Date(), demain, t.owner, t.id, t.titre, "reportee", "Appli",
        JSON.stringify({ de: t.reporteeDe || iso, sous: t.sous, module: t.module, params: t.params, avant: t.avant, auto: t.auto, origine: t.origine, poste: t.poste, posteTitre: t.posteTitre })]);
      noter(qui.join(", "), t.titre + (t.reporteeDe ? " (depuis le " + jr_frCourt_(t.reporteeDe) + ")" : ""));
    });
    /* consignes pas faites : elles restent dans la journée de la personne (en orange) ; les responsables sont prévenus */
    var vues = {};
    pers.forEach(function (p) {
      jr_consignesPour_(c, p.prenom).forEach(function (t) {
        if (t.fait || vues[t.id]) return; vues[t.id] = 1;
        noter(t.owner === "tous" ? "Tout le monde" : t.owner === "salarie" ? "Les salariés" : p.prenom, "consigne : " + texteCourtApi_(t.titre, 80));
      });
    });
    if (lignes.length) { var sh = jr_onglet_(); sh.getRange(sh.getLastRow() + 1, 1, lignes.length, JR_ENTETES.length).setValues(casesApi_(lignes)); }
    var texte = "";
    if (nb) {
      texte = "Pas fait le " + jr_frCourt_(iso) + " (reporté à demain, en orange) : " + Object.keys(parQui).map(function (q) { return q + " : " + parQui[q].join(" ; "); }).join(" | ");
      /* v0.6.1 : plus de message récapitulatif (« Messages » ne garde que les messages de personnes et les alertes urgentes) */
    }
    props.setProperty("JR_SOIR_FAIT", iso);
    journalApi_({ prenom: "Appli", role: "kevin" }, "journée : soir", lignes.length + " tâche(s) reportée(s) au " + jr_frCourt_(demain) + (nb ? ", pas fait : " + nb : ", tout est fait"));
    return texte || "tout est fait";
  });
}

/* ---------- matin : résumé pour Xavier et Kevin (message + brouillon de mail, jamais d'envoi) ---------- */
function jr_resume_(c, u) {
  var iso = c.iso, postes = Object.keys(c.planning.roles), toutes = jr_tachesDuJour_(c);
  var reportees = toutes.filter(function (t) { return t.reporteeDe && !t.fait; });
  var alertes = jr_alertesPour_(u, { resume: true }), rouges = alertes.filter(function (a) { return a.niveau === "rouge"; }), liste = alertes.filter(function (a) { return a.niveau !== "rouge"; });
  var consignes = (c.consignes || []).filter(function (x) { return x.jour === iso && x.statut !== "annulée"; });
  var aValider = aValiderCompteApi_(), date = jr_frCourt_(iso) + "/" + iso.slice(0, 4);
  var qui = function (t) { return t.owner === "équipe" ? "équipe" : /^poste:/.test(t.owner) ? (jr_titulaires_(c, t.owner.slice(6)).join(", ") || "équipe") : t.owner; };
  var court = ["Résumé du " + jr_frCourt_(iso)];
  if (rouges.length) court.push(rouges.length + " alerte" + (rouges.length > 1 ? "s" : "") + " rouge" + (rouges.length > 1 ? "s" : "") + " : " + rouges.map(function (a) { return a.texte; }).join(" ; "));
  court.push(reportees.length ? reportees.length + " tâche" + (reportees.length > 1 ? "s" : "") + " reportée" + (reportees.length > 1 ? "s" : "") + " d'hier" : "rien de reporté d'hier");
  if (consignes.length) court.push(consignes.length + " consigne" + (consignes.length > 1 ? "s" : "") + " aujourd'hui");
  if (aValider) court.push(aValider + " saisie" + (aValider > 1 ? "s" : "") + " à valider");
  var T = [];
  T.push("Bonjour " + u.prenom + ",", "", "Résumé de l'appli pour le " + date + " (préparé à " + jr_hm_(new Date()) + ").", "");
  T.push("QUI FAIT QUOI (planning" + (c.planning.source ? ", " + c.planning.source : "") + ")");
  if (postes.length) postes.forEach(function (p) { T.push("- " + jr_titrePoste_(c, p) + " : " + jr_titulaires_(c, p).join(", ")); });
  else T.push("- planning pas lu" + (c.planning.erreur ? " (" + c.planning.erreur + ")" : "") + " : les tâches des postes sont pour toute l'équipe.");
  T.push("", "ALERTES ROUGES (urgent)");
  if (rouges.length) rouges.forEach(function (a) { T.push("- " + a.texte); }); else T.push("- aucune");
  T.push("", "À SURVEILLER (liste)");
  if (liste.length) liste.forEach(function (a) { T.push("- [" + a.niveau + "] " + a.texte); }); else T.push("- rien");
  T.push("", "REPORTÉ D'HIER (pas fait)");
  if (reportees.length) reportees.forEach(function (t) { T.push("- " + t.titre + " (" + qui(t) + (t.reporteeDe < jr_decaler_(iso, -1) ? ", depuis le " + jr_frCourt_(t.reporteeDe) : "") + ")"); }); else T.push("- rien");
  T.push("", "CONSIGNES DU JOUR");
  if (consignes.length) consignes.forEach(function (x) { T.push("- pour " + x.pour + " (de " + x.de + ") : " + x.texte + (x.urgent ? " [URGENT]" : "")); }); else T.push("- aucune");
  T.push("", "SAISIES À VALIDER : " + aValider + (aValider ? " (écran Équipe de l'appli)" : ""));
  T.push("", "Ce mail est un brouillon préparé par l'appli Arvorik : rien n'est envoyé sans toi.");
  return { sujet: "Arvorik – résumé du matin du " + date, court: texteCourtApi_(court.join(" · "), 1000), texte: T.join("\n"), rouges: rouges.length, reportees: reportees.length };
}
/* lancée par le déclencheur de 7 h 30 (ou à la main : journeeResumeMatin(true) refait même si déjà fait aujourd'hui) */
function journeeResumeMatin(e) {
  var iso = jr_iso_(new Date()), props = PropertiesService.getScriptProperties();
  if (e !== true && props.getProperty("JR_RESUME_FAIT") === iso) return "déjà fait aujourd'hui";
  var c = jr_contexte_(iso), res = { jour: iso, pour: [], messages: 0, brouillons: 0, sansAdresse: [] };
  listePrenomsApi_(reglageApi_("journee.resume_pour", "Xavier ; Kevin")).forEach(function (q) {
    var pers = personneApi_(q); if (!pers || !pers.actif) return;
    var u = { prenom: pers.prenom, role: pers.role, appareil: "automatique" }, R = jr_resume_(c, u);
    /* v0.6.1 : plus de message « Résumé du … » dans l'appli ; le brouillon de mail reste (jamais d'envoi) */
    if (pers.mail) {
      try { GmailApp.createDraft(pers.mail, R.sujet, R.texte); res.brouillons++; }   // BROUILLON seulement : jamais d'envoi
      catch (x) { journalApi_(u, "résumé du matin", "brouillon impossible : " + texteCourtApi_(x.message, 200)); }
    } else res.sansAdresse.push(pers.prenom);
    res.pour.push(pers.prenom);
  });
  props.setProperty("JR_RESUME_FAIT", iso);
  journalApi_({ prenom: "Appli", role: "kevin" }, "résumé du matin", res.pour.join(", ") + " : " + res.messages + " message(s), " + res.brouillons + " brouillon(s)" + (res.sansAdresse.length ? ", sans adresse : " + res.sansAdresse.join(", ") : ""));
  return res;
}
/* À LANCER UNE FOIS par Kevin depuis l'éditeur Apps Script (menu Exécuter) : pose les déclencheurs
   du résumé du matin (réglage journee.heure_resume, défaut 07:30) et du report du soir (journee.heure_soir, défaut 20:30).
   Relancer remplace les anciens (pas de doublon). */
function journeeInstallerDeclencheurs() {
  var noms = ["journeeResumeMatin", "journeeSoir"];
  ScriptApp.getProjectTriggers().forEach(function (t) { if (noms.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  var hm = function (v, d) { var m = /^(\d{1,2})[:h](\d{2})$/.exec(String(v || "").trim()) || /^(\d{1,2})[:h](\d{2})$/.exec(d); return [Number(m[1]), Number(m[2])]; };
  var r = hm(reglageApi_("journee.heure_resume", "07:30"), "07:30"), s = hm(reglageApi_("journee.heure_soir", "20:30"), "20:30");
  var poser = function (f, h) {
    var b = ScriptApp.newTrigger(f).timeBased().atHour(h[0]);
    if (typeof b.nearMinute === "function") b = b.nearMinute(h[1]);
    b = b.everyDays(1);
    if (typeof b.inTimezone === "function") b = b.inTimezone(tzApi_());
    b.create();
  };
  poser("journeeResumeMatin", r); poser("journeeSoir", s);
  var p2 = function (n) { return (n < 10 ? "0" : "") + n; };
  return "Déclencheurs posés : résumé du matin vers " + p2(r[0]) + ":" + p2(r[1]) + " (Xavier, Kevin : message + brouillon), report du soir vers " + p2(s[0]) + ":" + p2(s[1]) + ".";
}
