/* =====================================================================
   Santé v6 : les compléments du paquet (sources par branche, hypothèses, procédure de prélèvement).
   Un fichier JSON dans Drive (propriété SANTE6_COMPLEMENTS_FICHIER), à part du paquet. Mêmes droits que le paquet.
   sante.v6_complements {version} → {inchange: true} | {complements} | {absent: true}
   Aucune donnée de la ferme ici : seulement du code.
   ===================================================================== */
var SANTE6_COMPLEMENTS_FORMAT = "arvorik-sante6-complements-1";

function mod_sante_v6_complements_(u, p) {
  sante6Verifier_(u);
  var id = String(PropertiesService.getScriptProperties().getProperty("SANTE6_COMPLEMENTS_FICHIER") || "").trim();
  if (!id) return { absent: true };                       // pas encore déposé : les arbres marchent sans
  var f = DriveApp.getFileById(id), c = CacheService.getScriptCache(), maj = sante6Maj_(f);
  var cle = "s6_c_" + sante6Cle_(id + "_" + maj), version = c.get(cle + "_v");
  if (version && p && String(p.version || "") === version) return { inchange: true };
  var texte = version ? sante6CacheLire_(cle) : null, o;
  if (!texte) {
    try { o = JSON.parse(f.getBlob().getDataAsString("UTF-8")); }
    catch (e) { throw new Error("Compléments santé illisibles dans Drive (" + e.message + "). Prévenir Kevin."); }
    if (!o || o.format !== SANTE6_COMPLEMENTS_FORMAT || !o.version || !o.sources || !o.differentiels) {
      throw new Error("Le fichier réglé dans SANTE6_COMPLEMENTS_FICHIER n'est pas un fichier de compléments santé (format attendu : " + SANTE6_COMPLEMENTS_FORMAT + ").");
    }
    if (sante6CacheEcrire_(cle, sante6Ascii_(JSON.stringify(o)))) c.put(cle + "_v", String(o.version), 21600);
  } else o = JSON.parse(texte);
  if (p && String(p.version || "") === String(o.version)) return { inchange: true };
  return { complements: o };
}
