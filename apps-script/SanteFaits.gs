/* =====================================================================
   APPLI-18 (H-1) – ce qui a déjà été donné, et ce qui a été fait aujourd'hui.
   À coller comme fichier « SanteFaits » dans le script de la BASE. Rien à lancer à la main. LECTURE SEULE : rien n'est écrit.
   - santeDonnes_(numero?) (contrat K6) : piqûres et traitements notés dans l'appli (sante6Administrations_) et dans l'export
     Horizon (onglet Horizon_traitements) des 21 derniers jours ; les aimants sans limite de date. Le même produit le même jour,
     vu des deux côtés, compte une fois (source « appli »).
   - santeFaitsJour_() : par animal, le dernier geste du jour : TRAITEE, ATTENDRE ou APPELE. Un appel sans réponse l'emporte.
   Les injections DITES par le vétérinaire et pas encore faites (santeAppelsDus_) ne sont PAS dans « donné » : elles sont à
   faire, la liste les porte à part (injections_avis).
   Chaque source dans son « try » : une panne ne vide jamais la liste. Aucune dose, aucun produit, aucun délai écrit ici.
   ===================================================================== */
var FAITS_JOURS = 21;
var FAITS_CACHE = "sante_faits_horizon";
function santeFaitsCle_(x) { return typeof santeAttentionCle_ === "function" ? santeAttentionCle_(x) : String(x || "").replace(/[^0-9]/g, ""); }
function santeFaitsMemeProduit_(a, b) {
  if (typeof santeMemeProduit_ === "function") return santeMemeProduit_(a, b);
  return String(a || "").toLowerCase().trim() === String(b || "").toLowerCase().trim();
}
function santeFaitsP2_(n) { return (n < 10 ? "0" : "") + n; }
function santeFaitsDate_(v) { if (v instanceof Date) return isNaN(v.getTime()) ? null : v; var d = v ? new Date(String(v)) : null; return d && !isNaN(d.getTime()) ? d : null; }
function santeFaitsJourDe_(d) { return d.getFullYear() + "-" + santeFaitsP2_(d.getMonth() + 1) + "-" + santeFaitsP2_(d.getDate()); }
function santeFaitsMaintenant_() { return typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date(); }
function santeFaitsDepuis_() { var n = santeFaitsMaintenant_(); return santeFaitsJourDe_(new Date(n.getFullYear(), n.getMonth(), n.getDate() - FAITS_JOURS, 12)); }

/* les deux onglets, lus une fois : l'appli à chaque fois (un geste se voit tout de suite), Horizon gardé 120 s (il change le matin) */
function santeFaitsSources_() {
  var src = { adm: [], hz: [] };
  try { if (typeof sante6Administrations_ === "function") src.adm = sante6Administrations_(3650) || []; } catch (e) { src.adm = []; }
  try {
    var c = CacheService.getScriptCache(), s = c.get(FAITS_CACHE);
    if (s) src.hz = JSON.parse(s);
    else if (typeof santeHorizonLignesOnglet_ === "function") {
      var depuis = santeFaitsDepuis_();
      src.hz = (santeHorizonLignesOnglet_(0) || []).filter(function (l) { return l.date >= depuis || /aimant/i.test(l.produit); })
        .map(function (l) { return { date: l.date, heure: l.heure, animal: l.animal, produit: l.produit, dose: l.dose }; });
      try { c.put(FAITS_CACHE, JSON.stringify(src.hz), 120); } catch (e2) { /* trop gros : relu au prochain appel */ }
    }
  } catch (e) { src.hz = []; }
  return src;
}
/* → {cle: {donnes: [{produit, date, heure, dose, voie, n, nb, quantite, unite, source}], aimants: ["AAAA-MM-JJ"]}} */
function santeDonnes_(numero, src) {
  src = src || santeFaitsSources_();
  var out = Object.create(null), depuis = santeFaitsDepuis_(), voulu = numero === undefined || numero === null || numero === "" ? "" : santeFaitsCle_(numero);
  var de = function (animal) {
    var k = santeFaitsCle_(animal);
    if (!k || (voulu && k !== voulu)) return null;
    return out[k] || (out[k] = { donnes: [], aimants: [], vus: [] });
  };
  var aimant = function (e, date) { if (e.aimants.indexOf(date) < 0) e.aimants.push(date); };
  (src.adm || []).forEach(function (a) {
    try {
      var d = santeFaitsDate_(a.fait_le), date = a.date || (d ? santeFaitsJourDe_(d) : ""), e = de(a.animal);
      if (!e || !date) return;
      var nom = String(a.produit_nom || a.produit || "");
      if (/aimant/i.test(nom)) aimant(e, date);
      e.vus.push({ date: date, noms: [nom].concat(a.noms_horizon || []) });
      if (date >= depuis) e.donnes.push({ produit: nom, date: date, heure: d ? santeFaitsP2_(d.getHours()) + ":" + santeFaitsP2_(d.getMinutes()) : "",
        dose: a.quantite === null || a.quantite === undefined || a.quantite === "" ? "" : String(a.quantite).replace(".", ",") + (a.unite ? " " + a.unite : ""),
        voie: String(a.voie || ""), n: a.n === undefined ? null : a.n, nb: a.nb === undefined ? null : a.nb, quantite: a.quantite === undefined ? null : a.quantite, unite: a.unite || "", source: "appli" });
    } catch (x) { /* ligne illisible */ }
  });
  (src.hz || []).forEach(function (l) {
    try {
      var e = de(l.animal), date = String(l.date || "").slice(0, 10);
      if (!e || !date || !l.produit) return;
      if (/aimant/i.test(l.produit)) aimant(e, date);
      if (date < depuis) return;
      var deja = e.vus.some(function (x) { return x.date === date && x.noms.some(function (n) { return santeFaitsMemeProduit_(n, l.produit); }); });
      if (!deja) e.donnes.push({ produit: String(l.produit), date: date, heure: /^\d{1,2}:\d{2}/.test(l.heure || "") ? String(l.heure).slice(0, 5) : "",
        dose: String(l.dose || ""), voie: "", n: null, nb: null, source: "horizon" });
    } catch (x) { /* ligne illisible */ }
  });
  Object.keys(out).forEach(function (k) {
    delete out[k].vus; out[k].aimants.sort();
    out[k].donnes.sort(function (a, b) { return (a.date + a.heure).localeCompare(b.date + b.heure); });
  });
  return out;
}
/* → {cle: {reponse: "TRAITEE"|"ATTENDRE"|"APPELE", par, quand, texte}} pour aujourd'hui */
function santeFaitsJour_(src) {
  src = src || santeFaitsSources_();
  var auj = santeFaitsJourDe_(santeFaitsMaintenant_()), out = Object.create(null);
  var poser = function (animal, reponse, par, quand, texte, prime) {
    var k = santeFaitsCle_(animal), d = santeFaitsDate_(quand);
    if (!k || !d || santeFaitsJourDe_(d) !== auj) return;
    var o = out[k];
    if (o && (o.prime > prime || (o.prime === prime && o.t >= d.getTime()))) return;
    out[k] = { reponse: reponse, par: String(par || ""), quand: d.toISOString(), texte: String(texte || "").slice(0, 160), prime: prime, t: d.getTime() };
  };
  (src.adm || []).forEach(function (a) {
    try { var d = santeFaitsDate_(a.fait_le); if (d) poser(a.animal, "TRAITEE", a.par, a.fait_le, String(a.produit_nom || a.produit || "") + ", " + d.getHours() + " h " + santeFaitsP2_(d.getMinutes()), 0); } catch (x) { /* rien */ }
  });
  try { if (typeof santeAttentesJour_ === "function") (santeAttentesJour_() || []).forEach(function (x) { poser(x.animal, "ATTENDRE", x.par, x.fait_le, x.pourquoi, 0); }); } catch (e) { /* sans les attentes */ }
  try { if (typeof santeAppelsOuverts_ === "function") (santeAppelsOuverts_() || []).forEach(function (x) {
    poser(x.animal, "APPELE", x.par, x.ouvert_le, x.raison, x.etat === "ouvert" || x.etat === "sans_reponse" ? 1 : 0);
  }); } catch (e) { /* sans les appels */ }
  Object.keys(out).forEach(function (k) { delete out[k].prime; delete out[k].t; });
  return out;
}
