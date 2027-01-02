/* =====================================================================
   Sante6.gs – SERVEUR DES SOINS de la santé v6 (appli Arvorik v0.6.0, lot 5). Contrat : docs/sante_v6.md (§ 8 et § 9).
   Actions « sante.v6_… » (module sante : mêmes droits que l'écran Santé, même exclusion sante.acces.exclus) :
     v6_paquet        le paquet santé v6 filtré selon la personne ({inchange} si le téléphone l'a déjà)
     v6_animal        ce que le serveur sait de l'animal + traitements des 14 derniers jours + diagnostic interrompu
     v6_trace         la trace d'un diagnostic (une ligne par envoi, la dernière fait foi)
     v6_valider       la fiche de soin : le serveur REFAIT les contrôles S-01 à S-12 et le calcul avec le même code que le
                      téléphone (Sante6Noyau.gs), compare, puis enregistre (soin, contrôles prévus, fin du lait jeté)
     v6_administration chaque « Fait » : une ligne de registre, la sortie du stock, la fin des délais recalculée
     v6_arreter       arrêt d'un traitement (direction ou celui qui l'a validé)
     v6_en_cours      à continuer aujourd'hui, lait jeté, viande, soins récents
     v6_registre      registre d'élevage (direction)
     v6_stock, v6_date_produit, v6_velage : stock des médicaments, dates et vrai vêlage (Sante6Stock.gs)
     v6_alertes       alertes pour « Ma journée » (à faire, en retard, fin du lait jeté aujourd'hui)
   Fonctions pour les autres fichiers : sante6Ouvert_, sante6Direction_, sante6Paquet_, sante6PaquetPour_, sante6Animal_,
   sante6Soins_, sante6Administrations_, sante6Installer (à lancer une fois dans l'éditeur).
   Règles tenues ici :
   - mise en ligne en deux temps : réglage sante.v6.ouvert_pour (Kevin ; Xavier → tous ; « non » = retour à l'écran v0.5) ;
     chaque action vérifie aussi le droit « sante » (onglet Droits) et l'exclusion sante.acces.exclus ;
   - un salarié reçoit un paquet filtré par le serveur (jamais le bloc direction, jamais une dose non vérifiée) ;
   - le serveur refait le calcul avec SES données : traitements réels des 14 jours (appli, v0.5, export Horizon) ; une réponse
     de sécurité qui contredit ce qu'il sait (Horizon dit « pleine », le téléphone dit « non ») ne compte pas, et c'est noté ;
   - une validation en ligne que le serveur trouve dangereuse est REFUSÉE : réponse ok:false, erreur = pourquoi + consigne
     d'appel (rien n'est écrit, le même soin peut être revalidé). Arrivée par la file hors réseau (le soin est peut-être fait),
     elle est enregistrée et une alerte rouge part à Kevin et à la direction. « Hors réseau » = hors_reseau du téléphone, ou plus
     de 5 min entre le geste et l'envoi (_cree / _envoi du socle s'ils existent, sinon heure du geste et heure du serveur) ;
   - même règle pour une administration : en ligne, refusée si elle est interdite ; venue de la file, elle va au registre
     (le geste est fait) avec une alerte rouge ;
   - décision de Kevin du 20/12 : jamais d'injection en veine (IV) par un salarié ; une ligne « IV ou IM ou SC » n'est acceptée
     d'un salarié qu'en IM ou SC (voies_salarie du paquet) ;
   - 1re administration refusée sans « saisi dans Horizon » pour une vache au robot (S-11 : le robot sépare le lait) ;
   - registre : une ligne par administration faite, ajouts seulement ; fin des délais recalculée à chaque administration,
     définitive à la dernière (ou à l'arrêt) ;
   - stock : chaque administration sort la quantité donnée (pharmaSortieSoin_, réf soin:<id>:<ligne>:<n>, la pharmacie convertit
     avec SES unités ; l'alerte sous le minimum est la sienne : réglage sante.v6.alerte_stock_pour, Xavier par décision de Kevin) ;
     quantité inconnue → ligne « à vérifier » dans la pharmacie ;
   - trace : une case sautée parce que le robot connaît la réponse (choix G1 de Kevin) est gardée telle quelle, marquée
     « répondu par le robot », avec l'heure de la donnée envoyée par le téléphone ;
   - aucun prix, aucun nom de vétérinaire (la consigne d'appel vient du paquet).
   Propriétés de script : SANTE6_PAQUET_FICHIER (id du paquet dans Drive, obligatoire). Le dossier des ordonnances
   (SANTE6_ORDONNANCES_DOSSIER) est utilisé par Sante6Direction.gs ; ici on relit seulement Sante6_ordonnances pour le registre.
   Rapidité : réglages lus en une fois ; paquet en cache par morceaux de 90 000 caractères (ASCII : 90 000 octets, limite 100 ko),
   un texte par rôle, date du fichier relue dans Drive au plus toutes les 10 minutes ; Sante6_soins lu sans ses colonnes JSON
   (elles ne sont lues que pour les soins utiles, en un bloc) ; Sante_soins (v0.5) lu sans sa colonne JSON ; état « à continuer »
   gardé 60 s (effacé à chaque écriture).
   ===================================================================== */
var SANTE6_ONGLETS = { TRACES: "Sante6_traces", SOINS: "Sante6_soins", REGISTRE: "Sante6_registre", ORDONNANCES: "Sante6_ordonnances" };
var SANTE6_ENT_TRACES = ["Horodatage", "Id diagnostic", "Prénom", "Animal", "Catégorie", "Mode", "Statut", "Arbres", "Dernière case",
  "Fin", "Cartes", "Nb étapes", "Paquet", "Étapes (JSON)", "Mesures (JSON)"];
var SANTE6_ENT_SOINS = ["Id soin", "Créé le", "Prénom", "Animal", "Catégorie", "Carte", "Id diagnostic", "Poids kg", "Source du poids",
  "Statut", "Fin lait", "Fin viande", "Délais définitifs", "Paquet", "Hors réseau", "Écarts serveur", "Prescription (JSON)",
  "Sécurité (JSON)", "Administrations (JSON)"];
var SANTE6_ENT_REGISTRE = ["Horodatage", "Date", "Heure", "Animal", "Catégorie", "Carte", "Motif", "Produit (id)", "Médicament",
  "Quantité", "Unité", "Voie", "Quartier ou patte", "Ordonnance", "Fin lait", "Fin viande", "Fait par", "Saisi dans Horizon",
  "Animal marqué", "Id soin", "N°", "Remarque"];
var SANTE6_ENT_ORDONNANCES = ["Id", "Horodatage", "Prénom", "Carte", "Question", "Fichier (id)", "Remarque", "Statut"];
/* consigne d'appel du contrat (le paquet donne la sienne, identique) : sert seulement si le paquet n'est pas lisible */
var SANTE6_FORMULE = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone";
var SANTE6_RETARD_FILE_MIN = 5;      // plus de 5 min entre le geste et l'envoi : il a attendu dans la file hors réseau
var SANTE6_FRAIS_MIN = 10;           // la date du fichier du paquet est relue dans Drive au plus toutes les 10 min
var SANTE6_JOURS_EN_COURS = 14;      // traitements récents passés aux contrôles de sécurité (contrat D.3)
var SANTE6_NB_LEGER = 16;            // colonnes « légères » de Sante6_soins (les 3 dernières sont du JSON)
var SANTE6_ACTIFS = Object.assign(Object.create(null), { ok: 1, texte: 1, reserve: 1 });   // lignes prescrites qui seront données (les autres : à compléter, hors condition)
var SANTE6_ROBOT = "répondu par le robot";             // case sautée : le robot connaît la réponse (G1)
var SANTE6_MEMO = {};                // mémoire d'UNE exécution (vidée au début de chaque action)

/* ---------- outils ---------- */
function sante6S6_() { return typeof S6 !== "undefined" && S6 && S6.C && S6.outils ? S6 : null; }
/* le noyau (Sante6Noyau.gs, généré) avec les parties demandées, sinon une erreur claire (jamais de calcul deviné) */
function sante6Noyau_(parties) {
  var s = sante6S6_();
  if (!s) throw new Error("Le fichier Sante6Noyau manque sur le serveur : la santé v6 ne peut pas calculer. Prévenir Kevin.");
  (parties || []).forEach(function (x) { if (!s[x]) throw new Error("Le noyau santé v6 du serveur n'a pas « " + x + " » (Sante6Noyau.gs pas à jour). Prévenir Kevin."); });
  return s;
}
function sante6Tz_() { return typeof santeTz_ === "function" ? santeTz_() : "Europe/Paris"; }
function sante6Txt_(v, max) { return String(v === undefined || v === null ? "" : v).slice(0, max || 500); }
function sante6Num_(v) { var s = sante6S6_(); if (s) return s.outils.num(v); var n = Number(String(v).replace(",", ".")); return v === null || v === undefined || v === "" || isNaN(n) ? null : n; }
function sante6Norm_(v) { return String(v === null || v === undefined ? "" : v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
function sante6Liste_(v) { return (Array.isArray(v) ? v.map(String) : String(v === null || v === undefined ? "" : v).split(/\s*[;,]\s*/)).map(function (x) { return x.trim(); }).filter(String); }
function sante6SansApo_(v) { return String(v === null || v === undefined ? "" : v).replace(/^'/, ""); }
function sante6Numero_(v) { return String(v === null || v === undefined ? "" : v).replace(/\s/g, "").replace(/^'/, "").slice(0, 20); }
function sante6MemeAnimal_(a, b) { return typeof santeMemeAnimal_ === "function" ? santeMemeAnimal_(a, b) : sante6Numero_(a) === sante6Numero_(b); }
function sante6Id_(v) { var s = String(v === null || v === undefined ? "" : v).trim(); return /^[A-Za-z0-9_.:#|-]{3,80}$/.test(s) ? s : ""; }
function sante6Copie_(o) { return o === null || o === undefined ? o : JSON.parse(JSON.stringify(o)); }
function sante6Json_(s, defaut) { try { var v = JSON.parse(String(s || "")); return v === null || v === undefined ? defaut : v; } catch (e) { return defaut; } }
function sante6Vide_(v) { return v === null || v === undefined || v === ""; }
function sante6Majuscule_(t) { t = String(t || ""); return t.charAt(0).toUpperCase() + t.slice(1); }
/* empreinte courte d'un texte (version du paquet servi selon les réglages) */
function sante6Hash_(t) { var h = 5381, s = String(t); for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
/* JSON pour une cellule (50 000 caractères au plus) : une liste trop longue perd ses premiers éléments, jamais du JSON coupé */
function sante6JsonCellule_(o) {
  var t = JSON.stringify(o === undefined ? null : o);
  if (t.length <= 49000) return t;
  if (Array.isArray(o)) { var l = o.slice(); while (l.length > 1 && JSON.stringify(l).length > 49000) l.shift(); return JSON.stringify(l); }
  return JSON.stringify({ trop_long: true, debut: t.slice(0, 2000) });
}
/* date (Date, ISO) → Date ou null */
function sante6Date_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var s = sante6SansApo_(v); if (!s) return null;
  var d = new Date(s); return isNaN(d.getTime()) ? null : d;
}
/* instant → « 2026-12-20T08:10:00+01:00 » (heure de Paris, décalage écrit) */
function sante6Iso_(d) {
  d = sante6Date_(d) || new Date();
  var t = Math.floor(d.getTime() / 1000) * 1000, loc = Utilities.formatDate(new Date(t), sante6Tz_(), "yyyy-MM-dd HH:mm:ss");
  var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(loc);
  var dec = Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - t) / 60000), a = Math.abs(dec);
  return loc.replace(" ", "T") + (dec < 0 ? "-" : "+") + (a < 600 ? "0" : "") + Math.floor(a / 60) + ":" + (a % 60 < 10 ? "0" : "") + (a % 60);
}
function sante6Jour_(d) { return Utilities.formatDate(sante6Date_(d) || new Date(), sante6Tz_(), "yyyy-MM-dd"); }
function sante6Heure_(d) { return Utilities.formatDate(sante6Date_(d) || new Date(), sante6Tz_(), "HH:mm"); }
function sante6PlusJours_(jour, n) {
  if (typeof santeAjouterJours_ === "function") return santeAjouterJours_(jour, n);
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour), d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)); return d.toISOString().slice(0, 10);
}
/* « AAAA-MM-JJ » + « HH:mm » à l'heure de Paris → Date */
function sante6DateLocale_(jour, heure) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(jour || "")), h = /^(\d{1,2}):(\d{2})$/.exec(String(heure || "12:00")) || [0, 12, 0];
  if (!m) return null;
  var essai = Date.UTC(+m[1], +m[2] - 1, +m[3], +h[1], +h[2]);
  for (var i = 0; i < 2; i++) {   // corrige du décalage de Paris (deux passes : changement d'heure)
    var loc = Utilities.formatDate(new Date(essai), sante6Tz_(), "yyyy-MM-dd HH:mm"), x = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(loc);
    essai += Date.UTC(+m[1], +m[2] - 1, +m[3], +h[1], +h[2]) - Date.UTC(+x[1], +x[2] - 1, +x[3], +x[4], +x[5]);
  }
  return new Date(essai);
}
function sante6Onglet_(nom, entetes) { return typeof santeOnglet_ === "function" ? santeOnglet_(nom, entetes) : ongletApi_(nom, entetes); }
/* les N dernières lignes d'un onglet (un seul getValues) → {sh, d0, v} */
function sante6Lignes_(nom, nc, max) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return { sh: sh, d0: 2, v: [] };
  var n = Math.min(sh.getLastRow() - 1, max || 3000), d0 = sh.getLastRow() - n + 1;
  return { sh: sh, d0: d0, v: sh.getRange(d0, 1, n, nc).getValues() };
}
function sante6Journal_(u, action, detail) { try { if (typeof journalApi_ === "function") journalApi_(u, action, detail); } catch (e) { /* journal plein : pas grave */ } }
/* minutes passées dans la file du téléphone : _cree / _envoi (même horloge, ajoutés par le socle) sinon heure du geste → serveur */
function sante6Attente_(p, quand) {
  var c = Number(p && p._cree), e = Number(p && p._envoi);
  if (c > 0 && e >= c) return (e - c) / 60000;
  var q = sante6Date_(quand);
  return q ? (Date.now() - q.getTime()) / 60000 : 0;
}

/* ---------- réglages (une seule lecture de l'onglet Reglages par appel, même typage que reglageApi_) ---------- */
function sante6RegType_(valeur, defaut) {
  if (valeur === undefined || valeur === null || valeur === "") return defaut;
  if (typeof defaut === "number") { var n = Number(String(valeur).replace(",", ".").replace(/\s/g, "")); return isNaN(n) ? defaut : n; }
  if (typeof defaut === "boolean") return /^(oui|vrai|true|1|x)$/i.test(String(valeur));
  return valeur;
}
function sante6RegBrut_() {
  if (SANTE6_MEMO.brut !== undefined) return SANTE6_MEMO.brut;
  var o = null;
  try { if (typeof reglagesApi_ === "function") { o = {}; reglagesApi_().forEach(function (x) { o[x.cle] = x.valeur; }); } } catch (e) { o = null; }
  return (SANTE6_MEMO.brut = o);
}
function sante6Reglage_(cle, defaut) {
  var s = sante6S6_(), d = defaut !== undefined ? defaut : (s && s.C.REGLAGES[cle] !== undefined ? s.C.REGLAGES[cle] : "");
  var b = sante6RegBrut_();
  if (b) return sante6RegType_(b[cle], d);
  return typeof reglageApi_ === "function" ? reglageApi_(cle, d) : d;
}
/* tous les réglages de la santé v6, typés comme leur défaut (même lecture que ctx.reglage du téléphone) */
function sante6Reglages_() {
  if (SANTE6_MEMO.reglages) return SANTE6_MEMO.reglages;
  var s = sante6S6_(), o = {}, k;
  if (s) { for (k in s.C.REGLAGES) o[k] = sante6Reglage_(k); for (var n = 1; n <= 10; n++) o[s.C.CLE_QK(n)] = String(sante6Reglage_(s.C.CLE_QK(n), "") || ""); }
  o["sante.suivi.jours_defaut"] = String(sante6Reglage_("sante.suivi.jours_defaut", "1 ; 3") || "");
  return (SANTE6_MEMO.reglages = o);
}
/* les réglages + les clés dont dépend ce paquet (QK et variantes des lignes) : ce que S6.paquet.preparer / filtrer lisent */
function sante6ReglagesPaquet_(m) {
  var R = sante6Reglages_(), o = {}, k;
  for (k in R) o[k] = R[k];
  ((m && m.cles) || []).forEach(function (c) { if (!(c in o)) o[c] = sante6Reglage_(c, ""); });
  return o;
}

/* ---------- droits ---------- */
/* la santé v6 est-elle ouverte pour cette personne ? (réglage sante.v6.ouvert_pour, même règle que le téléphone : S6.C.ouvert) */
function sante6Ouvert_(u) {
  var s = sante6S6_();
  if (!s || !u) return false;                         // noyau absent : on reste sur l'écran v0.5
  return !!s.C.ouvert(String(sante6Reglage_("sante.v6.ouvert_pour") || ""), u.prenom, String(u.role || "").toLowerCase());
}
/* Kevin, ou un prénom du réglage sante.v6.direction (défaut Xavier) : voit tout, fait les gestes réservés */
function sante6Direction_(u) {
  if (!u) return false;
  var r = String(u.role || "").toLowerCase(), s = sante6S6_();
  if (r === "kevin" || r === "admin") return true;
  return s ? !!s.C.direction(String(sante6Reglage_("sante.v6.direction") || ""), u.prenom, r) : false;
}
/* au début de chaque action : v6 ouverte pour la personne, droit à l'écran Santé, pas exclue de la santé */
function sante6Verifier_(u) {
  SANTE6_MEMO = {};
  if (!sante6Ouvert_(u)) throw new Error("La santé v6 n'est pas encore ouverte pour toi : l'écran Santé habituel reste en service.");
  if (typeof droitModuleApi_ === "function" && !droitModuleApi_(u, "sante")) throw new Error("Tu n'as pas accès à l'écran Santé. Demande à Kevin.");
  if (typeof santeExclu_ === "function" && santeExclu_(u, null)) throw new Error("Le module santé n'est pas ouvert pour toi. Un animal malade : " + sante6Formule_() + ".");
}
function sante6DirectionSeule_(u) { if (!sante6Direction_(u)) throw new Error("Réservé à Kevin et à la direction."); }
/* qui est « formé » pour un geste : réglage sante.v6.formes ({injection, intramammaire, voie_orale: [prénoms]}), défaut du
   contrat (S6.C.REGLAGES : vide). Geste absent du réglage = tous ceux qui ont l'écran Santé (décisions de Kevin du 20/12, G2 et
   réponse n° 9 : injections, seringues, drench et bolus sur une vache debout qui avale), comme sur le téléphone (modules/sante6.js).
   Les gestes réservés restent ceux du paquet (« qui » des lignes, règles S : vache couchée, veine…). */
function sante6Forme_(u, direction) {
  if (direction) return { injection: true, intramammaire: true, voie_orale: true };
  var f = sante6Reglages_()["sante.v6.formes"];
  if (typeof f === "string") f = sante6Json_(f, {});
  f = f && typeof f === "object" && !Array.isArray(f) ? f : {};
  var n = sante6Norm_(u && u.prenom), out = {};
  ["injection", "intramammaire", "voie_orale"].forEach(function (g) {
    out[g] = Object.prototype.hasOwnProperty.call(f, g) ? sante6Liste_(f[g]).map(sante6Norm_).indexOf(n) >= 0 : true;
  });
  return out;
}
function sante6Utilisateur_(u) {
  var d = sante6Direction_(u);
  return { prenom: u.prenom, role: String(u.role || ""), direction: d, forme: sante6Forme_(u, d) };
}
function sante6Formule_() { return SANTE6_MEMO.formule || SANTE6_FORMULE; }
/* destinataires « direction » pour une alerte : Kevin + le réglage sante.v6.direction */
function sante6PourDirection_() { return ["kevin"].concat(sante6Liste_(sante6Reglage_("sante.v6.direction"))).join(" ; "); }

/* ---------- voies (décision de Kevin du 20/12 : jamais d'injection en veine par un salarié) ----------
   La règle est celle du noyau (S6.C, sante6/contrat.js) : toutes les écritures de la veine ; pour un salarié, seulement des voies connues.
   Noyau pas à jour : plus rien n'est reconnu comme permis (prudence). */
function sante6VoiesNoyau_() { var s = sante6S6_(); return s && typeof s.C.voiesSalarie === "function" ? s.C : null; }
function sante6EstIV_(v) { var C = sante6VoiesNoyau_(); return C ? C.estVeine(v) : /(^|[^a-z0-9])i\W*v|vein|jugulaire|perf/.test(sante6Norm_(v)); }
/* voie écrite qu'un salarié ne peut pas faire : la veine, ou une voie inconnue ; rien d'écrit : pas concerné */
function sante6VoieFermee_(v) { var C = sante6VoiesNoyau_(); return !!sante6Norm_(v) && !(C && C.voiePermise(v)); }
/* voies d'une ligne du paquet (ou d'une ligne prescrite) → {voies, salarie, iv_seule} ; « IV ou IM ou SC » : voies du paquet
   (voies, voies_salarie écrits par l'outil du paquet), sinon le texte de la voie. salarie : jamais la veine ni une voie inconnue, quel que
   soit le paquet ; « fermee » : aucune voie pour un salarié */
function sante6VoieInfo_(l) {
  l = l || {};
  var voies = Array.isArray(l.voies) && l.voies.length ? l.voies.slice()
    : (l.voie_texte && /\sou\s/i.test(String(l.voie_texte)) ? String(l.voie_texte).split(/\s+ou\s+/i) : [l.voie || ""]);
  voies = voies.map(function (v) { return String(v || "").trim(); }).filter(String);
  if (voies.length === 1 && voies[0] === "autre" && sante6EstIV_(l.voie_texte) && !/jamais en veine/i.test(l.voie_texte)) voies = [String(l.voie_texte).trim()];
  var C = sante6VoiesNoyau_(), vs = C ? C.voiesSalarie(l) : { ouvertes: [] };
  var r = { voies: voies, salarie: vs ? vs.ouvertes : voies, iv_seule: voies.length > 0 && voies.every(sante6EstIV_) };
  if (vs && !vs.ouvertes.length) r.fermee = true;
  return r;
}
/* aucune voie permise à un salarié (veine seule, voie inconnue, ou « voies du salarié » vide) */
function sante6SansVoieSalarie_(vi) { return vi.iv_seule || vi.fermee === true || (vi.voies.length > 0 && !(vi.salarie || []).length); }
function sante6RefusVoie_(vi, voie, nom) {
  return sante6EstIV_(voie) || (vi.voies || []).some(sante6EstIV_) ? "Pas d'injection en veine par un salarié (" + nom + ") : Kevin ou Xavier, ou le vétérinaire."
    : "Voie pas claire ou pas permise à un salarié (" + nom + ") : appelle Xavier ou Kevin.";
}

/* =====================================================================
   PAQUET : un fichier JSON dans Drive (propriété SANTE6_PAQUET_FICHIER), gardé dans CacheService en morceaux.
   Version servie = version du paquet + date de modification du fichier + numéro du filtre (S6.paquet.FILTRE) + rôle + empreinte des réglages dont il dépend (QK,
   variantes, dose réservée visible) : un téléphone qui a déjà cette version reçoit {inchange: true} (moins de 1 ko) ; quand Kevin
   change une règle en attente, chaque téléphone reçoit le paquet refait.
   La réponse porte « paquet_version » : le champ « version » de toute réponse est celui de l'API (Api.gs l'écrase).
   ===================================================================== */
function sante6PaquetId_() {
  var id = String(PropertiesService.getScriptProperties().getProperty("SANTE6_PAQUET_FICHIER") || "").trim();
  if (!id) throw new Error("Le paquet santé v6 n'est pas encore déposé sur le serveur (propriété SANTE6_PAQUET_FICHIER). Un animal malade : " + SANTE6_FORMULE + ".");
  return id;
}
function sante6Cle_(s) { return String(s).replace(/[^\w.@#-]/g, "_").slice(0, 150); }
/* texte en ASCII pur (les accents deviennent \u00e9) : un morceau de 90 000 caractères fait alors 90 000 octets (limite du cache : 100 ko) */
function sante6Ascii_(t) { return String(t).replace(/[\u007f-\uffff]/g, function (c) { return "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4); }); }
function sante6CacheLire_(base) {
  var c = CacheService.getScriptCache(), n = Number(c.get(base + "_n") || 0);
  if (!n) return null;
  var cles = [], i; for (i = 0; i < n; i++) cles.push(base + "_" + i);
  var tout = typeof c.getAll === "function" ? c.getAll(cles) : null, out = [];
  for (i = 0; i < n; i++) { var v = tout ? tout[cles[i]] : c.get(cles[i]); if (v === null || v === undefined) return null; out.push(v); }   // un morceau perdu : relecture
  return out.join("");
}
function sante6CacheEcrire_(base, texte) {
  var c = CacheService.getScriptCache(), s = sante6S6_(), T = (s && s.C.CACHE_MORCEAU) || 90000, n = Math.ceil(texte.length / T), o = {};
  if (!n || n > 80) return false;                    // trop gros pour le cache : on relira Drive
  for (var i = 0; i < n; i++) o[base + "_" + i] = texte.slice(i * T, (i + 1) * T);
  try {
    if (typeof c.putAll === "function") c.putAll(o, 21600); else for (var k in o) c.put(k, o[k], 21600);
    c.put(base + "_n", String(n), 21600);            // le compte en dernier : jamais de morceaux à moitié écrits
    return true;
  } catch (e) { return false; }                      // cache plein : pas grave
}
function sante6Maj_(f) { try { return typeof f.getLastUpdated === "function" ? f.getLastUpdated().getTime() : 0; } catch (e) { return 0; } }
/* lit le fichier dans Drive → {meta, texte} ; contrôle le format */
function sante6PaquetLireDrive_(id) {
  var s = sante6Noyau_([]), f = DriveApp.getFileById(id), maj = sante6Maj_(f), p;
  try { p = JSON.parse(f.getBlob().getDataAsString("UTF-8")); } catch (e) { throw new Error("Paquet santé v6 illisible dans Drive (" + e.message + "). Prévenir Kevin."); }
  var formats = s.C.FORMATS_PAQUET || [s.C.FORMAT_PAQUET];
  if (!p || formats.indexOf(p.format) < 0) throw new Error("Le fichier réglé dans SANTE6_PAQUET_FICHIER n'est pas un paquet santé v6 (format attendu : " + formats.join(" ou ") + ").");
  if (!p.version || !p.arbres || !p.cartes || !p.produits) throw new Error("Paquet santé v6 incomplet (version, arbres, cartes, produits). Prévenir Kevin.");
  var cles = [];
  try { cles = s.paquet && typeof s.paquet.cles === "function" ? s.paquet.cles(p) : (p.reglages || []).map(function (r) { return r.cle; }).filter(String); } catch (e2) { cles = []; }
  var meta = { id: id, maj: maj, version: String(p.version) + "@" + maj, paquet: String(p.version), formule: String(p.formule_appel || ""), cles: cles, vu: Date.now() };
  var texte = sante6Ascii_(JSON.stringify(p));
  sante6CacheEcrire_("s6_p_" + sante6Cle_(meta.version) + "_complet", texte);
  CacheService.getScriptCache().put("s6_p_meta", JSON.stringify(meta), 21600);
  SANTE6_MEMO.complet = { version: meta.version, texte: texte };
  return { meta: meta, texte: texte };
}
/* version du paquet en place ; la date du fichier est relue dans Drive au plus toutes les 10 min (forcer : tout de suite).
   Drive qui ne répond pas : la version gardée continue de servir (pas de panne pour les téléphones). */
function sante6PaquetMeta_(forcer) {
  if (SANTE6_MEMO.meta && !forcer) return SANTE6_MEMO.meta;
  var id = sante6PaquetId_(), c = CacheService.getScriptCache(), m = sante6Json_(c.get("s6_p_meta"), null), maint = Date.now();
  if (!forcer && m && m.id === id) {
    var frais = maint - Number(m.vu || 0) < SANTE6_FRAIS_MIN * 60000, maj = m.maj;
    if (!frais) { try { maj = sante6Maj_(DriveApp.getFileById(id)); } catch (e) { maj = m.maj; } }
    if (maj === m.maj) {
      if (!frais) { m.vu = maint; c.put("s6_p_meta", JSON.stringify(m), 21600); }
      SANTE6_MEMO.formule = m.formule || "";
      return (SANTE6_MEMO.meta = m);
    }
  }
  var r = sante6PaquetLireDrive_(id);
  SANTE6_MEMO.formule = r.meta.formule || "";
  return (SANTE6_MEMO.meta = r.meta);
}
/* oublie la version gardée (après le dépôt d'un nouveau paquet, ou pour les tests) */
function sante6PaquetOublier_() { try { CacheService.getScriptCache().remove("s6_p_meta"); } catch (e) {} SANTE6_MEMO = {}; }
/* texte du paquet complet (cache, sinon Drive) */
function sante6PaquetTexte_(m) {
  if (SANTE6_MEMO.complet && SANTE6_MEMO.complet.version === m.version) return SANTE6_MEMO.complet.texte;
  var t = sante6CacheLire_("s6_p_" + sante6Cle_(m.version) + "_complet");
  if (t) { SANTE6_MEMO.complet = { version: m.version, texte: t }; return t; }
  var r = sante6PaquetLireDrive_(m.id);
  if (r.meta.version !== m.version) SANTE6_MEMO.meta = r.meta;   // le fichier a changé entre-temps : la nouvelle version fait foi
  return r.texte;
}
/* Pour les autres fichiers (.gs) : le paquet COMPLET (avec le bloc direction), tel qu'il est dans Drive. Ne jamais l'envoyer à un salarié. */
function sante6Paquet_() { var m = sante6PaquetMeta_(); return JSON.parse(sante6PaquetTexte_(m)); }
function sante6Role_(u) { return sante6Direction_(u) ? "direction" : "salarie"; }
function sante6VersionServie_(m, role) {
  var R = sante6ReglagesPaquet_(m), cles = (m.cles || []).concat(["sante.v6.dose_reservee_visible"]).sort();
  /* numéro du filtre : quand P.filtrer change, chaque téléphone redemande le paquet et l'ancien texte filtré du cache ne sert plus */
  var s = sante6S6_(), filtre = (s && s.paquet && s.paquet.FILTRE) || 0;
  return m.version + "#f" + filtre + (role === "direction" ? "d" : "s") + sante6Hash_(cles.map(function (k) { return k + "=" + String(R[k] === undefined ? "" : R[k]); }).join("|"));
}
/* texte du paquet filtré pour un rôle (S6.paquet.filtrer, le même code que le téléphone) ; jamais le complet pour un salarié */
function sante6PaquetRoleTexte_(m, role) {
  var v = sante6VersionServie_(m, role), base = "s6_p_" + sante6Cle_(v);
  if (SANTE6_MEMO.role && SANTE6_MEMO.role.v === v) return SANTE6_MEMO.role.texte;
  var t = sante6CacheLire_(base);
  if (!t) {
    var s = sante6Noyau_([]), filtrer = s.paquet && typeof s.paquet.filtrer === "function" ? s.paquet.filtrer : null;
    if (!filtrer && role !== "direction") throw new Error("Le noyau santé v6 du serveur ne sait pas filtrer le paquet (Sante6Noyau.gs pas à jour) : rien n'est envoyé. Prévenir Kevin.");
    var p = JSON.parse(sante6PaquetTexte_(m)), f = filtrer ? filtrer(p, role, sante6ReglagesPaquet_(m)) : p;
    if (role !== "direction" && (!f || f.direction)) throw new Error("Paquet salarié refusé : le bloc direction n'a pas été retiré. Prévenir Kevin.");
    t = sante6Ascii_(JSON.stringify(f));
    sante6CacheEcrire_(base, t);
  }
  SANTE6_MEMO.role = { v: v, texte: t };
  return t;
}
/* Pour les autres fichiers : le paquet tel que cette personne a le droit de le voir */
function sante6PaquetPour_(u) { SANTE6_MEMO = {}; var m = sante6PaquetMeta_(); return JSON.parse(sante6PaquetRoleTexte_(m, sante6Role_(u))); }
/* paquet préparé avec les réglages QK (S6.paquet.preparer, le même code que le téléphone) : sert au recalcul */
function sante6PaquetPrepare_() {
  var m = sante6PaquetMeta_(), R = sante6ReglagesPaquet_(m), s = sante6Noyau_([]);
  var cle = m.version + "|" + JSON.stringify(R);
  if (SANTE6_MEMO.prepare && SANTE6_MEMO.prepare.cle === cle) return SANTE6_MEMO.prepare.p;
  var p = JSON.parse(sante6PaquetTexte_(m));
  if (s.paquet && typeof s.paquet.preparer === "function") p = s.paquet.preparer(p, R) || p;
  SANTE6_MEMO.prepare = { cle: cle, p: p };
  return p;
}
/* index léger des produits (nom, classes, noms dans Horizon, ordonnance), gardé à part : les lectures ne relisent pas tout le paquet */
function sante6Produits_() {
  if (SANTE6_MEMO.produits) return SANTE6_MEMO.produits;
  var m = sante6PaquetMeta_(), base = "s6_prod2_" + sante6Cle_(m.version), t = sante6CacheLire_(base), o;
  if (t) o = JSON.parse(t);
  else {
    var p = JSON.parse(sante6PaquetTexte_(m)); o = {};
    for (var id in (p.produits || {})) {
      var x = p.produits[id];
      o[id] = { id: id, nom: x.nom || "", statut: x.statut || "", classes: x.classes || [], noms_horizon: x.noms_horizon || [], antibiotique: !!x.antibiotique,
        ordonnance: x.ordonnance || null, conditionnement: x.conditionnement || null, stock_minimum: x.stock_minimum || null,
        conservation: x.conservation || null, stock: x.stock || null };
    }
    sante6CacheEcrire_(base, sante6Ascii_(JSON.stringify(o)));
  }
  return (SANTE6_MEMO.produits = o);
}
/* nom lu dans Horizon ou dans un ancien soin → produit du paquet (nom, puis noms Horizon) ; null si inconnu */
function sante6ProduitParNom_(nom, produits) {
  if (!nom) return null;
  var meme = typeof santeMemeProduit_ === "function" ? santeMemeProduit_ : function (a, b) { return sante6Norm_(a) === sante6Norm_(b); };
  for (var id in produits) {
    var p = produits[id];
    if (meme(nom, p.nom) || (p.noms_horizon || []).some(function (h) { return meme(nom, h); })) return p;
  }
  return null;
}

/* ---------- sante.v6_paquet ---------- */
function mod_sante_v6_paquet_(u, p) {
  sante6Verifier_(u);
  var m = sante6PaquetMeta_(), role = sante6Role_(u), v = sante6VersionServie_(m, role);
  if (p && p.version && String(p.version) === v) return { inchange: true, paquet_version: v, role: role };
  return { paquet: JSON.parse(sante6PaquetRoleTexte_(m, role)), paquet_version: v, role: role };
}

/* =====================================================================
   ANIMAL : liste santé (passage Horizon, bloc v6 facultatif), fichier des animaux, fiche des veaux,
   traitements des 14 derniers jours (soins v6, soins v0.5, export Horizon « Traitements saisis »)
   ===================================================================== */
function sante6AnimauxIndex_() {
  var id = typeof santePropriete_ === "function" ? santePropriete_("SANTE_ANIMAUX_FICHIER", false) : "";
  if (!id) return null;
  var c = CacheService.getScriptCache(), k = "s6_animaux_" + sante6Cle_(id), t = c.get(k);
  if (t) return sante6Json_(t, null);
  try {
    var L = JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString("UTF-8")), o = {};
    (L.animaux || (Array.isArray(L) ? L : [])).forEach(function (x) {
      var n = sante6Numero_(x && x.numero); if (!n) return;
      o[n] = { numero: n, nom: sante6Txt_(x.nom, 40), categorie: x.categorie || "", lactation: x.lactation, jours: x.jours, age_jours: x.age_jours, gestante: x.gestante, lot: x.lot || "" };
    });
    var s = JSON.stringify(o); if (s.length < 95000) c.put(k, s, 600);
    return o;
  } catch (e) { return null; }   // fichier absent ou illisible : on continue sans
}
function sante6Categorie_(c) { var n = sante6Norm_(c); return n.indexOf("veau") === 0 ? "veau" : n.indexOf("genisse") === 0 ? "genisse" : n.indexOf("vache") === 0 ? "vache" : ""; }
function sante6OuiNon_(v) { if (v === true || v === false) return v; var n = sante6Norm_(v); return n === "oui" || n === "vrai" || n === "true" ? true : n === "non" || n === "faux" || n === "false" ? false : null; }
/* « gestante », « pleine » → oui ; une négation (« non gestante », « pas pleine », « vide ») ou un texte flou → inconnu (la question sera posée) */
function sante6GestanteTexte_(t) { var n = sante6Norm_(t); if (!n || /\b(non|pas|vide|avort)/.test(n)) return null; return /\b(gestante|pleine)\b/.test(n) ? true : null; }
/* ligne de la liste santé → Animal (S6.horizon.animal du noyau si présent ; sinon lecture directe, sans rien deviner).
   L'âge du poids Horizon est jugé par S6.doses (réglage sante.v6.poids_age_max_j) : poids_date est passée telle quelle. */
function sante6AnimalListe_(v, extra) {
  var s = sante6S6_();
  if (s && s.horizon && typeof s.horizon.animal === "function") { try { var a = s.horizon.animal(v, extra || {}); if (a) return a; } catch (e) { /* on lit nous-mêmes */ } }
  var b = v.v6 || {}, q = b.quartiers || {}, qa = null;
  for (var k in q) if (q[k] && sante6OuiNon_(q[k].alerte) === true && !qa) qa = k;
  var poids = sante6Num_(b.poids_kg);
  return { numero: String(v.numero), nom: v.nom || "", categorie: sante6Categorie_(v.categorie) || "vache", sexe: null, age_j: null,
    lactation: sante6Num_(v.lactation), jours_lactation: sante6Num_(v.jours), tarie: sante6OuiNon_(b.tarie),
    gestante: sante6OuiNon_(b.gestante) !== null ? sante6OuiNon_(b.gestante) : sante6GestanteTexte_(v.reproduction),
    gestation_j: sante6Num_(b.gestation_j), poids_kg: poids, poids_source: poids !== null ? "horizon" : null, poids_date: b.poids_date || null,
    au_robot: sante6OuiNon_(b.au_robot) !== null ? sante6OuiNon_(b.au_robot) : (v.robot ? true : null), propylene_robot: sante6Vide_(b.propylene_robot) ? null : b.propylene_robot,
    lot: b.lot || "", cellules: sante6Num_(b.cellules), quartier_alerte: qa, quartiers: q, alertes_robot: b.alertes_robot || [],
    mesures: v.mesures || null, normale: v.normale || null, source: "horizon" };
}
function sante6AnimalVide_(numero, categorie) {
  return { numero: numero, nom: "", categorie: sante6Categorie_(categorie) || "", sexe: null, age_j: null, lactation: null, jours_lactation: null, tarie: null,
    gestante: null, gestation_j: null, poids_kg: null, poids_source: null, poids_date: null, au_robot: null, propylene_robot: null, lot: "", cellules: null,
    quartier_alerte: null, quartiers: {}, alertes_robot: [], mesures: null, normale: null, source: "manuel" };
}
/* Pour les autres fichiers : Animal (contrat D.3) ; trouve = false si aucune source ne le connaît */
function sante6Animal_(numero, categorie) {
  var n = sante6Numero_(numero);
  if (!n) return null;
  var a = null, liste = typeof santeApi_ === "function" ? santeApi_() : null;
  ((liste && liste.vaches) || []).forEach(function (v) { if (!a && sante6MemeAnimal_(v.numero, n)) a = sante6AnimalListe_(v, { categorie: sante6Categorie_(categorie) || "", source: "horizon" }); });
  var trouve = !!a;
  a = a || sante6AnimalVide_(n, categorie);
  var completer = function (o) { for (var k in o) if (sante6Vide_(a[k]) && !sante6Vide_(o[k])) a[k] = o[k]; };
  var idx = sante6AnimauxIndex_(), x = idx ? (idx[n] || null) : null;
  if (!x && idx) for (var k in idx) if (sante6MemeAnimal_(k, n)) { x = idx[k]; break; }
  if (x) {
    trouve = true;
    completer({ nom: x.nom, categorie: sante6Categorie_(x.categorie), lactation: sante6Num_(x.lactation), jours_lactation: sante6Num_(x.jours), age_j: sante6Num_(x.age_jours),
      gestante: sante6OuiNon_(x.gestante), lot: x.lot });
    if (a.source === "manuel") a.source = "fichier";
  }
  if ((!trouve || a.categorie === "veau" || sante6Categorie_(categorie) === "veau") && typeof veauxFicheLire_ === "function") {
    try {
      var vx = veauxFicheLire_().filter(function (v) { return sante6MemeAnimal_(v.numero, n); })[0];
      if (vx) {
        trouve = true;
        var nais = /^\d{4}-\d{2}-\d{2}$/.test(vx.naissance || "") && typeof santeEcartJours_ === "function" ? santeEcartJours_(vx.naissance, sante6Jour_(new Date())) : null;
        a.categorie = "veau";
        completer({ sexe: vx.sexe || null, age_j: nais, lot: vx.emplacement || "" });
        a.source = "veau";
      }
    } catch (e) { /* onglet des veaux absent */ }
  }
  if (!a.categorie) a.categorie = sante6Categorie_(categorie) || "";
  a.trouve = trouve;
  if (typeof santePrelevementAnimal_ === "function") santePrelevementAnimal_(a);   // résultat du laboratoire (lot S)
  return a;
}

/* =====================================================================
   Sante6_soins : un soin = une ligne, mise à jour sur place. Lecture rapide : les 16 colonnes légères pour toutes les
   lignes utiles, les 3 colonnes JSON seulement pour les soins dont on a besoin (un seul bloc, du plus ancien utile à la fin).
   ===================================================================== */
function sante6SoinDepuisLigne_(r, ligne) {
  var s = { _ligne: ligne, id: String(r[0] || ""), cree_le: r[1] instanceof Date ? sante6Iso_(r[1]) : sante6SansApo_(r[1]), prenom: String(r[2] || ""),
    animal: sante6SansApo_(r[3]), categorie: String(r[4] || ""), carte: String(r[5] || ""), diagnostic: String(r[6] || ""),
    poids_kg: sante6Num_(r[7]), poids_source: String(r[8] || ""), statut: String(r[9] || ""), fin_lait: sante6SansApo_(r[10]), fin_viande: sante6SansApo_(r[11]),
    definitifs: String(r[12]) === "oui", paquet: String(r[13] || ""), hors_reseau: String(r[14]) === "oui", ecarts: String(r[15] || "") };
  if (r.length >= SANTE6_ENT_SOINS.length) { s._pj = r[16]; s._sj = r[17]; s._aj = r[18]; }
  return s;
}
function sante6SoinParse_(s) {
  s.P = sante6Json_(s._pj, {}) || {}; s.S = sante6Json_(s._sj, {}) || {}; s.adm = sante6Json_(s._aj, []) || [];
  if (!Array.isArray(s.adm)) s.adm = [];
  return s;
}
/* charge les colonnes JSON de ces soins en UNE lecture */
function sante6SoinsJson_(liste) {
  var a = (liste || []).filter(function (s) { return !s.P; }), sans = a.filter(function (s) { return s._pj === undefined && s._ligne; });
  if (sans.length) {
    var sh = SpreadsheetApp.getActive().getSheetByName(SANTE6_ONGLETS.SOINS);
    if (sh) {
      var d0 = Math.min.apply(null, sans.map(function (s) { return s._ligne; })), d1 = Math.max.apply(null, sans.map(function (s) { return s._ligne; }));
      var v = sh.getRange(d0, SANTE6_NB_LEGER + 1, d1 - d0 + 1, 3).getValues();
      sans.forEach(function (s) { var r = v[s._ligne - d0] || []; s._pj = r[0]; s._sj = r[1]; s._aj = r[2]; });
    }
  }
  a.forEach(sante6SoinParse_);
  return liste;
}
function sante6SoinCharger_(s) { if (!s.P) sante6SoinsJson_([s]); return s; }
/* soins v6 (lecture légère), gardés pour l'appel en cours */
function sante6SoinsLire_(max) {
  max = max || 1500;
  var mm = SANTE6_MEMO.soins;
  if (mm && mm.max >= max) return mm.l.length > max ? mm.l.slice(-max) : mm.l;
  var L = sante6Lignes_(SANTE6_ONGLETS.SOINS, SANTE6_NB_LEGER, max);
  var l = L.v.map(function (r, i) { return sante6SoinDepuisLigne_(r, L.d0 + i); }).filter(function (s) { return s.id; });
  SANTE6_MEMO.soins = { max: max, l: l };
  return l;
}
function sante6SoinTrouver_(id) {
  id = String(id || "");
  if (!id) return null;
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE6_ONGLETS.SOINS);
  if (!sh || sh.getLastRow() < 2) return null;
  var n = Math.min(sh.getLastRow() - 1, 6000), d0 = sh.getLastRow() - n + 1, ids = sh.getRange(d0, 1, n, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === id) {
    return sante6SoinParse_(sante6SoinDepuisLigne_(sh.getRange(d0 + i, 1, 1, SANTE6_ENT_SOINS.length).getValues()[0], d0 + i));
  }
  return null;
}
function sante6FinCellule_(f) {
  if (!f) return "";
  if (f.type === "interdit") return "jamais";
  if (f.type === "a_completer") return "à compléter";
  if (f.attend === "velage") return "attend le vêlage";
  return f.prevue ? "'" + f.prevue : "";
}
function sante6SoinEcrire_(s) {
  var sh = sante6Onglet_(SANTE6_ONGLETS.SOINS, SANTE6_ENT_SOINS), fin = (s.P && s.P.fin) || {};
  var l = [s.id, sante6Date_(s.cree_le) || new Date(), s.prenom, "'" + s.animal, s.categorie || "", s.carte || "", s.diagnostic || "",
    s.poids_kg === null || s.poids_kg === undefined ? "" : s.poids_kg, s.poids_source || "", s.statut || "en cours",
    sante6FinCellule_(fin.lait), sante6FinCellule_(fin.viande), s.definitifs ? "oui" : "non", s.paquet || "", s.hors_reseau ? "oui" : "non",
    sante6Txt_(s.ecarts, 2000), sante6JsonCellule_(s.P || {}), sante6JsonCellule_(s.S || {}), sante6JsonCellule_(s.adm || [])];
  if (s._ligne) sh.getRange(s._ligne, 1, 1, l.length).setValues(casesApi_([l]));
  else { sh.appendRow(l.map(caseApi_)); s._ligne = sh.getLastRow(); }
  delete SANTE6_MEMO.soins;
  sante6CacheEtatOublier_();
}

/* ---------- Sante_soins (v0.5) lu sans sa colonne JSON (la plus lourde) : id, date, prénom, animal, problème, fiche, produit donné, statut ---------- */
function sante6SoinsV05_(max) {
  if (SANTE6_MEMO.v05) return SANTE6_MEMO.v05;
  var nom = typeof SANTE_ONGLET_SOINS !== "undefined" ? SANTE_ONGLET_SOINS : "Sante_soins", tz = sante6Tz_();
  var L = sante6Lignes_(nom, 22, max || 400);
  var l = L.v.map(function (r, i) {
    return { id: String(r[0] || ""), date: typeof santeJour_ === "function" ? santeJour_(r[2], tz) : sante6SansApo_(r[2]).slice(0, 10), prenom: String(r[3] || ""),
      animal: sante6SansApo_(r[4]), categorie: String(r[5] || ""), probleme_nom: String(r[6] || ""), fiche: String(r[10] || ""), produit_donne: String(r[13] || ""),
      statut: String(r[21] || ""), _ligne: L.d0 + i };
  }).filter(function (x) { return x.id; });
  return (SANTE6_MEMO.v05 = l);
}
/* un soin de Sante_soins par son id : la colonne des ids, puis la seule ligne utile (même lecture que santeSoinsLire_) */
function sante6SoinV05Trouver_(id) {
  if (typeof SANTE_ONGLET_SOINS === "undefined" || typeof SANTE_ENTETES_SOINS === "undefined") return typeof santeSoinTrouver_ === "function" ? santeSoinTrouver_(id) : null;
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_SOINS);
  if (!sh || sh.getLastRow() < 2) return null;
  var n = Math.min(sh.getLastRow() - 1, 6000), d0 = sh.getLastRow() - n + 1, ids = sh.getRange(d0, 1, n, 1).getValues(), nc = SANTE_ENTETES_SOINS.length;
  for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === String(id)) {
    var r = sh.getRange(d0 + i, 1, 1, nc).getValues()[0], o = sante6Json_(r[nc - 1], {}) || {};
    o.id = String(r[0] || o.id || ""); o.date = o.date || (typeof santeJour_ === "function" ? santeJour_(r[2], sante6Tz_()) : sante6SansApo_(r[2]));
    o.prenom = o.prenom || String(r[3] || ""); o.animal = o.animal || sante6SansApo_(r[4]); o._ligne = d0 + i;
    return o;
  }
  return null;
}

/* ---------- traitements récents d'un animal (EnCours, contrat D.3) ----------
   appli : administrations notées (et, pour un soin en cours, ses prochaines administrations prévues : prevu = true) ;
   ancien soin v0.5 avec un médicament ; export Horizon. Une heure inconnue (Horizon sans heure, soin v0.5) est mise à 23 h 59
   ce jour-là (quand_approx) : la fenêtre de 24 h des règles d'association dure alors le plus longtemps possible (prudence). */
function sante6EnCours_(numero, maintenant, saufSoin, soins6) {
  var prod = {}; try { prod = sante6Produits_(); } catch (e) { prod = {}; }
  var t = (sante6Date_(maintenant) || new Date()).getTime(), depuis = t - SANTE6_JOURS_EN_COURS * 864e5, out = [], ids6 = Object.create(null);
  var classes = function (id) { return id && prod[id] ? (prod[id].classes || []).slice() : []; };
  var tard = function (jour, heure) { var h = /^\d{2}:\d{2}$/.test(heure || "") ? heure : "23:59"; return sante6DateLocale_(jour, h); };
  var tous6 = soins6 || sante6SoinsLire_(1500);
  tous6.forEach(function (s) { ids6[s.id] = true; });
  var miens = tous6.filter(function (s) {
    if (s.id === saufSoin || !sante6MemeAnimal_(s.animal, numero)) return false;
    var c = sante6Date_(s.cree_le); return !(c && c.getTime() < depuis - 30 * 864e5);
  });
  sante6SoinsJson_(miens);
  miens.forEach(function (s) {
    var presc = (s.P && s.P.prescription) || {}, lignes = {}, faits = {};
    (presc.lignes || []).forEach(function (l) { lignes[l.ligne] = l; });
    s.adm.forEach(function (a) {
      if (a.annule) return;
      faits[a.ligne + "|" + a.n] = true;
      var q = sante6Date_(a.fait_le); if (!q || q.getTime() < depuis || q.getTime() > t + 864e5) return;
      var l = lignes[a.ligne] || {};
      out.push({ produit: l.produit || a.produit || null, produit_nom: l.produit_nom || "", classes: classes(l.produit || a.produit), quantite: sante6Num_(a.quantite), unite: a.unite || "",
        quand: sante6Iso_(q), soin: s.id, source: "appli" });
    });
    if (s.statut === "en cours" && !(s.P && s.P.arret)) (presc.lignes || []).forEach(function (l) {
      if (!SANTE6_ACTIFS[l.etat]) return;
      (l.administrations || []).forEach(function (x) {
        if (faits[l.ligne + "|" + x.n]) return;
        var q = sante6Date_(x.prevu); if (!q) return;
        out.push({ produit: l.produit || null, produit_nom: l.produit_nom || "", classes: classes(l.produit), quantite: sante6Num_(l.quantite), unite: l.unite || "",
          quand: sante6Iso_(q), soin: s.id, source: "appli", prevu: true });
      });
    });
  });
  var memeAdmin = function (id, jour) {   // même produit, même animal, à ± 1 jour : déjà compté
    var midi = sante6DateLocale_(jour, "12:00"); if (!midi) return false;
    return out.some(function (x) { return x.produit && x.produit === id && !x.prevu && Math.abs((sante6Date_(x.quand).getTime() - midi.getTime()) / 864e5) <= 1.5; });
  };
  try {
    sante6SoinsV05_(400).forEach(function (s) {
      if (ids6[s.id] || !s.produit_donne || !sante6MemeAnimal_(s.animal, numero) || !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) return;
      var q = tard(s.date, ""); if (!q || q.getTime() < depuis) return;
      var p = sante6ProduitParNom_(s.produit_donne, prod);
      if (p && memeAdmin(p.id, s.date)) return;
      out.push({ produit: p ? p.id : null, produit_nom: String(s.produit_donne), classes: p ? classes(p.id) : [], quantite: null, unite: "", quand: sante6Iso_(q), quand_approx: true,
        soin: s.id, source: "appli" });
    });
  } catch (e) { /* onglet v0.5 absent */ }
  var H = sante6Lignes_(typeof SANTE_ONGLET_HORIZON !== "undefined" ? SANTE_ONGLET_HORIZON : "Horizon_traitements", 8, 2000);
  H.v.forEach(function (r) {
    if (!sante6MemeAnimal_(sante6SansApo_(r[3]), numero)) return;
    var jour = typeof santeJour_ === "function" ? santeJour_(r[1], sante6Tz_()) : sante6SansApo_(r[1]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) return;
    var heure = String(r[2] || ""), q = tard(jour, heure); if (!q || q.getTime() < depuis) return;
    var p = sante6ProduitParNom_(String(r[5] || ""), prod);
    if (p && memeAdmin(p.id, jour)) return;
    if (out.some(function (x) { return x.quand_approx && x.produit && p && x.produit === p.id && x.quand.slice(0, 10) === jour; })) return;
    out.push({ produit: p ? p.id : null, produit_nom: String(r[5] || ""), classes: p ? classes(p.id) : [], quantite: null, unite: "", dose_texte: String(r[6] || ""),
      quand: sante6Iso_(q), quand_approx: !/^\d{2}:\d{2}$/.test(heure), soin: "", source: "horizon" });
  });
  out.sort(function (a, b) { return String(b.quand).localeCompare(String(a.quand)); });
  return out;
}

/* SoinCourt (liste d'un animal, soins récents) */
function sante6SoinCourt_(s, dir) {
  sante6SoinCharger_(s);
  var presc = (s.P && s.P.prescription) || {}, fin = (s.P && s.P.fin) || {};
  if (!dir) fin = sante6FinsSalarie_(fin, sante6Cachees_(s));
  return { id: s.id, version: "v6", cree_le: s.cree_le, prenom: s.prenom, animal: s.animal, categorie: s.categorie, carte: s.carte, nom: (s.P && s.P.carte_nom) || "",
    statut: s.statut, fin_lait: fin.lait || null, fin_viande: fin.viande || null, definitifs: s.definitifs, hors_reseau: s.hors_reseau, ecarts: !!s.ecarts,
    produits: (presc.lignes || []).filter(function (l) { return SANTE6_ACTIFS[l.etat]; }).map(function (l) { return l.produit_nom || l.produit; }),
    administrations: s.adm.filter(function (a) { return !a.annule; }).length };
}

/* ---------- sante.v6_animal ---------- */
function mod_sante_v6_animal_(u, p) {
  sante6Verifier_(u);
  var n = sante6Numero_(p && p.numero);
  if (!n) throw new Error("Numéro de l'animal ?");
  var a = sante6Animal_(n, p.categorie), trouve = !!a.trouve; delete a.trouve;
  var soins6 = sante6SoinsLire_(1500), maint = new Date(), depuis = maint.getTime() - 60 * 864e5, ids6 = Object.create(null);
  soins6.forEach(function (s) { ids6[s.id] = true; });
  var siens = soins6.filter(function (s) { var c = sante6Date_(s.cree_le); return sante6MemeAnimal_(s.animal, n) && (!c || c.getTime() >= depuis); });
  sante6SoinsJson_(siens);
  var soins = siens.slice().reverse().map(function (s) { return sante6SoinCourt_(s, sante6Direction_(u)); });
  try {
    var j0 = sante6Jour_(new Date(depuis));
    sante6SoinsV05_(400).forEach(function (s) {
      if (ids6[s.id] || !sante6MemeAnimal_(s.animal, n) || !s.date || s.date < j0) return;
      soins.push({ id: s.id, version: "v5", cree_le: s.date, prenom: s.prenom, animal: s.animal, categorie: s.categorie || "", carte: s.fiche || "", nom: s.probleme_nom || "",
        statut: s.statut || "", produits: s.produit_donne ? [s.produit_donne] : [] });
    });
  } catch (e) { /* v0.5 absent */ }
  var out = { trouve: trouve, animal: a, en_cours: sante6EnCours_(n, maint, "", soins6), soins: soins };
  var sess = sante6SessionReprise_(n);
  if (sess) out.session = sess;
  return out;
}

/* =====================================================================
   TRACE DU DIAGNOSTIC (Sante6_traces) : une ligne par envoi, la dernière fait foi
   Une case sautée parce que le robot connaît la réponse (choix G1 de Kevin : src contenant « robot » ou « saut », ou robot: true)
   est marquée par: « répondu par le robot » ; sa valeur et l'heure de la donnée envoyées par le téléphone sont gardées telles quelles.
   ===================================================================== */
function sante6EtapesRobot_(etapes) {
  var n = 0;
  (etapes || []).forEach(function (e) {
    if (!e || typeof e !== "object") return;
    if (e.robot === true || /robot|saut/i.test(String(e.src || ""))) { e.par = SANTE6_ROBOT; n++; }
  });
  return n;
}
function mod_sante_v6_trace_(u, p) {
  sante6Verifier_(u);
  var s = (p && p.session) || null;
  if (!s || typeof s !== "object") throw new Error("Trace sans session.");
  var id = sante6Id_(s.id), num = sante6Numero_(s.animal && s.animal.numero);
  if (!id) throw new Error("Trace sans identifiant de diagnostic.");
  if (!num && s.mode !== "T") throw new Error("Trace sans numéro d'animal.");
  var etapes = Array.isArray(s.etapes) ? s.etapes.slice(-1500) : [], robot = sante6EtapesRobot_(etapes);
  var fin = p.fin && p.fin.type ? p.fin.type : (s.fin && s.fin.type ? s.fin.type : "");
  sante6Onglet_(SANTE6_ONGLETS.TRACES, SANTE6_ENT_TRACES).appendRow([new Date(), id, u.prenom, num ? "'" + num : "", sante6Txt_((s.animal && s.animal.categorie) || "", 20),
    sante6Txt_(s.mode || "A", 4), sante6Txt_(s.statut || "en_cours", 20), sante6Txt_((s.pile || []).join(" › "), 500), sante6Txt_(s.case, 40), sante6Txt_(fin, 20),
    sante6Txt_((s.cartes || []).join(" ; "), 200), etapes.length, sante6Txt_(s.paquet, 80), sante6JsonCellule_(etapes), sante6JsonCellule_(s.mesures || {})].map(caseApi_));
  if (s.statut === "fini" || s.statut === "abandonne") sante6Journal_(u, "santé v6", "diagnostic " + (num || s.case) + " : " + (s.statut === "fini" ? "fini" : "abandonné") +
    ((s.cartes || []).length ? " → " + s.cartes.join(", ") : "") + (robot ? " · " + robot + " case(s) " + SANTE6_ROBOT : ""));
  return { enregistre: true, robot: robot };
}
/* diagnostic de cet animal interrompu depuis moins de sante.v6.reprise_h heures (pour reprendre d'un autre téléphone) */
function sante6SessionReprise_(numero) {
  var L = sante6Lignes_(SANTE6_ONGLETS.TRACES, 13, 400), dernier = {}, ordre = [];
  L.v.forEach(function (r, i) { var id = String(r[1] || ""); if (!id || !sante6MemeAnimal_(sante6SansApo_(r[3]), numero)) return; if (!dernier[id]) ordre.push(id); dernier[id] = { r: r, i: i }; });
  var h = Number(sante6Reglages_()["sante.v6.reprise_h"]) || 24, lim = Date.now() - h * 3600000;
  for (var k = ordre.length - 1; k >= 0; k--) {
    var x = dernier[ordre[k]], r = x.r, q = sante6Date_(r[0]);
    if (!q || q.getTime() < lim) continue;
    if (String(r[6]) !== "en_cours") return null;     // le dernier diagnostic de l'animal est fini ou abandonné
    var j = L.sh.getRange(L.d0 + x.i, 14, 1, 2).getValues()[0], etapes = sante6Json_(j[0], []);
    return { id: ordre[k], v: 1, paquet: String(r[12] || ""), debut: etapes.length && etapes[0].t ? etapes[0].t : sante6Iso_(q), maj: sante6Iso_(q), mode: String(r[5] || "A"),
      animal: { numero: sante6SansApo_(r[3]), categorie: String(r[4] || "") }, pile: String(r[7] || "").split(" › ").filter(String), case: String(r[8] || ""),
      etapes: etapes, mesures: sante6Json_(j[1], {}), cartes: String(r[10] || "").split(" ; ").filter(String), statut: "en_cours", par: String(r[2] || "") };
  }
  return null;
}
function sante6ArbresDiagnostic_(id) {
  if (!id) return "";
  var L = sante6Lignes_(SANTE6_ONGLETS.TRACES, 8, 600);
  for (var i = L.v.length - 1; i >= 0; i--) if (String(L.v[i][1]) === String(id)) return String(L.v[i][7] || "");
  return "";
}

/* =====================================================================
   VALIDATION D'UN SOIN (FicheSoin, contrat D.11)
   1. le paquet préparé (réglages QK) ; 2. le contexte du SERVEUR : faits Horizon (ils passent avant une réponse contraire du
   téléphone), traitements réels des 14 jours, réponses de sécurité du salarié ; 3. les contrôles S-01 à S-12 sur la prescription du
   téléphone (ce qui sera donné) ; 4. le recalcul (S6.doses.prescrire) et la comparaison (écarts) ; 5. enregistrement :
   Sante6_soins, Sante_soins (v0.5), contrôles, fin du lait. En ligne, un blocage = refus (rien n'est écrit, ok:false).
   Arrivée par la file hors réseau : enregistrée + alerte rouge.
   ===================================================================== */
var SANTE6_FAITS_TELEPHONE = { poids_kg: 1, poids_source: 1, poids_date: 1, categorie: 1 };   // le poids du calcul et la catégorie choisie sont ceux du téléphone
function sante6Egal_(a, b) {
  var x = sante6OuiNon_(a), y = sante6OuiNon_(b);
  if (x !== null && y !== null) return x === y;
  var n = sante6Num_(a), m = sante6Num_(b);
  if (n !== null && m !== null) return n === m;
  return sante6Norm_(a) === sante6Norm_(b);
}
function sante6Contexte_(u, numero, p, quand, saufSoin, soins6) {
  var t = (p && p.animal) || {}, presc = (p && p.prescription) || {}, a = sante6Animal_(numero, t.categorie);
  delete a.trouve;
  var connu = sante6Copie_(a);                                          // ce que le serveur sait par ses sources
  var horizon = { poids_kg: a.poids_kg, categorie: a.categorie, gestante: a.gestante, gestation_j: a.gestation_j };
  for (var k in t) if (sante6Vide_(a[k]) && !sante6Vide_(t[k]) && k !== "trouve") a[k] = t[k];   // le téléphone complète ce que le serveur ne sait pas
  if (sante6Categorie_(t.categorie)) a.categorie = sante6Categorie_(t.categorie);                // réponse à « Quel animal ? »
  var pk = sante6Num_(presc.poids_kg !== undefined ? presc.poids_kg : t.poids_kg);
  if (pk !== null) { a.poids_kg = pk; a.poids_source = presc.poids_source || t.poids_source || a.poids_source || null; }
  /* une réponse de sécurité qui contredit une donnée connue du serveur ne compte pas (prudence : la donnée de la ferme fait foi) */
  var rs = (p && p.reponses_securite && typeof p.reponses_securite === "object") ? sante6Copie_(p.reponses_securite) : {}, contredit = [];
  Object.keys(rs).forEach(function (f) {
    var m = /^animal\.(\w+)$/.exec(f); if (!m || SANTE6_FAITS_TELEPHONE[m[1]]) return;
    var sv = connu[m[1]];
    if (sante6Vide_(sv) || sante6Vide_(rs[f]) || sante6Egal_(sv, rs[f])) return;
    contredit.push({ fait: f, telephone: rs[f], serveur: sv });
    delete rs[f];
  });
  return { ctx: { animal: a, etat: (p && p.etat && typeof p.etat === "object") ? p.etat : {}, en_cours: sante6EnCours_(numero, quand, saufSoin, soins6),
    maintenant: sante6Iso_(quand), utilisateur: sante6Utilisateur_(u), reglages: sante6ReglagesPaquet_(SANTE6_MEMO.meta), reponses_securite: rs },
    horizon: horizon, contredit: contredit };
}
/* blocages qui empêchent de valider : bloquants non levés (levée « direction » seulement pour Kevin ou la direction) + faits encore inconnus */
function sante6Bloquants_(v, ctx, P) {
  if (!v) return [];
  var dir = !!(ctx && ctx.utilisateur && ctx.utilisateur.direction), out = [];
  (v.bloquants || []).forEach(function (b) {
    if (b.levee === "direction" && dir) return;
    out.push({ regle: b.regle || "", ligne: b.ligne || "", produit: b.produit || "", message: b.message || b.texte_regle || "Traitement bloqué.", texte_regle: b.texte_regle || "", appel: b.appel || "formule", levee: b.levee || null });
  });
  var questions = {};
  ((P && P.regles) || []).forEach(function (r) { (r.demander || []).forEach(function (d) { questions[d.fait] = d.question; }); });
  (v.a_demander || []).forEach(function (f) {
    var fait = typeof f === "string" ? f : (f && f.fait) || "";
    out.push({ regle: "question", ligne: "", produit: "", message: "Question de sécurité sans réponse : " + (questions[fait] || fait) + ".", texte_regle: "", appel: "formule", levee: null, fait: fait });
  });
  return out;
}
function sante6Actives_(presc) { var o = Object.create(null); ((presc && presc.lignes) || []).forEach(function (l) { if (SANTE6_ACTIFS[l.etat]) o[l.ligne] = l; }); return o; }
/* différences entre le calcul du téléphone et celui du serveur */
function sante6Ecarts_(tel, srv, vTelTel, bloq, P, C, telAnimal, fiche) {
  var e = [], horizon = C.horizon, fr = function (x) { var s = sante6S6_(); return s ? s.outils.fr(x) : String(x); };
  if (fiche.paquet && P.version && String(fiche.paquet) !== String(P.version)) e.push({ type: "paquet", telephone: String(fiche.paquet), serveur: String(P.version), message: "paquet du téléphone : " + fiche.paquet + ", du serveur : " + P.version });
  if (horizon.poids_kg !== null && horizon.poids_kg !== undefined && tel && tel.poids_kg !== null && tel.poids_kg !== undefined && Math.abs(Number(horizon.poids_kg) - Number(tel.poids_kg)) >= 1)
    e.push({ type: "poids", telephone: tel.poids_kg, serveur: horizon.poids_kg, message: "poids utilisé " + fr(tel.poids_kg) + " kg, Horizon dit " + fr(horizon.poids_kg) + " kg" });
  if (horizon.categorie && telAnimal && sante6Categorie_(telAnimal.categorie) && sante6Categorie_(telAnimal.categorie) !== horizon.categorie)
    e.push({ type: "categorie", telephone: telAnimal.categorie, serveur: horizon.categorie, message: "catégorie choisie « " + telAnimal.categorie + " », Horizon dit « " + horizon.categorie + " »" });
  if (horizon.gestante !== null && horizon.gestante !== undefined && telAnimal && telAnimal.gestante !== null && telAnimal.gestante !== undefined && !!telAnimal.gestante !== !!horizon.gestante)
    e.push({ type: "gestation", telephone: telAnimal.gestante, serveur: horizon.gestante, message: "pleine : téléphone « " + (telAnimal.gestante ? "oui" : "non") + " », Horizon « " + (horizon.gestante ? "oui" : "non") + " »" });
  (C.contredit || []).forEach(function (x) {
    e.push({ type: "reponse", fait: x.fait, telephone: x.telephone, serveur: x.serveur, message: "réponse « " + x.fait + " = " + x.telephone + " » contredite par les données de la ferme (" + x.serveur + ") : le serveur garde " + x.serveur });
  });
  if (!srv) e.push({ type: "calcul", message: "le serveur n'a pas pu refaire le calcul" });
  else {
    if ((srv.manque || []).length) e.push({ type: "calcul", message: "le serveur demande encore : " + srv.manque.join(", ") });
    var A = sante6Actives_(tel), B = sante6Actives_(srv), id;
    for (id in A) {
      if (!B[id]) { e.push({ type: "ligne", ligne: id, message: "ligne " + id + " (" + (A[id].produit_nom || A[id].produit) + ") : pas retenue par le calcul du serveur" }); continue; }
      var a = A[id], b = B[id];
      if (a.dose_ml !== null && a.dose_ml !== undefined && b.dose_ml !== null && b.dose_ml !== undefined && Math.abs(Number(a.dose_ml) - Number(b.dose_ml)) > 0.1)
        e.push({ type: "dose", ligne: id, telephone: a.dose_ml, serveur: b.dose_ml, message: (a.produit_nom || id) + " : " + fr(a.dose_ml) + " mL sur le téléphone, " + fr(b.dose_ml) + " mL au serveur" });
      else if (a.quantite !== null && a.quantite !== undefined && b.quantite !== null && b.quantite !== undefined && Math.abs(Number(a.quantite) - Number(b.quantite)) > 0.1)
        e.push({ type: "dose", ligne: id, telephone: a.quantite, serveur: b.quantite, message: (a.produit_nom || id) + " : quantité " + fr(a.quantite) + " sur le téléphone, " + fr(b.quantite) + " au serveur" });
      if ((a.administrations || []).length !== (b.administrations || []).length)
        e.push({ type: "rythme", ligne: id, telephone: (a.administrations || []).length, serveur: (b.administrations || []).length, message: (a.produit_nom || id) + " : " + (a.administrations || []).length + " fois sur le téléphone, " + (b.administrations || []).length + " au serveur" });
    }
    for (id in B) if (!A[id]) e.push({ type: "ligne", ligne: id, message: "ligne " + id + " (" + (B[id].produit_nom || B[id].produit) + ") : retenue par le serveur, pas par le téléphone" });
    ["lait", "viande"].forEach(function (k) {
      var x = (tel && tel.fin || {})[k] || null, y = (srv.fin || {})[k] || null;
      var hx = x ? x.h : null, hy = y ? y.h : null, tx = x ? x.type : null, ty = y ? y.type : null;
      if (hx !== hy || tx !== ty) e.push({ type: "delai", quoi: k, telephone: x, serveur: y, message: "délai " + k + " : " + (x ? (x.texte || hx + " h") : "aucun") + " sur le téléphone, " + (y ? (y.texte || hy + " h") : "aucun") + " au serveur" });
    });
  }
  var vus = {};
  ((vTelTel && vTelTel.bloquants) || []).forEach(function (b) { vus[b.regle + "|" + (b.ligne || "")] = true; vus[b.regle + "|"] = true; });
  bloq.forEach(function (b) { if (b.regle !== "question" && !vus[b.regle + "|" + (b.ligne || "")] && !vus[b.regle + "|"]) e.push({ type: "blocage", regle: b.regle, ligne: b.ligne, message: "blocage pas vu par le téléphone : " + b.regle + " – " + b.message }); });
  return e;
}
/* options du recalcul : celles du téléphone si elles sont données, sinon relues dans sa prescription (2e choix, lignes retenues
   à la main, quartiers ou onglons, début, vêlage) */
function sante6Options_(p, tel, quand) {
  if (p.options && typeof p.options === "object") return sante6Copie_(p.options);
  var o = { debut: sante6Iso_(quand) }, ch = {}, aLaMain = false, gardees = [], prem = null;
  ((tel && tel.lignes) || []).forEach(function (l) {
    if (Number(l.choix) === 2 && SANTE6_ACTIFS[l.etat] && l.produit) ch[l.produit] = 2;
    if (l.etat === "hors_condition" && /non retenue/.test(String(l.raison || ""))) aLaMain = true;
    if (l.etat !== "hors_condition") gardees.push(l.ligne);
    if (l.par === "quartier" && l.nb_unites) o.quartiers = l.nb_unites;
    if (l.par === "onglon" && l.nb_unites) o.onglons = l.nb_unites;
    (l.administrations || []).forEach(function (x) { var d = sante6Date_(x.prevu); if (d && (!prem || d < prem)) prem = d; });
  });
  if (tel && sante6Date_(tel.debut)) o.debut = tel.debut; else if (prem) o.debut = sante6Iso_(prem);
  if (tel && sante6Date_(tel.velage)) o.velage = tel.velage;
  if (aLaMain) o.lignes = gardees;
  if (Object.keys(ch).length) o.choix = ch;
  return o;
}
/* contrôles prévus : ceux de la carte, sinon le réglage sante.suivi.jours_defaut */
function sante6Controles_(carte, quand) {
  var j0 = sante6Jour_(quand), l = (carte && carte.controles) || [];
  if (!l.length) l = sante6Liste_(sante6Reglages_()["sante.suivi.jours_defaut"]).map(Number).filter(function (n) { return n > 0; }).map(function (n) { return { j: n, texte: "" }; });
  return l.filter(function (c) { return Number(c.j) > 0; }).slice(0, 15).map(function (c) { return { j: Number(c.j), date: sante6PlusJours_(j0, Number(c.j)), texte: sante6Txt_(c.texte, 200) }; });
}

/* fin des délais : le plus tard du calcul du téléphone (ce qui est donné) et de celui du serveur (son paquet) ;
   « interdit » passe avant tout, puis « à compléter » (pas de date : on n'en invente pas), puis la date la plus tardive */
function sante6PlusTard_(a, b) {
  /* « attend le vêlage » passe avant une date (comme « à compléter ») : on ne libère jamais le lait avant de connaître le vêlage */
  var rang = function (f) { return !f ? 0 : f.type === "interdit" ? 4 : f.type === "a_completer" ? 3 : f.attend === "velage" ? 2.5 : f.prevue ? 2 : 1; };
  var ra = rang(a), rb = rang(b);
  if (ra !== rb) return ra > rb ? a : b;
  if (ra === 2) return (sante6Date_(a.prevue) || 0) >= (sante6Date_(b.prevue) || 0) ? a : b;
  return a || b || null;
}
function sante6DeuxDeparts_(lignes) {
  return (lignes || []).some(function (l) { return ["lait", "viande"].some(function (k) { var d = l && l.delai && l.delai[k]; return !!(d && d.et); }); });
}
/* fins recalculées avec les administrations notées (S6.doses.delais) ; arrêt : chaque ligne s'arrête à sa dernière administration */
function sante6Fins_(s, maintenant) {
  var S = sante6Noyau_(["doses"]), P = s.P, adm = s.adm.filter(function (a) { return !a.annule; }).map(function (a) { return { ligne: a.ligne, n: a.n, fait_le: a.fait_le }; });
  var tel = sante6Copie_(P.prescription), srv = P.serveur ? sante6Copie_(P.serveur) : null, iso = sante6Iso_(maintenant), A = sante6Actives_(tel);
  if (srv) srv.lignes = (srv.lignes || []).filter(function (l) { return A[l.ligne]; });   // seulement ce qui est donné
  /* P1 : le vrai vêlage est celui gardé avec le soin ; une ligne à deux départs ne prend jamais une date venue du téléphone */
  var deux = [tel, srv].some(function (x) { return x && sante6DeuxDeparts_(x.lignes); });
  if (P.velage && P.velage.date) { var vi = sante6VelageIso_(P.velage.date); tel.velage = vi; if (srv) srv.velage = vi; }
  else if (deux) { tel.velage = null; if (srv) srv.velage = null; }
  if (P.arret) { tel.arrete = true; if (srv) srv.arrete = true; }
  var a = S.doses.delais(tel, adm, iso) || {}, b = srv && (srv.lignes || []).length ? (S.doses.delais(srv, adm, iso) || {}) : {};
  return { lait: sante6PlusTard_(a.lait || null, b.lait || null), viande: sante6PlusTard_(a.viande || null, b.viande || null) };
}
/* administrations encore à faire : [{ligne, n, prevu, l}] (aucune après un arrêt) */
function sante6Restantes_(s) {
  if (s.P.arret || s.statut === "arrêté") return [];
  var faits = {}, out = [];
  s.adm.forEach(function (a) { if (!a.annule) faits[a.ligne + "|" + a.n] = true; });
  ((s.P.prescription || {}).lignes || []).forEach(function (l) {
    if (!SANTE6_ACTIFS[l.etat]) return;
    (l.administrations || []).forEach(function (x) { if (!faits[l.ligne + "|" + x.n]) out.push({ ligne: l.ligne, n: x.n, prevu: x.prevu, l: l }); });
  });
  out.sort(function (a, b) { return String(a.prevu).localeCompare(String(b.prevu)); });
  return out;
}
function sante6VoieDe_(s, l) {
  var vi = propreApi_(s && s.P && s.P.voies, l.ligne);
  if (!vi) return sante6VoieInfo_(l);
  /* gardé avec le soin, peut-être par une ancienne version : les voies du salarié sont revues */
  return { voies: vi.voies || [], salarie: (vi.salarie || []).filter(function (v) { return !sante6VoieFermee_(v); }), iv_seule: vi.iv_seule, fermee: vi.fermee === true };
}
/* geste réservé (pas pour un salarié) : ligne « reserve », « qui » sans salarié formé, ou injection en veine seulement */
function sante6Reserve_(l, s) {
  return l.etat === "reserve" || (Array.isArray(l.qui) && l.qui.length && l.qui.indexOf("salarie_forme") < 0) || sante6SansVoieSalarie_(sante6VoieDe_(s, l));
}
/* au robot (S-11) : oui si Horizon le dit ; inconnu → une vache en lactation est traite au robot ici (prudence) */
function sante6AuRobot_(a) {
  a = a || {};
  if (a.au_robot === true || a.au_robot === false) return a.au_robot;
  return sante6Categorie_(a.categorie) === "vache" && a.tarie !== true;
}
function sante6FinTexte_(f) {
  if (!f) return "";
  if (f.type === "interdit") return "jamais";
  if (f.type === "a_completer") return "à compléter (" + sante6Formule_() + ")";
  if (f.attend === "velage") return "au vrai vêlage : " + (f.texte || "");
  var d = sante6Date_(f.prevue);
  return d ? Utilities.formatDate(d, sante6Tz_(), "dd/MM/yyyy HH:mm") : (f.texte || "");
}
/* la consigne d'appel d'un blocage : la formule du paquet, ou l'appel direct (les deux exceptions du paquet) */
function sante6Consigne_(bloq) {
  if ((bloq || []).some(function (b) { return b.appel === "direct"; })) return "Appeler le vétérinaire tout de suite.";
  return sante6Majuscule_(sante6Formule_()) + ".";
}
/* doses des gestes réservés, calculées pour la direction : le salarié qui prépare ne voit pas la dose (choix G3), Kevin ou Xavier
   qui viennent faire le geste la retrouvent dans « à continuer » */
function sante6DosesDirection_(S, P, code, ctx, options, tel, faits) {
  var cachees = ((tel && tel.lignes) || []).filter(function (l) { return l.etat === "reserve" && sante6Vide_(l.dose_ml) && sante6Vide_(l.quantite); });
  if (!cachees.length) return null;
  var ids = {}; cachees.forEach(function (l) { ids[l.ligne] = true; });
  try {
    var c = sante6Copie_(ctx); c.utilisateur = { prenom: "", role: "kevin", direction: true, forme: { injection: true, intramammaire: true, voie_orale: true } };
    /* brut : seules les lignes cachées sont calculées, sans refaire le choix (sinon la direction lirait la dose d'un autre produit) */
    var opts = sante6Copie_(options) || {}; opts.brut = true; opts.lignes = Object.keys(ids); delete opts.stock;
    c.reponses_securite = c.reponses_securite || {};
    for (var f in (faits || {})) c.reponses_securite[f] = faits[f];
    var pd = S.doses.prescrire(P, code, c, opts), o = {};
    (pd.lignes || []).forEach(function (l) {
      if (ids[l.ligne] && (l.etat === "ok" || l.etat === "reserve")) o[l.ligne] = { dose_ml: l.dose_ml, dose_ml_max: l.dose_ml_max, dose_texte: l.dose_texte, quantite: l.quantite, unite: l.unite, points: l.points || null, detail: l.detail || "" };
    });
    return Object.keys(o).length ? o : null;
  } catch (e) { return null; }
}
/* voies des lignes de la carte qui en ont plusieurs ou une injection en veine (gardées avec le soin pour les administrations) */
function sante6VoiesCarte_(carte) {
  var o = {};
  ((carte && carte.lignes) || []).forEach(function (l) {
    var vi = sante6VoieInfo_(l);
    if (vi.voies.length > 1 || vi.voies.some(sante6EstIV_) || sante6SansVoieSalarie_(vi)) o[l.id] = vi;
  });
  return Object.keys(o).length ? o : null;
}

/* santé v7 : une prescription pèse jusqu'à 26 000 caractères et elle est gardée deux fois ; au-delà de 49 000 la cellule serait
   perdue en entier. On garde ce qui se donne, et du reste le strict nécessaire. */
function sante6Alleger_(presc) {
  if (!presc) return presc;
  var o = sante6Copie_(presc);
  o.lignes = (o.lignes || []).map(function (l) {
    return l.etat === "hors_condition" ? { ligne: l.ligne, produit: l.produit || null, produit_nom: l.produit_nom || "", etat: l.etat, raison: sante6Txt_(l.raison, 120), choix: l.choix } : l;
  });
  var c = o.choix_v7;
  if (c) o.choix_v7 = { besoins: (c.besoins || []).map(function (b) {
    return { id: b.id, etat: b.etat, retenu: b.retenu, produit: b.produit, ecartes: (b.ecartes || []).map(function (e) { return { produit: e.produit, code: e.code }; }) };
  }), lignes: c.lignes, bloque: c.bloque };
  return o;
}
/* dernier filet, si c'est encore trop long : on retire d'abord la copie inutile du serveur, jamais une ligne donnée par le téléphone */
function sante6Tasser_(P) {
  var trop = function () { return JSON.stringify(P).length > 47000; };
  var actives = sante6Actives_(P.prescription);
  var pas = [
    function () { if (P.serveur) { P.serveur.lignes = (P.serveur.lignes || []).filter(function (l) { return actives[l.ligne]; }); delete P.serveur.choix_v7; delete P.serveur.consignes; } },
    function () { P.prescription.lignes = (P.prescription.lignes || []).filter(function (l) { return l.etat !== "hors_condition"; }); delete P.prescription.choix_v7; },
    function () { [P.prescription, P.serveur].forEach(function (x) { ((x && x.lignes) || []).forEach(function (l) { ["detail", "texte_source", "condition", "voie_texte", "points_max"].forEach(function (k) { delete l[k]; }); }); }); },
    function () { P.prescription.consignes = []; P.prescription.avertissements = []; P.prescription.anomalies = []; }
  ];
  for (var i = 0; i < pas.length && trop(); i++) pas[i]();
}
/* choix du téléphone (un produit par besoin) : {besoin: choix} des lignes données */
function sante6ChoixDonnes_(S, P, code, tel) {
  var o = [];
  ((tel && tel.lignes) || []).forEach(function (l) {
    if (!SANTE6_ACTIFS[l.etat]) return;
    var x = S.choix.choixDeLigne(P, l.ligne);
    if (x && x.carte === code) o.push({ ligne: l, besoin: x.besoin, choix: x.choix });
  });
  return o;
}
function sante6Forces_(donnes) { var f = {}; donnes.forEach(function (d) { f[d.besoin.id] = d.choix.id; }); return f; }
/* le serveur refait le choix : ce que la prescription du téléphone ne peut pas contenir → [{regle: "CHOIX" | "question", …}].
   Le stock est laissé de côté (à zéro chez le serveur, le produit est peut-être en main : simple écart) ; le périmé est jugé par verifier. */
function sante6RefaireChoix_(S, P, code, tel, ctx, options) {
  var donnes = sante6ChoixDonnes_(S, P, code, tel);
  if (!donnes.length) return [];
  var o = sante6Copie_(options) || {};
  delete o.stock; delete o.lignes; delete o.brut;
  o.force = sante6Forces_(donnes);
  var R = S.choix.choisir(P, code, ctx, null, o), out = [];
  if (!R || !R.v7) return [];
  donnes.forEach(function (d) {
    var b = R.besoins.filter(function (x) { return x.id === d.besoin.id; })[0], message = "", fait = null, regle = "CHOIX";
    if (!b) return;
    var ecarte = b.ecartes.filter(function (e) { return e.choix === d.choix.id; })[0];
    if (b.retenu === d.choix.id) {
      if (b.etat === "retenu" && b.lignes.indexOf(d.ligne.ligne) < 0) message = "Cette ligne ne convient pas à cet animal : " + (d.ligne.produit_nom || d.ligne.produit) + ".";
    } else if (ecarte) message = (ecarte.produit_nom || d.ligne.produit_nom || "Ce produit") + " : " + ecarte.raison;
    else if (b.etat === "question") {
      var q = R.questions.filter(function (x) { return x.besoin === b.id; })[0];
      regle = "question"; fait = q ? q.fait : null; message = "Question de sécurité sans réponse : " + (q ? q.question : b.titre) + ".";
    } else if (b.etat !== "retenu" && b.etat !== "appeler_avant") message = (b.appel && b.appel.texte) || sante6Majuscule_(sante6Formule_()) + ".";
    if (message) out.push({ regle: regle, code: ecarte ? ecarte.code : b.etat, ligne: d.ligne.ligne, produit: d.ligne.produit || d.choix.produit || "", message: message, texte_regle: "", appel: "formule", levee: null, fait: fait });
  });
  return out;
}
function mod_sante_v6_valider_(u, p) {
  sante6Verifier_(u);
  var S = sante6Noyau_(["doses", "controles"]);
  p = p || {};
  var id = sante6Id_(p.id);
  if (!id) throw new Error("Soin sans identifiant.");
  var deja = sante6SoinTrouver_(id);
  if (deja) return sante6ReponseValidation_(deja, true, u);           // validation rejouée : une seule ligne
  var numero = sante6Numero_((p.animal || {}).numero || (p.prescription || {}).animal);
  if (!numero) throw new Error("Numéro de l'animal manquant.");
  var maint = new Date(), valideLe = sante6Date_(p.valide_le) || maint;
  if (valideLe.getTime() > maint.getTime() + 10 * 60000) valideLe = maint;   // horloge du téléphone en avance
  var horsReseau = p.hors_reseau === true || sante6Attente_(p, p.valide_le) > SANTE6_RETARD_FILE_MIN;
  var P = sante6PaquetPrepare_(), codeCarte = String(p.carte || (p.prescription || {}).carte || ""), carte = propreApi_(P.cartes, codeCarte) || null;
  SANTE6_MEMO.formule = P.formule_appel || SANTE6_FORMULE;
  if (!carte && !horsReseau) throw new Error("Carte « " + sante6Txt_(codeCarte, 20) + " » inconnue du serveur : mets l'appli à jour, puis recommence. En attendant : " + sante6Formule_() + ".");
  var C = sante6Contexte_(u, numero, p, valideLe, id), ctx = C.ctx;
  var tel = p.prescription && Array.isArray(p.prescription.lignes) ? p.prescription : null;
  var options = sante6Options_(p, tel, valideLe), srv = null, vSrv = null, errCalc = "", v7 = !!(carte && carte.besoins && carte.besoins.length), stock = null;
  delete options.brut; delete options.stock;                                     // jamais repris d'un téléphone
  if (v7) {
    if (!(p.options && typeof p.options === "object")) delete options.lignes;    // vieil écran : la liste ne limite pas le choix
    try { stock = sante6Stock_(); } catch (e0) { sante6Journal_(u, "santé v6", "stock illisible à la validation : " + sante6Txt_(e0.message || e0, 200)); }
  }
  if (carte && sante6DeuxDeparts_(carte.lignes)) delete options.velage;          // P1 : le vêlage se note après, jamais à la validation
  if (carte) {
    var calc = sante6Copie_(options); if (stock) calc.stock = stock;
    try { srv = S.doses.prescrire(P, codeCarte, ctx, calc); } catch (e) { errCalc = String(e.message || e); }
    if (srv) { try { vSrv = S.controles.evaluer(P, srv, ctx); } catch (e2) { errCalc = String(e2.message || e2); } }
  }
  if (!tel) tel = srv;
  if (!tel) throw new Error("Le serveur n'a pas pu calculer ce soin" + (errCalc ? " (" + errCalc + ")" : "") + ". " + sante6Majuscule_(sante6Formule_()) + ".");
  /* sécurité : la prescription du téléphone (ce qui sera donné), avec les faits et les traitements connus du serveur */
  var vTel = tel === srv ? vSrv : null;
  if (!vTel) { try { vTel = S.controles.evaluer(P, tel, ctx); } catch (e3) { vTel = { ok: false, bloquants: [{ regle: "serveur", message: "Contrôle de sécurité impossible au serveur : " + (e3.message || e3), appel: "formule" }], a_demander: [] }; } }
  var bloq = sante6Bloquants_(vTel, ctx, P), voies = sante6VoiesCarte_(carte);
  /* décision de Kevin du 20/12 : jamais la veine pour un salarié (filet du serveur, quel que soit le paquet) : ligne sans autre voie
     permise, ou voie en veine choisie (ou mise d'office) par le téléphone */
  if (!ctx.utilisateur.direction) (tel.lignes || []).forEach(function (l) {
    var vi = (voies || {})[l.ligne] || sante6VoieInfo_(l), voieTel = l.voie_choisie || l.voie;
    if (SANTE6_ACTIFS[l.etat] && (sante6SansVoieSalarie_(vi) || sante6VoieFermee_(voieTel)) && !bloq.some(function (b) { return b.ligne === l.ligne && b.regle === "IV"; }))
      bloq.push({ regle: "IV", ligne: l.ligne, produit: l.produit || "", message: sante6RefusVoie_(vi, voieTel, l.produit_nom || l.produit), texte_regle: "", appel: "formule", levee: "direction" });
  });
  /* lignes incomplètes pour un salarié : marquées, pas vérifiées, ou TOUTES si la carte elle-même est à compléter (S6.C.ligneIncomplete) */
  var incompletes = ((carte && carte.lignes) || []).filter(function (l) { return S.C.ligneIncomplete(l, carte); }).map(function (l) { return l.id; });
  /* un salarié ne donne pas une ligne incomplète, même si un vieux téléphone l'envoie ouverte */
  if (!ctx.utilisateur.direction) (tel.lignes || []).forEach(function (l) {
    if (SANTE6_ACTIFS[l.etat] && incompletes.indexOf(l.ligne) >= 0 && !bloq.some(function (b) { return b.regle === "A_COMPLETER" && (!b.ligne || b.ligne === l.ligne); }))
      bloq.push({ regle: "A_COMPLETER", ligne: l.ligne, produit: l.produit || "", message: "Carte incomplète : pas de dose pour " + (l.produit_nom || l.produit) + ".", texte_regle: "", appel: "formule", levee: "direction" });
  });
  if (!carte) bloq.push({ regle: "carte", ligne: "", produit: "", message: "Carte « " + codeCarte + " » inconnue du serveur.", texte_regle: "", appel: "formule", levee: null });
  /* santé v7 : un seul produit par besoin, jamais d'anti-inflammatoire sans l'antibiotique, rien de périmé. Écran d'avant la 0.7.4
     (ancien paquet, sans choix du produit) : le geste est accepté comme avant, les points sont notés ; seul le périmé bloque. */
  var ancien = v7 && !tel.choix_v7 && !!p.paquet && String(p.paquet) !== String(P.version), notes = [];
  if (v7) {
    var points = [];
    try {
      points = S.choix.verifier(P, codeCarte, tel, ctx, stock).map(function (x) {
        return { regle: "CHOIX", code: x.code, ligne: x.ligne, produit: x.produit || "", message: x.message, texte_regle: "", appel: "formule", levee: null };
      });
      if (!ancien) sante6RefaireChoix_(S, P, codeCarte, tel, ctx, options).forEach(function (x) {
        if (!points.some(function (y) { return y.ligne === x.ligne && y.regle === x.regle; })) points.push(x);
      });
    } catch (e7) {                                                               // en ligne : refus ; venu de la file : enregistré avec alerte
      bloq.push({ regle: "serveur", ligne: "", produit: "", message: "Contrôle du choix du produit impossible au serveur : " + (e7.message || e7), texte_regle: "", appel: "formule", levee: null });
    }
    points.forEach(function (x) {
      if (ancien && x.code !== "PERIME") notes.push({ type: "ancien_telephone", code: x.code, ligne: x.ligne, message: "ancien écran : " + x.message });
      else if (!bloq.some(function (y) { return y.regle === x.regle && y.ligne === x.ligne && y.message === x.message; })) bloq.push(x);
    });
  }
  var ecarts = sante6Ecarts_(tel, srv, p.verdict || null, bloq, P, C, p.animal || null, p).concat(notes);
  if (bloq.length && !horsReseau) {
    /* REFUS : rien n'est écrit, l'appel n'est pas marqué « fait » par le socle (le même soin pourra être revalidé) */
    var vieux = v7 && !tel.choix_v7 && bloq.some(function (b) { return b.regle === "question" || b.regle === "CHOIX"; });
    var err = new Error("Pas ce traitement. " + bloq.map(function (b) { return b.message; }).join(" ") + " " + sante6Consigne_(bloq) + (vieux ? " Ferme l'appli et rouvre-la pour la mettre à jour." : ""));
    err.donnees = { refuse: true, id: id, bloquants: bloq, formule_appel: sante6Formule_(),
      ecarts: ctx.utilisateur.direction ? ecarts : sante6EcartsSalarie_(ecarts, sante6Cachees_({ P: { prescription: tel, serveur: srv, voies: voies, incompletes: incompletes } })) };
    throw err;
  }
  var controles = sante6Controles_(carte, valideLe), a = ctx.animal;
  var s = { id: id, cree_le: sante6Iso_(maint), prenom: u.prenom, animal: numero, categorie: a.categorie || "", carte: codeCarte, diagnostic: sante6Txt_(p.diagnostic, 80),
    poids_kg: sante6Num_(tel.poids_kg), poids_source: tel.poids_source || a.poids_source || "", statut: "en cours", definitifs: false,
    paquet: String(P.version || "") + (p.paquet && String(p.paquet) !== String(P.version) ? " (tél. " + sante6Txt_(p.paquet, 40) + ")" : ""), hors_reseau: horsReseau,
    ecarts: ecarts.map(function (x) { return x.message; }).join(" ; "),
    P: { prescription: tel, serveur: srv && srv !== tel ? srv : null, options: options, carte_nom: carte ? carte.nom || "" : "", appareil: carte ? carte.appareil || "" : "",
      animal: { numero: numero, categorie: a.categorie, au_robot: a.au_robot, tarie: a.tarie, gestante: a.gestante, gestation_j: a.gestation_j, poids_kg: a.poids_kg, poids_source: a.poids_source },
      controles: controles, valide_le: sante6Iso_(valideLe), valide_par: u.prenom, fiche_valide_par: sante6Txt_(p.valide_par, 40), appel: p.appel || null, arret: null, fin: null,
      doses_direction: carte ? sante6DosesDirection_(S, P, codeCarte, ctx, options, tel, ((tel.choix_v7 || (srv && srv.choix_v7) || {}).faits)) : null, voies: voies, incompletes: incompletes },
    S: { reponses_securite: ctx.reponses_securite, reponses_telephone: p.reponses_securite || {}, etat: ctx.etat, telephone: p.verdict || null, serveur: vTel, recalcul: vSrv && vSrv !== vTel ? vSrv : null,
      bloquants: bloq, ecarts: ecarts, en_cours: ctx.en_cours.slice(0, 30) },
    adm: [] };
  if (v7) { s.P.prescription = sante6Alleger_(s.P.prescription); s.P.serveur = sante6Alleger_(s.P.serveur); sante6Tasser_(s.P); }
  s.P.fin = sante6Fins_(s, maint);
  sante6SoinEcrire_(s);
  sante6SoinV05_(s, carte, valideLe);
  if (v7 && stock && !ancien) { try { sante6CureCourte_(S, P, codeCarte, u, numero, tel, ctx, options, stock); } catch (e6) { sante6Journal_(u, "santé v6", "cure courte non signalée : " + sante6Txt_(e6.message || e6, 120)); } }
  var alerte = false;
  if (bloq.length) {   // hors réseau : le soin est peut-être déjà fait → enregistré, et la direction est prévenue tout de suite
    try {
      alerteApi_({ niveau: "rouge", pour: sante6PourDirection_(), module: "sante", id: "s6_bloque_" + id, lien: "sante?soin6=" + id,
        texte: numero + " : soin " + codeCarte + " validé hors réseau par " + u.prenom + " que le serveur aurait bloqué : " + bloq.map(function (b) { return b.message; }).join(" ") + " Vérifier tout de suite." });
      alerte = true;
    } catch (e4) { sante6Journal_(u, "santé v6", "alerte impossible : " + e4.message); }
  }
  var reserves = (tel.lignes || []).filter(function (l) { return SANTE6_ACTIFS[l.etat] && sante6Reserve_(l, s) && (l.administrations || []).length; });
  if (reserves.length && !sante6Direction_(u) && typeof messageApi_ === "function") {   // « Préparer et prévenir » : le geste réservé attend Kevin ou Xavier
    try {
      sante6Liste_(sante6PourDirection_()).forEach(function (q) {
        messageApi_(u.prenom, q, numero + " : soin " + codeCarte + " préparé par " + u.prenom + ". Geste réservé à faire : " + reserves.map(function (l) { return l.produit_nom || l.produit; }).join(", ") + ".", "sante?soin6=" + id, "sante", { heures: false });
      });
    } catch (e5) { /* prénom inconnu */ }
  }
  sante6Journal_(u, "santé v6", "soin " + numero + " : " + codeCarte + (horsReseau ? " (hors réseau)" : "") + (ecarts.length ? " · " + ecarts.length + " écart(s)" : "") + (bloq.length ? " · BLOCAGE serveur" : ""));
  var r = sante6ReponseValidation_(s, false, u);
  r.alerte = alerte;
  return r;
}
/* pas assez en stock pour tout le traitement : un seul message à la pharmacie pour ce soin */
function sante6CureCourte_(S, P, code, u, numero, tel, ctx, options, stock) {
  var donnes = sante6ChoixDonnes_(S, P, code, tel);
  if (!donnes.length) return;
  var o = sante6Copie_(options) || {}; delete o.lignes; o.force = sante6Forces_(donnes);
  var R = S.choix.choisir(P, code, ctx, stock, o), noms = [];
  ((R && R.besoins) || []).forEach(function (b) {
    if (b.retenu === o.force[b.id] && b.alertes.some(function (x) { return x.code === "cure_courte"; })) noms.push(b.produit_nom || b.produit);
  });
  if (noms.length) pharmaMessageStock_(u, numero + " : pas assez de " + noms.join(", ") + " pour tout le traitement. En commander.", "sante");
}
/* ligne incomplète (à compléter, ou pas vérifiée sur le PDF) : aucun chiffre pour un salarié, même si Kevin l'a validée */
function sante6Incomplete_(l, s) {
  return l.etat === "a_completer" || /non vérifiée/.test(String(l.raison || "")) || (((s && s.P) || {}).incompletes || []).indexOf(l.ligne) >= 0;
}
/* lignes dont un salarié ne doit lire ni dose, ni rythme, ni délai → {id: true} */
function sante6Cachees_(s) {
  var o = {}, visible = !!sante6Reglages_()["sante.v6.dose_reservee_visible"], P = s.P || {};
  (P.incompletes || []).forEach(function (id) { o[id] = true; });
  [P.prescription, P.serveur].forEach(function (x) { ((x && x.lignes) || []).forEach(function (l) { if (sante6Incomplete_(l, s) || (!visible && sante6Reserve_(l, s))) o[l.ligne] = true; }); });
  return o;
}
/* fin d'un délai pour un salarié : la DATE reste (il doit jeter le lait), pas la durée ni la phrase de l'ordonnance d'une ligne cachée */
function sante6FinSalarie_(f, cachees) {
  if (!f || !cachees[f.ligne]) return f || null;
  var o = sante6Copie_(f); o.h = null; o.cite = ""; if ("regle" in o) o.regle = "";
  if (!o.prevue && o.type !== "interdit") o.texte = o.attend === "velage" ? "attend le vêlage" : "à compléter (" + sante6Formule_() + ")";
  return o;
}
function sante6FinsSalarie_(fin, cachees) { return { lait: sante6FinSalarie_((fin || {}).lait, cachees), viande: sante6FinSalarie_((fin || {}).viande, cachees) }; }
/* fins rendues à la personne qui note, arrête ou valide */
function sante6FinReponse_(s, u) { return !s.P.fin ? null : sante6Direction_(u) ? s.P.fin : sante6FinsSalarie_(s.P.fin, sante6Cachees_(s)); }
/* prescription et écarts tels qu'un salarié peut les lire */
function sante6PrescriptionSalarie_(presc, cachees) {
  var o = sante6Copie_(presc);
  o.lignes = (o.lignes || []).map(function (l) { return cachees[l.ligne] ? { ligne: l.ligne, produit: l.produit || null, produit_nom: l.produit_nom || "", etat: l.etat, reserve: !!l.reserve } : l; });
  o.fin = sante6FinsSalarie_(o.fin, cachees);
  delete o.anomalies; delete o.avertissements;
  if (Object.keys(cachees).length) delete o.consignes;
  return o;
}
function sante6EcartsSalarie_(ecarts, cachees) {
  var reste = Object.keys(cachees).length > 0;
  return (ecarts || []).map(function (e) {
    if (e.ligne && cachees[e.ligne] && e.type !== "blocage") return { type: e.type, ligne: e.ligne, message: "ligne " + e.ligne + " : calcul différent au serveur. " + sante6Majuscule_(sante6Formule_()) + "." };
    if (e.type === "delai" && reste) return { type: e.type, quoi: e.quoi, message: "délai " + e.quoi + " : différent au serveur. " + sante6Majuscule_(sante6Formule_()) + "." };
    return e;
  });
}
function sante6ReponseValidation_(s, deja, u) {
  sante6SoinCharger_(s);
  var r = { enregistre: true, id: s.id, bloquants: (s.S && s.S.bloquants) || [], ecarts: (s.S && s.S.ecarts) || [], controles: (s.P && s.P.controles) || [],
    fin: (s.P && s.P.fin) || { lait: null, viande: null }, hors_reseau: !!s.hors_reseau, reste: sante6Restantes_(s).length };
  if (s.P && s.P.serveur) r.prescription_serveur = s.P.serveur;
  if (!sante6Direction_(u)) {
    var cachees = sante6Cachees_(s);
    r.ecarts = sante6EcartsSalarie_(r.ecarts, cachees); r.fin = sante6FinsSalarie_(r.fin, cachees);
    /* rien à faire de complet dans ce soin : pas de phrase libre non plus dans les contrôles (les jours restent) */
    if (((s.P && s.P.prescription && s.P.prescription.lignes) || []).every(function (l) { return !SANTE6_ACTIFS[l.etat] || sante6Incomplete_(l, s); }) && ((s.P && s.P.incompletes) || []).length)
      r.controles = r.controles.map(function (c) { return { j: c.j, date: c.date, texte: "" }; });
    if (r.prescription_serveur) r.prescription_serveur = sante6PrescriptionSalarie_(r.prescription_serveur, cachees);
  }
  if (deja) r.deja = true;
  return r;
}
/* le soin v6 est aussi écrit dans Sante_soins (v0.5) : « À revoir », contrôles, vérification Horizon, efficacité continuent */
function sante6SoinV05_(s, carte, quand) {
  if (typeof santeSoinEcrire_ !== "function") return;
  var act = ((s.P.prescription || {}).lignes || []).filter(function (l) { return SANTE6_ACTIFS[l.etat]; });
  var noms = act.map(function (l) { return l.produit_nom || l.produit; }).filter(String);
  try {
    santeSoinEcrire_({ id: s.id, cree_le: s.cree_le, prenom: s.prenom, date: sante6Jour_(quand), animal: s.animal, categorie: s.categorie, probleme: s.carte,
      probleme_nom: s.P.carte_nom, fiche: s.carte, fiche_titre: s.P.carte_nom, etapes: "", signes: "", hypothese: "", niveau: "",
      produits_proposes: noms, produit_donne: noms[0] || "", dose: act.map(function (l) { return (l.produit_nom || l.produit) + " : " + (l.dose_texte || l.rythme_texte || ""); }).join(" ; "),
      delai_lait: sante6FinTexte_((s.P.fin || {}).lait), controles: (s.P.controles || []).map(function (c) { return { j: c.j, date: c.date }; }),
      saisi_horizon: noms.length ? "non" : "rien à saisir", statut: "en cours", chemin: sante6ArbresDiagnostic_(s.diagnostic), base_version: s.paquet, v6: true });
    delete SANTE6_MEMO.v05;
  } catch (e) { /* onglet v0.5 : pas bloquant pour le soin v6 */ }
}
/* mise à jour du soin v0.5 (seulement si quelque chose change : une écriture de moins à chaque administration) */
function sante6SoinV05Maj_(id, champs) {
  if (typeof santeSoinEcrire_ !== "function") return;
  try {
    var o = sante6SoinV05Trouver_(id), change = false;
    if (!o) return;
    for (var k in champs) if (String(o[k]) !== String(champs[k])) { o[k] = champs[k]; change = true; }
    if (change) { santeSoinEcrire_(o); delete SANTE6_MEMO.v05; }
  } catch (e) { /* pas bloquant */ }
}

/* =====================================================================
   ADMINISTRATION (« Fait ») : registre, stock, fin des délais recalculée
   ===================================================================== */
function sante6OrdonnanceTexte_(produit, carte) {
  var t = produit && produit.ordonnance ? String(produit.ordonnance.texte || "") : "";
  var L = sante6Lignes_(SANTE6_ONGLETS.ORDONNANCES, 8, 500), lien = "";
  for (var i = L.v.length - 1; i >= 0 && !lien; i--) {
    var r = L.v[i], f = String(r[5] || "");
    if (!f || /refus/i.test(String(r[7] || ""))) continue;
    if (String(r[3]) === String(carte) || (produit && String(r[4]) === String(produit.id))) lien = /^[\w-]{20,}$/.test(f) ? "https://drive.google.com/file/d/" + f + "/view" : f;
  }
  return sante6Txt_(t + (lien ? (t ? " – " : "") + "photo : " + lien : ""), 500);
}
/* sortie du stock : la quantité DONNÉE, dans son unité (mL, seringue…) ; la pharmacie la convertit avec ses propres unités
   (pharmaSortieSoin_ : même réf rejouée = une seule sortie ; ligne Horizon déjà comptée = pas recomptée ; quantité ou unité
   inconnue = ligne « à vérifier » ; alerte sous le stock minimum une fois, au passage du seuil). */
function sante6Destocker_(u, s, l, n, quantite, unite, quand) {
  var ref = "soin:" + s.id + ":" + l.ligne + ":" + n;
  if (typeof pharmaSortieSoin_ !== "function") return { ref: ref, sorti: false, raison: "pharmacie pas encore à jour" };
  var r, prod = null, choix = null;
  try { prod = sante6Produits_()[l.produit] || null; } catch (e0) { prod = null; }
  try { var x = sante6Noyau_(["choix"]).choix.choixDeLigne(sante6PaquetPrepare_(), l.ligne); choix = x && x.choix; } catch (e1) { choix = null; }
  if (choix && choix.suivi_stock === false) return { ref: ref, sorti: false, sans_suivi: true, raison: "" };   // produit dont on ne suit pas le stock
  var ps = (prod && prod.stock) || {};
  try {
    r = pharmaSortieSoin_(u, { ref: ref, produit_id: l.produit || "", produit_nom: l.produit_nom || "", quantite: quantite, unite: unite || "", date: sante6Jour_(quand),
      quand: sante6Iso_(quand), animal: s.animal, soin: s.id, conditionnement: (prod && prod.conditionnement) || null, meme_unite: ps.meme_unite === true,
      a_finir: !!prod && prod.statut === "a_finir", base_id: ps.base_id || "" }) || {};
  } catch (e) { return { ref: ref, sorti: false, raison: "pharmacie : " + sante6Txt_(e.message || e, 120) }; }
  return { ref: ref, sorti: !!(r.decompte || r.deja_horizon), deja_horizon: !!r.deja_horizon, a_verifier: !!r.a_verifier, quantite: r.quantite === undefined ? null : r.quantite,
    unite: r.unite || "", stock: r.stock === undefined ? null : r.stock, sous_seuil: !!r.sous_seuil, raison: sante6Txt_(r.raison || "", 120) };
}
function mod_sante_v6_administration_(u, p) {
  sante6Verifier_(u);
  sante6Noyau_(["doses"]);
  p = p || {};
  var s = sante6SoinTrouver_(p.soin);
  if (!s) throw new Error("Soin introuvable : " + sante6Txt_(p.soin, 40) + ".");
  var aid = sante6Id_(p.id);
  if (!aid) throw new Error("Administration sans identifiant.");
  var maint = new Date(), deja = s.adm.filter(function (a) { return a.id === aid; })[0];
  if (deja) return { enregistre: true, deja: true, id: aid, fin: sante6FinReponse_(s, u), reste: sante6Restantes_(s).length, stock: deja.stock || null, definitifs: s.definitifs };
  var l = (((s.P.prescription || {}).lignes) || []).filter(function (x) { return x.ligne === String(p.ligne); })[0];
  if (!l || !SANTE6_ACTIFS[l.etat]) throw new Error("Ligne « " + sante6Txt_(p.ligne, 30) + " » pas prévue dans ce soin.");
  var n = Math.round(Number(p.n)), prevues = (l.administrations || []).length || Number(l.nb) || 1;
  if (!(n >= 1 && n <= Math.max(prevues, Number(l.nb_max) || 0))) throw new Error("Administration n° " + sante6Txt_(p.n, 4) + " pas prévue (" + prevues + " en tout).");
  var dir = sante6Direction_(u), nomP = l.produit_nom || l.produit, vi = sante6VoieDe_(s, l), choisie = sante6Txt_(p.voie, 20).trim();
  if (choisie && vi.voies.length && !vi.voies.some(function (v) { return sante6Norm_(v) === sante6Norm_(choisie); }))
    throw new Error("Voie « " + choisie + " » pas prévue pour " + nomP + " (" + vi.voies.join(" ou ") + ").");
  /* hors réseau : le geste est fait ; ce qui serait refusé en ligne est noté au registre avec une alerte rouge */
  var horsReseau = p.hors_reseau === true || sante6Attente_(p, p.fait_le) > SANTE6_RETARD_FILE_MIN, alertes = [];
  var refuser = function (message, note) { if (!horsReseau) throw new Error(message); alertes.push(note); };
  if (s.statut === "arrêté" || s.P.arret) refuser("Ce traitement a été arrêté" + (s.P.arret ? " par " + s.P.arret.par : "") + " : ne pas continuer. " + sante6Majuscule_(sante6Formule_()) + ".",
    "administration notée hors réseau après l'arrêt du traitement");
  var autre = s.adm.filter(function (a) { return !a.annule && a.ligne === l.ligne && a.n === n; })[0];
  if (autre) refuser("Déjà notée : " + nomP + " n° " + n + " par " + autre.par + " à " + sante6Heure_(autre.fait_le) + ".",
    "n° " + n + " noté DEUX FOIS (déjà par " + autre.par + " à " + sante6Heure_(autre.fait_le) + ")");
  var faitLe = sante6Date_(p.fait_le) || maint;
  if (faitLe.getTime() > maint.getTime() + 10 * 60000) faitLe = maint;
  /* produit entièrement périmé à la date du geste */
  var perime = null;
  try { var st = l.produit ? sante6Stock_().produits[l.produit] : null; if (st && st.perime_le && st.perime_le < sante6Jour_(faitLe)) perime = st.perime_le; } catch (e0) { perime = null; }
  if (perime) { var pf = perime.split("-").reverse().join("/"); refuser("Périmé le " + pf + " : ne pas le donner. " + sante6Majuscule_(sante6Formule_()) + ".", "produit PÉRIMÉ (le " + pf + ") noté comme donné"); }
  /* « Fait » touché deux fois : la prise d'un autre jour, ou juste après celle d'avant, n'est pas notée (S6.doses.tropTot, même règle
     qu'au téléphone). L'écran envoie « prevu » avec chaque « Fait » ; sans lui, Kevin ou Xavier saisissent après coup : permis. */
  var tot = !dir || p.prevu ? S6.doses.tropTot(l, n, s.adm, sante6Iso_(faitLe)) : null;
  if (tot) refuser(tot.texte + " Rien n'est noté.", "n° " + n + " noté TROP TÔT (" + tot.texte.replace(/^Trop tôt : |\.$/g, "") + ")");
  /* décision de Kevin du 20/12 : jamais d'injection en veine par un salarié ; puis les autres gestes réservés (Kevin ou la direction) */
  if (!dir && (sante6VoieFermee_(choisie) || sante6SansVoieSalarie_(vi))) refuser(sante6RefusVoie_(vi, choisie, nomP) + " " + sante6Majuscule_(sante6Formule_()) + ".",
    sante6EstIV_(choisie) || vi.voies.some(sante6EstIV_) ? "injection en veine notée par " + u.prenom : "voie pas claire ou pas permise, notée par " + u.prenom);
  else if (!dir && sante6Reserve_(l, s)) refuser("Geste réservé à Kevin ou Xavier : " + nomP + ". " + sante6Majuscule_(sante6Formule_()) + ".",
    "geste réservé fait par " + u.prenom);
  var voie = choisie || (dir ? vi.voies.join(" ou ") : vi.salarie.join(" ou ")) || l.voie || "";
  /* S-11 : au robot, le traitement est saisi dans Horizon AVANT la 1re administration (le robot sépare le lait) */
  var saisi = p.saisi_horizon === true || p.saisi_horizon === "oui", premiere = !s.adm.some(function (a) { return !a.annule; });
  if (premiere && !saisi && sante6AuRobot_(s.P.animal)) refuser("Saisis d'abord le traitement dans Horizon (le robot sépare le lait), puis coche « Saisi dans Horizon ».",
    "1re administration notée hors réseau SANS saisie dans Horizon : vérifier que le robot sépare le lait");
  var dd = ((s.P.doses_direction || {})[l.ligne]) || {};
  var q = sante6Num_(p.quantite); if (q === null) q = sante6Num_(l.quantite); if (q === null && dir) q = sante6Num_(dd.quantite);
  if (q !== null && (q < 0 || q > 100000)) throw new Error("Quantité impossible.");
  var unite = sante6Txt_(p.unite || l.unite || dd.unite || "", 20);
  var quartiers = Array.isArray(p.quartiers) ? p.quartiers.map(function (x) { return sante6Txt_(x, 20); }).slice(0, 4) : (p.quartiers ? [sante6Txt_(p.quartiers, 40)] : []);
  var dejaSaisi = s.adm.some(function (a) { return !a.annule && a.saisi_horizon; });
  var stock = sante6Destocker_(u, s, l, n, q, unite, faitLe);
  var a = { id: aid, ligne: l.ligne, produit: l.produit, n: n, fait_le: sante6Iso_(faitLe), quantite: q, unite: unite, voie: voie, quartiers: quartiers, saisi_horizon: saisi,
    marque: p.marque === true || p.marque === "oui", par: u.prenom, remarque: sante6Txt_(p.remarque, 300), recu: sante6Iso_(maint), hors_reseau: horsReseau, stock: stock };
  if (alertes.length) a.alertes = alertes.slice();
  s.adm.push(a);
  s.P.fin = sante6Fins_(s, maint);
  var reste = sante6Restantes_(s).length;
  if (reste === 0) { s.definitifs = true; if (s.statut === "en cours") s.statut = "fini"; }
  sante6SoinEcrire_(s);
  /* registre d'élevage : une ligne par administration faite (si l'écriture échoue, le soin revient comme avant) */
  var prod = null; try { prod = sante6Produits_()[l.produit] || null; } catch (e) { prod = null; }
  try {
    sante6Onglet_(SANTE6_ONGLETS.REGISTRE, SANTE6_ENT_REGISTRE).appendRow([maint, "'" + sante6Jour_(faitLe), "'" + sante6Heure_(faitLe), "'" + s.animal, s.categorie, s.carte,
      sante6Txt_(s.P.carte_nom, 120), l.produit || "", sante6Txt_(l.produit_nom || (prod && prod.nom) || "", 120), q === null ? "" : q, unite, voie, quartiers.join(", "),
      sante6OrdonnanceTexte_(prod, s.carte), sante6FinTexte_(s.P.fin.lait), sante6FinTexte_(s.P.fin.viande), u.prenom, saisi ? "oui" : "non", a.marque ? "oui" : "non", s.id, n,
      sante6Txt_([a.remarque].concat(alertes).concat(stock.sorti || stock.sans_suivi ? [] : ["stock : " + (stock.raison || "à vérifier")]).filter(String).join(" ; "), 500)].map(caseApi_));
  } catch (e2) {
    s.adm.pop(); s.P.fin = sante6Fins_(s, maint); s.definitifs = false; if (s.statut === "fini") s.statut = "en cours";
    sante6SoinEcrire_(s);
    throw e2;
  }
  var v05 = {};
  if (saisi && !dejaSaisi) { v05.saisi_horizon = "oui"; v05.saisi_le = Utilities.formatDate(maint, sante6Tz_(), "dd/MM/yyyy HH:mm"); v05.saisi_par = u.prenom; }
  if (reste === 0) v05.delai_lait = sante6FinTexte_(s.P.fin.lait);
  if (Object.keys(v05).length) sante6SoinV05Maj_(s.id, v05);
  if (alertes.length && typeof alerteApi_ === "function") {
    try { alerteApi_({ niveau: "rouge", pour: sante6PourDirection_(), module: "sante", id: "s6_adm_" + aid, lien: "sante?soin6=" + s.id, texte: s.animal + " : " + alertes.join(" ; ") + " (" + nomP + ", " + u.prenom + ")." }); } catch (e3) { /* rien */ }
  }
  sante6Journal_(u, "santé v6", "administration " + s.animal + " · " + nomP + " n° " + n + (reste ? "" : " · dernière") + (horsReseau ? " (hors réseau)" : ""));
  return { enregistre: true, id: aid, fin: sante6FinReponse_(s, u), reste: reste, definitifs: s.definitifs, stock: stock, voie: voie, alerte: alertes.length > 0, hors_reseau: horsReseau };
}

/* ---------- sante.v6_arreter : arrêt d'un traitement (direction, ou celui qui l'a validé) ---------- */
function mod_sante_v6_arreter_(u, p) {
  sante6Verifier_(u);
  sante6Noyau_(["doses"]);
  var s = sante6SoinTrouver_(p && p.soin);
  if (!s) throw new Error("Soin introuvable.");
  if (!sante6Direction_(u) && s.prenom !== u.prenom) throw new Error("Seuls Kevin, la direction ou " + s.prenom + " peuvent arrêter ce traitement.");
  if (s.P.arret) return { enregistre: true, deja: true, fin: sante6FinReponse_(s, u) };
  var raison = sante6Txt_(p.raison, 300).trim();
  if (!raison) throw new Error("Dis pourquoi le traitement s'arrête.");
  var maint = new Date();
  s.P.arret = { par: u.prenom, le: sante6Iso_(maint), raison: raison };
  s.statut = "arrêté"; s.definitifs = true;
  s.P.fin = sante6Fins_(s, maint);
  sante6SoinEcrire_(s);
  var faites = s.adm.filter(function (a) { return !a.annule; }).length;
  sante6SoinV05Maj_(s.id, faites ? { decision: "Traitement arrêté par " + u.prenom + " : " + raison, decide_par: u.prenom + " " + Utilities.formatDate(maint, sante6Tz_(), "dd/MM HH:mm"), delai_lait: sante6FinTexte_(s.P.fin.lait) }
    : { decision: "Traitement arrêté avant la 1re administration par " + u.prenom + " : " + raison, decide_par: u.prenom, statut: "annulé" });
  sante6Journal_(u, "santé v6", "traitement arrêté " + s.animal + " (" + s.carte + ") : " + raison);
  return { enregistre: true, fin: sante6FinReponse_(s, u) };
}

/* =====================================================================
   LECTURES : à continuer, lait jeté, viande, soins récents ; alertes ; registre
   ===================================================================== */
function sante6CacheEtatOublier_() { try { var c = CacheService.getScriptCache(); c.remove("s6_etat_d"); c.remove("s6_etat_s0"); c.remove("s6_etat_s1"); } catch (e) {} }
/* état des soins v6 (gardé 60 s par rôle, effacé à chaque écriture).
   AdminPrevue : {soin, animal, categorie, carte, carte_nom, nom, ligne, produit, produit_nom, n, nb, prevu, en_retard, voie, voies, rythme_texte,
   dose_texte, quantite, unite, points_texte, quartiers, reserve, qui_texte, premiere, au_robot} ; un salarié ne voit pas la dose d'un geste
   réservé ; « voies » = celles permises à la personne (salarié : jamais IV). */
function sante6Etat_(u) {
  var dir = sante6Direction_(u), visible = !!sante6Reglages_()["sante.v6.dose_reservee_visible"], cle = "s6_etat_" + (dir ? "d" : "s" + (visible ? "1" : "0"));
  var c = CacheService.getScriptCache(), t = c.get(cle);
  if (t) { var o = sante6Json_(t, null); if (o) return o; }
  var maint = new Date(), finJour = sante6DateLocale_(sante6Jour_(maint), "23:59").getTime() + 60000, recent = maint.getTime() - 7 * 864e5, vieux = maint.getTime() - 120 * 864e5;
  var out = { a_faire: [], lait_jete: [], viande: [], recents: [], attend_velage: [] };
  /* un soin qui attend le vêlage reste utile, même fini et vieux */
  var attend = function (s) { return /^attend/.test(s.fin_lait) || /^attend/.test(s.fin_viande); };
  var futur = function (d, txt) { return (d && d.getTime() > maint.getTime()) || txt === "jamais" || /^à compléter/.test(txt); };
  var utiles = sante6SoinsLire_(1500).filter(function (s) {
    var cree = sante6Date_(s.cree_le), fl = sante6Date_(s.fin_lait), fv = sante6Date_(s.fin_viande);
    if (attend(s)) return !(cree && cree.getTime() < maint.getTime() - SANTE6_ATTENTE_MAX_J * 864e5);
    var utile = s.statut === "en cours" || futur(fl, s.fin_lait) || futur(fv, s.fin_viande) || (cree && cree.getTime() >= recent);
    return utile && !(cree && cree.getTime() < vieux && s.statut !== "en cours");
  });
  sante6SoinsJson_(utiles);
  /* vrai vêlage lu dans la liste Horizon (ou écart avec une date donnée à la main) */
  utiles.forEach(function (s) {
    if (!s.P.arret || s.adm.length) { try { sante6VelageLecture_(s); } catch (e) { sante6Journal_(u, "santé v6", "vêlage non traité : " + sante6Txt_(e.message || e, 150)); } }
  });
  utiles.forEach(function (s) {
    var cree = sante6Date_(s.cree_le), fl = sante6Date_(s.fin_lait), fv = sante6Date_(s.fin_viande), nom = s.P.carte_nom || "", fin = s.P.fin || {}, dd = s.P.doses_direction || {};
    var premiere = !s.adm.some(function (a) { return !a.annule; });
    sante6Restantes_(s).forEach(function (x) {
      var d = sante6Date_(x.prevu); if (!d || d.getTime() > finJour) return;
      var l = x.l, res = sante6Reserve_(l, s), cache = !dir && res && !visible, dl = dir && dd[l.ligne] ? dd[l.ligne] : null, vi = sante6VoieDe_(s, l), inc = !dir && sante6Incomplete_(l, s);
      if (inc) cache = true;
      var q1 = s.adm.filter(function (a) { return !a.annule && a.ligne === l.ligne && (a.quartiers || []).length; })[0];
      out.a_faire.push({ soin: s.id, animal: s.animal, categorie: s.categorie, carte: s.carte, carte_nom: nom, nom: nom, ligne: l.ligne, produit: l.produit, produit_nom: l.produit_nom || "",
        n: x.n, nb: inc ? null : (l.administrations || []).length, prevu: sante6Iso_(d), en_retard: d.getTime() < maint.getTime(),
        /* salarié : « IV » (écrit ainsi pour tous les téléphones : pas de bouton) si la veine est la seule voie ; ligne incomplète : pas de voie */
        voie: dir ? l.voie || "" : sante6SansVoieSalarie_(vi) ? (sante6EstIV_(l.voie) || vi.voies.some(sante6EstIV_) ? "IV" : "") : inc ? "" : sante6VoieFermee_(l.voie) ? (vi.salarie.length === 1 ? vi.salarie[0] : "") : l.voie || "",
        voies: dir ? vi.voies : inc ? [] : vi.salarie,
        rythme_texte: inc ? "" : l.rythme_texte || "",
        dose_texte: inc ? "Carte incomplète : pas de dose. Appelle Xavier ou le vétérinaire." : cache ? "réservé à " + (l.qui_texte || "Kevin ou Xavier") : (dl && dl.dose_texte) || l.dose_texte || "",
        quantite: cache ? null : (dl ? dl.quantite : l.quantite === undefined ? null : l.quantite), unite: (dl && dl.unite) || l.unite || "",
        points_texte: cache ? "" : (((dl && dl.points) || l.points || {}).texte || ""), quartiers: q1 ? q1.quartiers : null,
        reserve: res, qui_texte: l.qui_texte || "", premiere: premiere, au_robot: sante6AuRobot_(s.P.animal) });
    });
    [["lait", "lait_jete", fl, s.fin_lait], ["viande", "viande", fv, s.fin_viande]].forEach(function (k) {
      var f = dir ? fin[k[0]] : sante6FinSalarie_(fin[k[0]], sante6Cachees_(s));
      if (f && f.attend === "velage") {                                           // pas de date tant qu'elle n'a pas vêlé
        var der = sante6DerniereAdmin_(s);
        if (k[0] !== "lait" || !der) return;
        var lp = (((s.P.prescription || {}).lignes) || []).filter(function (x) { return x.ligne === f.ligne; })[0] || {};
        out.attend_velage.push({ animal: s.animal, soin: s.id, carte: s.carte, produit_nom: lp.produit_nom || "", traite_le: sante6Iso_(der),
          texte: dir || !sante6Cachees_(s)[f.ligne] ? f.texte || "" : "" });
        return;
      }
      if (!f || !futur(k[2], k[3])) return;
      out[k[1]].push({ animal: s.animal, soin: s.id, carte: s.carte, nom: nom, fin: f.type === "interdit" ? "jamais" : f.type === "a_completer" ? "a_completer" : f.prevue, texte: sante6FinTexte_(f),
        fin_texte: f.texte || sante6FinTexte_(f), type: f.type || "", definitif: s.definitifs, cite: f.cite || "" });
    });
    if (cree && cree.getTime() >= recent) out.recents.push(sante6SoinCourt_(s, dir));
  });
  var parFin = function (a, b) { return String(a.fin).localeCompare(String(b.fin)); };
  out.a_faire.sort(function (a, b) { return String(a.prevu).localeCompare(String(b.prevu)); });
  out.lait_jete.sort(parFin); out.viande.sort(parFin);
  out.recents.reverse();
  var txt = JSON.stringify(out);
  if (txt.length < 95000) try { c.put(cle, txt, 60); } catch (e) { /* rien */ }
  return out;
}
function mod_sante_v6_en_cours_(u, p) { sante6Verifier_(u); return sante6Etat_(u); }

/* alertes (forme du socle) : à continuer aujourd'hui (jaune), en retard (orange), fin du lait jeté aujourd'hui (jaune : celui qui a
   soigné, les valideurs, Kevin et la direction). « Ma journée » (Journee.gs) la trouve toute seule (mod_sante_v6_alertes_) : ne lève
   jamais d'erreur, rend une liste vide si la santé v6 n'est pas ouverte pour la personne. */
function mod_sante_v6_alertes_(u, p) {
  SANTE6_MEMO = {};
  try {
    if (!u || !sante6Ouvert_(u) || (typeof santeExclu_ === "function" && santeExclu_(u, null)) || (typeof droitModuleApi_ === "function" && !droitModuleApi_(u, "sante"))) return { alertes: [] };
    var e = sante6Etat_(u), out = [], auj = sante6Jour_(new Date()), dir = sante6Direction_(u);
    var val = dir || (typeof santeValideur_ === "function" && santeValideur_(u)), soins = {};
    e.a_faire.forEach(function (x) {
      out.push({ id: "s6_adm_" + x.soin + "_" + x.ligne + "_" + x.n, module: "sante", niveau: x.en_retard ? "orange" : "jaune", lien: "sante?soin6=" + x.soin,
        titre: x.animal + " : " + (x.produit_nom || x.ligne) + " n° " + x.n + (x.en_retard ? " en retard" : " à faire aujourd'hui"),
        sous: (x.en_retard ? "prévu " : "à ") + sante6Heure_(x.prevu).replace(":", " h ") + (x.nom ? " · " + x.nom : "") + (x.reserve ? " · réservé à Kevin ou Xavier" : "") });
    });
    if (!val) sante6SoinsLire_(600).forEach(function (s) { soins[s.id] = s.prenom; });
    e.lait_jete.forEach(function (x) {
      var d = sante6Date_(x.fin); if (!d || sante6Jour_(d) !== auj) return;
      if (!val && soins[x.soin] !== u.prenom) return;
      out.push({ id: "s6_lait_" + x.soin, module: "sante", niveau: "jaune", lien: "sante?soin6=" + x.soin,
        titre: x.animal + " : fin du lait jeté aujourd'hui à " + Utilities.formatDate(d, sante6Tz_(), "H") + " h", sous: (x.nom || x.carte) + (x.definitif ? "" : " · date prévue (traitement pas fini)") });
    });
    return { alertes: out };
  } catch (err) { return { alertes: [] }; }
}

/* ---------- sante.v6_registre : registre d'élevage (direction) ---------- */
function mod_sante_v6_registre_(u, p) {
  sante6Verifier_(u); sante6DirectionSeule_(u);
  p = p || {};
  var auj = sante6Jour_(new Date()), du = /^\d{4}-\d{2}-\d{2}$/.test(String(p.du || "")) ? String(p.du) : sante6PlusJours_(auj, -30), au = /^\d{4}-\d{2}-\d{2}$/.test(String(p.au || "")) ? String(p.au) : auj;
  var animal = sante6Numero_(p.animal), L = sante6Lignes_(SANTE6_ONGLETS.REGISTRE, SANTE6_ENT_REGISTRE.length, 20000), out = [];
  var cles = ["horodatage", "date", "heure", "animal", "categorie", "carte", "motif", "produit", "medicament", "quantite", "unite", "voie", "quartier", "ordonnance",
    "fin_lait", "fin_viande", "fait_par", "saisi_horizon", "marque", "soin", "n", "remarque"];
  L.v.forEach(function (r) {
    var d = typeof santeJour_ === "function" ? santeJour_(r[1], sante6Tz_()) : sante6SansApo_(r[1]);
    if (!d || d < du || d > au) return;
    if (animal && !sante6MemeAnimal_(sante6SansApo_(r[3]), animal)) return;
    var o = {};
    cles.forEach(function (k, i) { var v = r[i]; o[k] = v instanceof Date ? (i === 0 ? sante6Iso_(v) : sante6Jour_(v)) : sante6SansApo_(v); });
    o.date = d; o.quantite = r[9] === "" ? null : sante6Num_(r[9]); o.n = sante6Num_(r[20]);
    out.push(o);
  });
  return { du: du, au: au, lignes: out.slice(-5000) };
}

/* =====================================================================
   POUR LES AUTRES FICHIERS (.gs)
   ===================================================================== */
/* soins v6 des N derniers jours (créés depuis) : [{id, cree_le, prenom, animal, categorie, carte, carte_nom, appareil, statut,
   fin_lait, fin_viande, definitifs, hors_reseau, produits: [{id, nom}], administrations: n, diagnostic}] */
function sante6Soins_(jours) {
  var lim = Date.now() - (Number(jours) || 30) * 864e5;
  var l = sante6SoinsLire_(4000).filter(function (s) { var c = sante6Date_(s.cree_le); return c && c.getTime() >= lim; });
  sante6SoinsJson_(l);
  return l.map(function (s) {
    var act = ((s.P.prescription || {}).lignes || []).filter(function (x) { return SANTE6_ACTIFS[x.etat]; });
    return { id: s.id, cree_le: s.cree_le, prenom: s.prenom, animal: s.animal, categorie: s.categorie, carte: s.carte, carte_nom: s.P.carte_nom || "", appareil: s.P.appareil || "",
      statut: s.statut, fin_lait: (s.P.fin || {}).lait || null, fin_viande: (s.P.fin || {}).viande || null, definitifs: s.definitifs, hors_reseau: s.hors_reseau,
      produits: act.map(function (x) { return { id: x.produit, nom: x.produit_nom || "" }; }), administrations: s.adm.filter(function (a) { return !a.annule; }).length, diagnostic: s.diagnostic };
  });
}
/* administrations faites des N derniers jours (pour la pharmacie : rapprochement avec l'export Horizon) :
   [{id, soin, animal, carte, ligne, produit, produit_nom, noms_horizon, n, fait_le, date, quantite, unite, voie, par, saisi_horizon, stock_ref, sorti}] */
function sante6Administrations_(jours) {
  var lim = Date.now() - (Number(jours) || 30) * 864e5, out = [], prod = {};
  try { prod = sante6Produits_(); } catch (e) { prod = {}; }
  var l = sante6SoinsLire_(4000).filter(function (s) { var c = sante6Date_(s.cree_le); return !(c && c.getTime() < lim - 60 * 864e5); });
  sante6SoinsJson_(l);
  l.forEach(function (s) {
    var lignes = {}; (((s.P.prescription || {}).lignes) || []).forEach(function (x) { lignes[x.ligne] = x; });
    s.adm.forEach(function (a) {
      var d = sante6Date_(a.fait_le); if (a.annule || !d || d.getTime() < lim) return;
      var x = lignes[a.ligne] || {}, pid = x.produit || a.produit || "";
      out.push({ id: a.id, soin: s.id, animal: s.animal, carte: s.carte, ligne: a.ligne, produit: pid, produit_nom: x.produit_nom || (prod[pid] || {}).nom || "",
        noms_horizon: (prod[pid] || {}).noms_horizon || [], n: a.n, fait_le: a.fait_le, date: sante6Jour_(d), quantite: a.quantite, unite: a.unite, voie: a.voie || x.voie || "", par: a.par,
        saisi_horizon: !!a.saisi_horizon, stock_ref: (a.stock || {}).ref || "soin:" + s.id + ":" + a.ligne + ":" + a.n, sorti: !!(a.stock && a.stock.sorti) });
    });
  });
  out.sort(function (a, b) { return String(a.fait_le).localeCompare(String(b.fait_le)); });
  return out;
}

/* À lancer UNE FOIS dans l'éditeur Apps Script après le dépôt (et après chaque nouveau paquet) : crée les onglets, lit le paquet,
   vérifie le noyau, note la version lue (propriété SANTE6_PAQUET_VERSION_LUE). Ne touche à aucune donnée existante. */
function sante6Installer() {
  var l = [];
  sante6Onglet_(SANTE6_ONGLETS.TRACES, SANTE6_ENT_TRACES); sante6Onglet_(SANTE6_ONGLETS.SOINS, SANTE6_ENT_SOINS);
  sante6Onglet_(SANTE6_ONGLETS.REGISTRE, SANTE6_ENT_REGISTRE); sante6Onglet_(SANTE6_ONGLETS.ORDONNANCES, SANTE6_ENT_ORDONNANCES);
  try { pharmaOnglet_(PHARMA_ONGLET_DATES, PHARMA_ENTETES_DATES); l.push("Onglet " + PHARMA_ONGLET_DATES + " prêt."); } catch (e0) { l.push("Onglet Pharmacie_dates : " + e0.message); }
  l.push("Onglets prêts : " + [SANTE6_ONGLETS.TRACES, SANTE6_ONGLETS.SOINS, SANTE6_ONGLETS.REGISTRE, SANTE6_ONGLETS.ORDONNANCES].join(", ") + ".");
  var s = sante6S6_();
  l.push(s ? "Noyau : " + ["moteur", "horizon", "doses", "controles", "paquet"].map(function (x) { return x + (s[x] ? " ok" : " MANQUANT"); }).join(", ") + "." : "Noyau : Sante6Noyau MANQUANT (ajouter le fichier).");
  try {
    sante6PaquetOublier_();
    var m = sante6PaquetMeta_(true), P = JSON.parse(sante6PaquetTexte_(m));
    var nA = 0, nT = 0; for (var k in P.arbres) { if (P.arbres[k].type === "T") nT++; else nA++; }
    l.push("Paquet lu : version " + m.version + " – " + nA + " arbres, " + nT + " fiches troupeau, " + Object.keys(P.cartes).length + " cartes, " + Object.keys(P.produits).length + " produits, " + (P.regles || []).length + " règles.");
    PropertiesService.getScriptProperties().setProperty("SANTE6_PAQUET_VERSION_LUE", m.version);
    var nB = 0, aFinir = [];
    for (var c in P.cartes) if ((P.cartes[c].besoins || []).length) nB++;
    for (var id in P.produits) if (P.produits[id].statut === "a_finir") aFinir.push(P.produits[id].nom);
    l.push("Format " + P.format + " – " + nB + " cartes avec besoins – " + aFinir.length + " produits à finir" + (aFinir.length ? " : " + aFinir.join(", ") : "") + ".");
    try {
      var r = sante6StockSynchro_();
      l.push(r.faite ? "Pharmacie synchronisée : " + r.resultat.ajoutes + " ajoutés, " + r.resultat.modifies + " modifiés, écarts : " +
        (r.resultat.ecarts.length ? r.resultat.ecarts.map(function (x) { return x.produit + " (" + x.champ + " : base " + x.garde + ", paquet " + x.paquet + ")"; }).join(" ; ") : "aucun") + "."
        : "Pharmacie : pas de synchro à faire.");
    } catch (e4) { l.push("Synchro de la pharmacie : " + e4.message); }
  } catch (e) { l.push("Paquet : " + e.message); }
  l.push("Dossier des ordonnances (SANTE6_ORDONNANCES_DOSSIER) : " + (PropertiesService.getScriptProperties().getProperty("SANTE6_ORDONNANCES_DOSSIER") ? "réglé." : "pas réglé (les photos vont dans le dossier des photos de l'appli)."));
  ["sante6TroupeauInstaller_", "sante6DirectionInstaller_"].forEach(function (f) { var g = typeof GLOBAL_API !== "undefined" ? GLOBAL_API[f] : null; if (typeof g === "function") { try { l.push(String(g())); } catch (e2) { l.push(f + " : " + e2.message); } } });
  l.push("Ouverture : sante.v6.ouvert_pour = « " + String(sante6Reglage_("sante.v6.ouvert_pour") || "") + " ».");
  var t = l.join("\n");
  try { console.log(t); } catch (e3) {}
  return t;
}
