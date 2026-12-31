/* =====================================================================
   La mélangeuse lit la ration de l'appli (refonte rations, vague 2).
   melsrc_appliquer_(f, tz) : appelée par mel_lireFeuille_ (Melangeuse.gs). Rend une COPIE de la feuille lue ; f n'est jamais
   changé (il vient d'un cache). Rien n'est écrit, ni dans l'ancienne feuille ni dans la base.
   - Ration des vaches enregistrée et calculable : elle remplace ration100 (kg du moteur), la vraie feuille reste dans
     ration100Feuille, sourceRation = "appli". Prémix et Plémy : même MS retenue que la ration (mêmes kg MS).
   - Sinon : la feuille telle quelle, sourceRation = "feuille" et pourquoiFeuille.
   Une erreur ici ne bloque jamais un chargement.
   ===================================================================== */
var MELSRC_MEMO = null, MELSRC_EN_COURS = false;

function melsrc_copie_(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }
function melsrc_feuille_(f, pourquoi) {
  var out = melsrc_copie_(f);
  out.sourceRation = "feuille";
  out.pourquoiFeuille = pourquoi;
  return out;
}
/* {lignes, version, du, alertes} ou {pourquoi} */
function melsrc_calculer_(jour) {
  if (typeof rationref_active_ !== "function" || typeof rationref_versMoteur_ !== "function") return { pourquoi: "ration de l'appli pas reliée" };
  if (typeof ARV_MOTEUR === "undefined" || typeof ARV_MOTEUR.rationDuJour !== "function") return { pourquoi: "calcul pas disponible : le moteur manque" };
  var a = rationref_active_("VL_BREHAND", jour);
  if (!a) return { pourquoi: "pas de ration enregistrée" };
  if (a.lignes.some(function (l) { return l.ou === "melangeuse" && l.type_valeur === "pct_ms"; })) return { pourquoi: "ration en % de MS : pas calculable" };
  var entree = rationref_versMoteur_(a.lignes, jour);
  var noms = function (l) { return "MS inconnue : " + l.map(function (x) { return x.nom || x.code; }).join(", "); };
  var sans = entree.filter(function (l) { return !(l.ms > 0) && l.kgMS !== 0; });
  if (sans.length) return { pourquoi: noms(sans) };
  var R = ARV_MOTEUR.rationDuJour(entree);
  if (!R.ok) {
    /* un remplaçant à 0 kg sans MS : le moteur ne le voit que quand il doit compenser */
    var muets = entree.filter(function (l) { return !(l.ms > 0); });
    return { pourquoi: R.code === "MS" && muets.length ? noms(muets) : String(R.message) };
  }
  var lignes = R.lignes.slice().sort(function (x, y) { return (x.ordre || 0) - (y.ordre || 0); }).map(function (l) {
    return { aliment: l.nom, code: l.code, ms: l.ms || 0, kgMS: l.kgMS, kgBrut: l.brut, ordre: l.ordre };
  });
  return { lignes: lignes, version: a.version, du: a.du, alertes: R.alertes || [] };
}
/* une seule lecture par appel. Refaite si l'appel vient d'écrire une ration (une ligne de plus) ou une MS (aliments_ajouter_
   vide ALIMENTS_LIGNES). */
function melsrc_ration_(jour) {
  var req = typeof REQ_API !== "undefined" ? REQ_API : null;
  if (!req) return melsrc_calculer_(jour);
  var sh = SpreadsheetApp.getActive().getSheetByName("Ration_reference"), n = sh ? sh.getLastRow() : 0;
  var ms = function () { return typeof ALIMENTS_LIGNES !== "undefined" ? ALIMENTS_LIGNES : null; };
  var m = MELSRC_MEMO;
  if (m && m.req === req && m.jour === jour && m.n === n && m.ms === ms()) return m.res;
  var res = melsrc_calculer_(jour);
  MELSRC_MEMO = { req: req, jour: jour, n: n, ms: ms(), res: res };
  return res;
}
/* ligne de prémix ou de Plémy (cible en kg bruts) : mêmes kg MS, à la MS retenue. Une MS manque : la ligne reste telle quelle. */
function melsrc_recaler_(l, jour) {
  try {
    if (typeof aliments_ms_ !== "function" || !l.code || !(l.ms > 0) || !(l.cible > 0)) return l;
    var r = aliments_ms_(l.code, jour), ms = r ? Number(r.ms) : 0;
    if (!(ms > 0) || ms === l.ms) return l;
    var c = melsrc_copie_(l);
    c.ms = ms;
    c.cible = l.cible * l.ms / ms;
    return c;
  } catch (e) { return l; }
}
function melsrc_autres_(out, jour) {
  var total = function (l) { return l.reduce(function (s, a) { return s + (Number(a.cible) || 0); }, 0); };
  if (out.premix && out.premix.compo) {
    var g = melsrc_copie_(out.premix), avant = total(g.compo);
    g.compo = g.compo.map(function (l) { return melsrc_recaler_(l, jour); });
    var apres = total(g.compo);
    /* les kg de prémix à distribuer par lot suivent ce qui est vraiment chargé */
    if (avant > 0 && apres !== avant && g.lots) g.lots = g.lots.map(function (x) { var c = melsrc_copie_(x); c.premix = x.premix * apres / avant; return c; });
    out.premix = g;
  }
  if (out.plemy && out.plemy.lignes) {
    var p = melsrc_copie_(out.plemy);
    p.lignes = p.lignes.map(function (l) { return melsrc_recaler_(l, jour); });
    out.plemy = p;
  }
}
function melsrc_appliquer_(f, tz) {
  /* MELSRC_EN_COURS : chercher une MS relit la feuille (aliments_feuille_ → mel_lireFeuille_ → ici) : sans cette garde, boucle sans fin.
     sourceRation : déjà appliqué. */
  if (!f || MELSRC_EN_COURS || f.sourceRation) return f;
  MELSRC_EN_COURS = true;
  try {
    var jour = Utilities.formatDate(new Date(), tz || SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris", "yyyy-MM-dd");
    var r = melsrc_ration_(jour);
    if (!r.lignes) return melsrc_feuille_(f, r.pourquoi);
    var out = melsrc_copie_(f), vitalac = {};
    (f.ration100 || []).forEach(function (a) { if (a.vitalacMS) vitalac[a.code] = a.vitalacMS; });
    out.ration100Feuille = f.ration100;
    out.ration100 = r.lignes.map(function (l) {
      var c = melsrc_copie_(l);
      if (vitalac[c.code]) c.vitalacMS = vitalac[c.code];   // conseil du nutritionniste lu dans la feuille
      return c;
    });
    out.sourceRation = "appli";
    out.versionRation = r.version;
    out.duRation = r.du;
    out.alertesRation = r.alertes.map(melsrc_copie_);
    try { melsrc_autres_(out, jour); } catch (e) {}
    return out;
  } catch (e) {
    return melsrc_feuille_(f, "erreur : " + String((e && e.message) || e).slice(0, 120));
  } finally {
    MELSRC_EN_COURS = false;
  }
}
