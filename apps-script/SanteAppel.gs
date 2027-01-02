/* =====================================================================
   SanteAppel.gs (APPLI-18, tâche 25) : « APPELER » et l'avis du vétérinaire.
   - Onglet « Sante_appels » : une ligne par changement, toutes celles d'un même Id appel se relisent dans l'ordre.
     On ajoute, on n'efface rien. Le même geste renvoyé (file sans réseau) = pas de deuxième ligne.
   - Un avis vaut pour UNE vache : jamais relu pour une autre, jamais pour changer une carte.
   - Rien n'est deviné : une valeur pas dite reste vide (null, jamais 0). Délai de lait inconnu = le lait reste séparé.
   - Aucun numéro de téléphone dans les lignes, les messages, le journal ou les erreurs.
   ===================================================================== */
var SANTE_APPEL_ONGLET = "Sante_appels";
var SANTE_APPEL_ENTETES = ["Id appel", "Horodatage", "Fait le", "Par", "Animal", "Catégorie", "Événement", "Raison", "Urgent", "Direct", "Carte",
  "Id diagnostic", "Fiche", "Réponse", "Texte", "Avis (JSON)", "Manque"];
var SANTE_APPEL_DOUBLON_H = 12;      // même vache, même raison : le même appel pendant 12 h
var SANTE_APPEL_AVIS_J = 60;         // avis relu pour le lait et les piqûres : 60 jours
var SANTE_APPEL_REPONSES = { traiter: "Traiter", attendre: "Attendre", j_arrive: "J'arrive" };
var SANTE_APPEL_EVENEMENTS = ["appele", "pas_de_reponse", "joint", "reponse", "clinique", "horizon_saisi", "clos"];

/* écran « Appels santé » (sante_appel) : les salariés et Kevin ; les actions « sante.appel… » passent sous le droit « sante » */
function mod_sante_appel_roles_() { return ["salarie", "kevin"]; }

/* ---------- petits outils ---------- */
function santeAppelMaintenant_() { return typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date(); }
function santeAppelIso_(d) { return Utilities.formatDate(d, tzApi_(), "yyyy-MM-dd HH:mm:ss").replace(" ", "T"); }
function santeAppelJourDe_(x) { var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(x || "")); return m ? m[1] : ""; }
function santeAppelPlus_(jour, n) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour); if (!m) return "";
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10);
}
function santeAppelJourFr_(j) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(j); return m ? m[3] + "/" + m[2] : ""; }
/* un numéro de téléphone tapé ou dicté n'entre nulle part (les dates restent : les groupes doivent être séparés pareil) */
function santeAppelSansNumero_(s) {
  return String(s === null || s === undefined ? "" : s)
    .replace(/(?:\+|\b00)\s?33\s?(?:\(0\)\s?)?[1-9]([ .\-]?)\d{2}(?:\1\d{2}){3}(?!\d)/g, "(numéro retiré)")
    .replace(/\b0[1-9]([ .\-]?)\d{2}(?:\1\d{2}){3}(?!\d)/g, "(numéro retiré)");
}
function santeAppelTexte_(v, n) { return santeAppelSansNumero_(texteCourtApi_(v, n || 300)); }
function santeAppelIdPropre_(v) { return String(v || "").replace(/[^\w.\-]/g, "").slice(0, 40); }
function santeAppelAnimal_(v) { return santeAppelTexte_(String(v === null || v === undefined ? "" : v).replace(/^'/, ""), 20).trim(); }
/* heure du geste (p.quand, sinon _cree du téléphone), sinon maintenant */
function santeAppelQuand_(p) {
  var q = p && (p.quand || p._cree), d = null;
  if (q !== undefined && q !== null && q !== "") { d = new Date(/^\d+$/.test(String(q)) ? Number(q) : String(q)); if (isNaN(d.getTime())) d = null; }
  return santeAppelIso_(d || santeAppelMaintenant_());
}
function santeAppelDroit_(u) {
  if (typeof santeExclu_ === "function" && santeExclu_(u, null)) throw new Error("Le module santé n'est pas ouvert pour toi. Un animal malade : appelle Kevin.");
}
function santeAppelDirection_(u) {
  if (typeof sante6Direction_ === "function") return sante6Direction_(u);
  return u.role === "kevin" || santeAppelPrenomsDirection_().some(function (x) { return clePersApi_(x) === clePersApi_(u.prenom); });
}
function santeAppelPrenomsDirection_() {
  return String(reglageApi_("sante.v6.direction", "Xavier") || "").split(/\s*[;,]\s*/).filter(String);
}
/* Kevin + réglage sante.v6.direction, jamais la personne elle-même */
function santeAppelDestinataires_(u) {
  var kevin = personnesApi_(false).filter(function (x) { return x.role === "kevin"; }).map(function (x) { return x.prenom; })[0] || "Kevin";
  var vus = {}, out = [];
  [kevin].concat(santeAppelPrenomsDirection_()).forEach(function (n) {
    var k = clePersApi_(n);
    if (vus[k] || k === clePersApi_(u.prenom) || (u.role === "kevin" && k === clePersApi_(kevin))) return;
    vus[k] = 1; out.push(n);
  });
  return out;
}
/* message + notification ; une panne d'envoi n'empêche jamais d'enregistrer */
function santeAppelPrevenir_(u, qui, texte, titre, id, urgent) {
  var prevenus = [], lien = "sante_appel?id=" + id;
  qui.forEach(function (n) {
    try { messageApi_(u.prenom, clePersApi_(n) === clePersApi_("Kevin") ? "kevin" : n, texte, lien, "sante", { heures: !urgent }); prevenus.push(n); } catch (e) { /* prénom inconnu */ }
  });
  if (typeof push_sante_ === "function") { try { push_sante_(qui, titre, lien, urgent); } catch (e2) { /* jamais bloquant */ } }
  return prevenus;
}

/* ---------- l'onglet ---------- */
function santeAppelLignes_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_APPEL_ONGLET);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 4000), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, SANTE_APPEL_ENTETES.length).getValues();
  var s = function (x) { return x instanceof Date || (x && typeof x.getTime === "function") ? santeAppelIso_(x) : String(x === null || x === undefined ? "" : x).replace(/^'/, ""); };
  return v.map(function (r) {
    return { id: s(r[0]), fait_le: s(r[2]), par: s(r[3]), animal: s(r[4]), categorie: s(r[5]), evenement: s(r[6]), raison: s(r[7]), urgent: s(r[8]) === "oui",
      direct: s(r[9]) === "oui", carte: s(r[10]), diagnostic: s(r[11]), fiche: s(r[12]), reponse: s(r[13]), texte: s(r[14]), avis: s(r[15]), manque: s(r[16]) };
  }).filter(function (o) { return o.id; });
}
function santeAppelEcrire_(o) {
  santeOnglet_(SANTE_APPEL_ONGLET, SANTE_APPEL_ENTETES).appendRow([o.id, santeAppelMaintenant_(), o.fait_le, o.par, o.animal ? "'" + o.animal : "", o.categorie || "", o.evenement,
    o.raison || "", o.urgent ? "oui" : "", o.direct ? "oui" : "", o.carte || "", o.diagnostic || "", o.fiche || "", o.reponse || "", o.texte || "", o.avis || "", o.manque || ""].map(caseApi_));
}
/* l'identifiant d'un téléphone qui a rejoint un appel déjà ouvert (« alias <id> ») mène au même appel */
function santeAppelId_(lignes, id) {
  if (lignes.some(function (l) { return l.id === id; })) return id;
  var a = lignes.filter(function (l) { return l.evenement === "appele" && l.texte === "alias " + id; })[0];
  return a ? a.id : id;
}
function santeAppelJson_(s, defaut) { try { return s ? JSON.parse(s) : defaut; } catch (e) { return defaut; } }
/* les lignes relues → [Appel], le plus ancien d'abord */
function santeAppels_(lignes) {
  var t = {}, ordre = [];
  (lignes || santeAppelLignes_()).forEach(function (l) {
    var o = t[l.id];
    if (!o) {
      o = t[l.id] = { id: l.id, animal: "", categorie: "", raison: "", urgent: false, direct: false, carte: "", diagnostic: "", fiche: "", ouvert_le: l.fait_le, par: l.par,
        etat: "ouvert", depuis_sans_reponse: "", reponse: "", reponse_par: "", texte: "", avis: null, avis_le: "", manque: [], horizon_saisi: false, clos: false, participants: [] };
      ordre.push(l.id);
    }
    if (o.participants.indexOf(l.par) < 0) o.participants.push(l.par);
    if (!o.animal && l.animal) o.animal = l.animal;
    if (!o.categorie && l.categorie) o.categorie = l.categorie;
    var ev = l.evenement;
    if (ev === "ouvert") {
      o.raison = l.raison; o.urgent = l.urgent; o.direct = l.direct; o.carte = l.carte; o.diagnostic = l.diagnostic; o.fiche = l.fiche; o.ouvert_le = l.fait_le; o.par = l.par;
    } else if (ev === "pas_de_reponse") {
      if (o.etat === "ouvert" || o.etat === "sans_reponse") { o.etat = "sans_reponse"; o.depuis_sans_reponse = o.depuis_sans_reponse || l.fait_le; }
    } else if (ev === "joint") o.etat = "joint";
    else if (ev === "reponse") { o.etat = "repondu"; o.reponse = l.reponse; o.texte = l.texte; o.reponse_par = l.raison || l.par; }
    else if (ev === "clinique") o.etat = "clinique";
    else if (ev === "avis") { o.avis = santeAppelJson_(l.avis, null); o.avis_le = l.fait_le; o.manque = santeAppelJson_(l.manque, []); }
    else if (ev === "horizon_saisi") o.horizon_saisi = true;
    else if (ev === "clos") o.clos = true;
  });
  return ordre.map(function (id) {
    var o = t[id];
    if (o.clos) o.etat = "clos";
    else if (o.avis) o.etat = o.manque.length ? "avis" : "clos";
    return o;
  }).filter(function (o) { return o.animal; });
}
function santeAppelsOuverts_() { return santeAppels_().filter(function (o) { return o.etat !== "clos"; }); }

/* ---------- l'avis : ce qui est gardé, ce qui manque ---------- */
function santeAppelNombre_(v, zeroPermis) {
  if (v === null || v === undefined || v === "") return null;
  var n = Number(String(v).replace(",", "."));
  return isFinite(n) && (n > 0 || (zeroPermis && n === 0)) && n < 100000 ? n : null;
}
function santeAppelAvisPropre_(a, categorie) {
  a = a && typeof a === "object" ? a : {};
  var sansLait = /veau|g[ée]nisse/i.test(String(categorie || ""));
  var lignes = (Array.isArray(a.lignes) ? a.lignes : []).slice(0, 10).map(function (x) {
    x = x && typeof x === "object" ? x : {};
    return { produit: santeAppelTexte_(x.produit, 60).trim(), produit_connu: x.produit_connu === true, dose: santeAppelNombre_(x.dose), unite: santeAppelTexte_(x.unite, 12),
      points: santeAppelNombre_(x.points), voie: ["muscle", "peau", "veine", "bouche", "quartier"].indexOf(x.voie) >= 0 ? x.voie : "", jours: santeAppelNombre_(x.jours),
      tous_les_j: santeAppelNombre_(x.tous_les_j), prochaine: santeAppelJourDe_(x.prochaine), delai_lait_j: santeAppelNombre_(x.delai_lait_j, true),
      delai_viande_j: santeAppelNombre_(x.delai_viande_j, true), sans_lait: sansLait || x.sans_lait === true, continuer: x.continuer === true };
  }).filter(function (x) { return x.produit || x.dose !== null || x.delai_lait_j !== null; });
  return { par: ["veterinaire", "Kevin", "Xavier"].indexOf(a.par) >= 0 ? a.par : "veterinaire", brut: santeAppelTexte_(a.brut, 2000), lignes: lignes,
    consigne: santeAppelTexte_(a.consigne, 600), revoir_le: santeAppelJourDe_(a.revoir_le), sans_produit: a.sans_produit === true && !lignes.length };
}
/* même règle que l'écran (modules/sante_appel.js › manque) */
function santeAppelManque_(avis) {
  var m = [];
  if (!avis.lignes.length) return avis.sans_produit ? [] : ["Redemande les produits"];
  avis.lignes.forEach(function (x) {
    var n = x.produit ? " (" + x.produit + ")" : "";
    if (!x.produit) m.push("Redemande le nom du produit");
    if (x.dose === null) m.push("Redemande la dose" + n); else if (!x.unite) m.push("Redemande l'unité de la dose" + n);
    if (!x.voie) m.push("Redemande la voie" + n);
    if (x.jours === null) m.push("Redemande le nombre de jours" + n);
    if (x.jours !== null && x.jours > 1 && !x.prochaine) m.push("Redemande quand faire la prochaine" + n);
    if (!x.sans_lait && x.delai_lait_j === null) m.push("Redemande le délai de lait" + n);
    if (x.delai_viande_j === null) m.push("Redemande le délai de viande" + n);
  });
  return m;
}
/* les appels avec un avis récent (clos compris) */
function santeAppelsAvecAvis_() {
  var limite = santeAppelPlus_(santeAppelIso_(santeAppelMaintenant_()).slice(0, 10), -SANTE_APPEL_AVIS_J);
  return santeAppels_().filter(function (o) { return o.avis && santeAppelJourDe_(o.avis_le) >= limite; });
}
/* injections dites par le vétérinaire, dues aujourd'hui */
function santeAppelsDus_() {
  var auj = santeAppelIso_(santeAppelMaintenant_()).slice(0, 10), out = [];
  santeAppelsAvecAvis_().forEach(function (o) {
    var debut = santeAppelJourDe_(o.avis_le);
    (o.avis.lignes || []).forEach(function (x) {
      if (!x.prochaine) return;
      var pas = x.tous_les_j || 1, fin = x.jours ? santeAppelPlus_(debut, (x.jours - 1) * pas) : x.prochaine, j = x.prochaine, du = false, i;
      for (i = 0; i < 60 && j && (i === 0 || j <= fin); i++, j = santeAppelPlus_(j, pas)) if (j === auj) du = true;
      if (du) out.push({ animal: o.animal, appel: o.id, produit: x.produit, prochaine: auj, texte: (x.produit || "Produit pas noté") + " à refaire aujourd'hui (dit par le vétérinaire)" });
    });
  });
  return out;
}
/* lait à garder séparé d'après l'avis : délai pas dit = séparé tant que personne ne sait */
function santeAppelsLait_() {
  var auj = santeAppelIso_(santeAppelMaintenant_()).slice(0, 10), out = [];
  santeAppelsAvecAvis_().forEach(function (o) {
    var inconnu = false, jusqua = "", debut = santeAppelJourDe_(o.avis_le);
    (o.avis.lignes || []).forEach(function (x) {
      if (x.sans_lait || x.delai_lait_j === 0) return;
      if (x.delai_lait_j === null || x.delai_lait_j === undefined || !x.jours) { inconnu = true; return; }
      var pas = x.tous_les_j || 1, dernier = santeAppelPlus_(debut, (x.jours - 1) * pas);
      if (x.prochaine && x.jours > 1) { var d2 = santeAppelPlus_(x.prochaine, (x.jours - 2) * pas); if (d2 > dernier) dernier = d2; }
      var fin = santeAppelPlus_(dernier, Math.ceil(x.delai_lait_j));
      if (fin > jusqua) jusqua = fin;
    });
    if (inconnu) out.push({ animal: o.animal, appel: o.id, texte: "Garde le lait séparé jusqu'à ce qu'on sache." });
    else if (jusqua && auj <= jusqua) out.push({ animal: o.animal, appel: o.id, texte: "Garde le lait séparé jusqu'au " + santeAppelJourFr_(jusqua) + " au moins (délai dit par le vétérinaire)." });
  });
  return out;
}

/* ---------- les actions ---------- */
function mod_sante_appel_ouvrir_(u, p) {
  santeAppelDroit_(u);
  /* les champs reçus sont nettoyés sur place : le journal ne voit jamais un numéro */
  p.raison = santeAppelTexte_(p.raison, 200); p.fiche = santeAppelTexte_(p.fiche, 4000);
  var id = santeAppelIdPropre_(p.id || p._id), animal = santeAppelAnimal_(p.animal);
  if (!id || !animal) throw new Error("Numéro de l'animal manquant.");
  var lignes = santeAppelLignes_(), vrai = santeAppelId_(lignes, id), tous = santeAppels_(lignes);
  if (tous.some(function (o) { return o.id === vrai; })) return { enregistre: true, id: vrai, prevenus: [] };
  var maintenant = santeAppelMaintenant_().getTime();
  var meme = tous.filter(function (o) {
    return o.etat !== "clos" && o.animal === animal && o.raison === p.raison && maintenant - new Date(o.ouvert_le).getTime() < SANTE_APPEL_DOUBLON_H * 3600000;
  })[0];
  if (meme) {
    santeAppelEcrire_({ id: meme.id, fait_le: santeAppelQuand_(p), par: u.prenom, animal: animal, evenement: "appele", texte: "alias " + id });
    return { enregistre: true, id: meme.id, prevenus: [] };
  }
  var urgent = p.urgent === true || p.direct === true;
  santeAppelEcrire_({ id: id, fait_le: santeAppelQuand_(p), par: u.prenom, animal: animal, categorie: santeAppelTexte_(p.categorie, 20), evenement: "ouvert", raison: p.raison,
    urgent: p.urgent === true, direct: p.direct === true, carte: santeAppelTexte_(p.carte, 20), diagnostic: santeAppelTexte_(p.diagnostic, 60), fiche: p.fiche });
  var titre = animal + " : " + u.prenom + " a besoin de toi";
  var prevenus = santeAppelPrevenir_(u, santeAppelDestinataires_(u), titre + "." + (p.raison ? " " + p.raison : ""), titre, id, urgent);
  return { enregistre: true, id: id, prevenus: prevenus };
}

function mod_sante_appel_evenement_(u, p) {
  santeAppelDroit_(u);
  p.texte = santeAppelTexte_(p.texte, 300);
  var ev = String(p.evenement || ""), rep = String(p.reponse || "");
  if (SANTE_APPEL_EVENEMENTS.indexOf(ev) < 0) throw new Error("Événement inconnu.");
  if (rep && !Object.prototype.hasOwnProperty.call(SANTE_APPEL_REPONSES, rep)) throw new Error("Réponse inconnue.");
  var lignes = santeAppelLignes_(), id = santeAppelId_(lignes, santeAppelIdPropre_(p.appel));
  if (!id) throw new Error("Appel manquant.");
  var avant = santeAppels_(lignes).filter(function (o) { return o.id === id; })[0] || null;
  var quand = santeAppelQuand_(p), direction = santeAppelDirection_(u);
  if (lignes.some(function (l) { return l.id === id && l.evenement === ev && l.fait_le === quand && l.par === u.prenom && l.reponse === rep; }))
    return { enregistre: true, etat: avant ? avant.etat : "ouvert" };
  var texte = p.texte, quiRepond = u.prenom;
  if (ev === "reponse") {
    if (!rep && !texte) throw new Error("Rien à noter.");
    if (!direction) {
      if (avant && avant.participants.indexOf(u.prenom) < 0) throw new Error("La réponse se note par Kevin, la direction, ou la personne qui a appelé.");
      /* p.dit_par : qui a répondu au salarié (Kevin ou Xavier) */
      var dit = santeAppelTexte_(p.dit_par, 30);
      quiRepond = santeAppelPrenomsDirection_().concat(["Kevin"]).filter(function (x) { return clePersApi_(x) === clePersApi_(dit); })[0] || "Kevin ou Xavier";
      texte = "dit par " + quiRepond + ", noté par " + u.prenom + (texte ? " : " + texte : "");
    }
  }
  if (ev === "clos" && !direction && avant && avant.avis && avant.manque.length) throw new Error("Il manque des choses dans l'avis : seul Kevin ou la direction ferme cet appel.");
  santeAppelEcrire_({ id: id, fait_le: quand, par: u.prenom, animal: avant ? avant.animal : "", evenement: ev, reponse: rep, texte: texte, raison: ev === "reponse" ? quiRepond : "" });
  if (ev === "reponse" && direction && avant && avant.par && clePersApi_(avant.par) !== clePersApi_(u.prenom)) {
    var dire = rep ? "« " + SANTE_APPEL_REPONSES[rep] + " »" : "« " + texte + " »";
    santeAppelPrevenir_(u, [avant.par], avant.animal + " : " + u.prenom + " répond " + dire + ".", avant.animal + " : " + u.prenom + " t'a répondu", id, avant.urgent || avant.direct);
  }
  var apres = santeAppels_().filter(function (o) { return o.id === id; })[0];
  return { enregistre: true, etat: apres ? apres.etat : "ouvert" };
}

function mod_sante_appel_avis_(u, p) {
  santeAppelDroit_(u);
  var animal = santeAppelAnimal_(p.animal), lignes = santeAppelLignes_(), id = santeAppelId_(lignes, santeAppelIdPropre_(p.appel));
  var avant = id ? santeAppels_(lignes).filter(function (o) { return o.id === id; })[0] || null : null;
  if (!id) id = santeAppelIdPropre_(p._id) || santeAppelIdPropre_(Utilities.getUuid());
  if (avant && animal && avant.animal !== animal) throw new Error("Cet avis est pour la " + animal + ", cet appel est pour la " + avant.animal + ". Rien n'est enregistré.");
  animal = animal || (avant && avant.animal) || "";
  if (!animal) throw new Error("Numéro de l'animal manquant.");
  var categorie = (avant && avant.categorie) || santeAppelTexte_(p.categorie, 20);
  var avis = santeAppelAvisPropre_(p.avis, categorie);
  p.avis = avis;
  var manque = santeAppelManque_(avis);
  santeAppelEcrire_({ id: id, fait_le: santeAppelQuand_(p), par: u.prenom, animal: animal, categorie: categorie, evenement: "avis", avis: JSON.stringify(avis), manque: JSON.stringify(manque) });
  return { enregistre: true, id: id, manque: manque };
}

function mod_sante_appels_(u, p) {
  santeAppelDroit_(u);
  var lignes = santeAppelLignes_(), id = santeAppelIdPropre_(p.id), animal = santeAppelAnimal_(p.animal), l = santeAppels_(lignes);
  if (id) { var vrai = santeAppelId_(lignes, id); l = l.filter(function (o) { return o.id === vrai; }); }
  else l = l.filter(function (o) { return o.etat !== "clos" && (!animal || o.animal === animal); });
  l.sort(function (a, b) { return a.ouvert_le < b.ouvert_le ? -1 : a.ouvert_le > b.ouvert_le ? 1 : 0; });
  /* les soins déjà donnés à CET animal, pour l'écran (« dernière dose : … ») */
  var d = null;
  if (id && l.length && typeof santeDonnes_ === "function") { try { d = santeDonnes_(l[0].animal); } catch (e) { d = null; } }
  if (d) l.forEach(function (o) {
    var k = Object.keys(d).filter(function (x) { return String(x).replace(/\D/g, "") === o.animal.replace(/\D/g, ""); })[0];
    o.donnes = k ? d[k].donnes || [] : [];
  });
  return { appels: l };
}
