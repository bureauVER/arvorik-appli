/* Moteur, morceau M7 : prépa vêlage (recette par vache et par jour) et mode daté de chaque box.
   La recette est TOUJOURS donnée par l'appelant : aucune recette par défaut ici.
   Fonctions pures : pas d'horloge, rien modifié dans les entrées, jamais d'exception pour une saisie fausse. */
(function (g) {
  'use strict';
  var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};
  var DUREES = [0.5, 1, 1.5, 2], MODES = ['vl', 'maguelo', 'arret'];

  /* Un nombre positif ou nul, sinon null (vide, texte, négatif). */
  function lire(v) {
    if (typeof v === 'string') v = v.trim() === '' ? NaN : Number(v.trim().replace(',', '.'));
    return typeof v === 'number' && isFinite(v) && v >= 0 ? v : null;
  }
  /* Enlève le bruit des décimales d'une somme. */
  function net(x) { return Math.round(x * 1e6) / 1e6; }
  function minutes(t) {
    var m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(String(t || ''));
    if (!m) return null;
    var x = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), d = new Date(x);
    return d.getUTCDate() === +m[3] && d.getUTCMonth() === +m[2] - 1 && +m[4] < 24 && +m[5] < 60 ? x / 6e4 : null;
  }
  function fin(depuis, jours) {
    var debut = minutes(depuis);
    if (debut === null) return null;
    var d = new Date(Math.round(debut + jours * 1440) * 6e4);
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 16);
  }
  function lireRecette(r) {
    if (!r) return null;
    var vl = lire(r.rationVL), paille = lire(r.paille), zeo = lire(r.zeo);
    return vl > 0 && paille !== null && zeo !== null ? { rationVL: vl, paille: paille, zeo: zeo } : null;
  }
  function sansRecette() { return M.erreur('RECETTE', 'La recette de la prépa manque ou elle est incomplète.'); }

  M.prepaVitalac = function (e) {
    e = e || {};
    var r = lireRecette(e.recette), vaches = lire(e.vaches), jours = lire(e.jours), conso = lire(e.consoHeure);
    if (!r) return sansRecette();
    if (vaches === null) return M.erreur('VACHES', 'Combien de vaches en prépa ?');
    if (DUREES.indexOf(jours) < 0) return M.erreur('JOURS', 'Choisis ½, 1, 1,5 ou 2 jours.');
    /* chaque poids arrondi comme partout : 5 kg à partir de 100, sinon 0,5 */
    var ration = M.arrondi(net(vaches * jours * r.rationVL)), paille = M.arrondi(net(vaches * jours * r.paille)), zeo = M.arrondi(net(vaches * jours * r.zeo));
    return {
      ok: true, mode: 'M7', rationKg: ration, pailleKg: paille, zeoKg: zeo, total: net(ration + paille + zeo),
      /* minutes de ration en moins pour les VL : seule la ration VL est prélevée sur elles */
      moinsMin: conso > 0 ? ration / conso * 60 : null,
      jusqua: fin(e.depuis, jours)
    };
  };

  M.prepaInverse = function (e) {
    e = e || {};
    var r = lireRecette(e.recette), vaches = lire(e.vaches), kg = lire(e.kgRation);
    if (!r) return sansRecette();
    if (!(vaches > 0)) return M.erreur('VACHES', 'Combien de vaches en prépa ?');
    if (kg === null) return M.erreur('KG', 'Combien de kilos de ration ?');
    var jours = kg / (vaches * r.rationVL);
    return { ok: true, mode: 'M7', jours: jours, jusqua: fin(e.depuis, jours) };
  };

  /* La ligne au plus grand « du » déjà commencé ; à date égale, la dernière écrite gagne. Aucune : arrêt. */
  M.modeDuLot = function (lignes, box, dateIso) {
    var jour = String(dateIso || '').slice(0, 10), choix = null;
    if (minutes(jour + 'T00:00') !== null && Array.isArray(lignes)) {
      lignes.forEach(function (l) {
        if (!l || l.box !== box) return;
        var du = String(l.du || '').slice(0, 10);
        if (minutes(du + 'T00:00') === null || du > jour) return;
        if (!choix || du >= choix.du) choix = { mode: l.mode, du: du };
      });
    }
    if (!choix) return { mode: 'arret', du: '', source: 'defaut' };
    /* un mode inconnu ne fait jamais revenir un ancien mode : arrêt */
    return { mode: MODES.indexOf(choix.mode) < 0 ? 'arret' : choix.mode, du: choix.du, source: 'base' };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
