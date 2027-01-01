/* Arvorik – moteur de calcul, morceau « partage » : distribution nord / sud, minéral au plus, message au chauffeur.
   Fonctions pures, après base.js. Saisie fausse : {ok: false, code, message} (mineralMax rend null). */
(function (g) {
'use strict';
var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

var absent = v => v === undefined || v === null || v === '';
var lire = (v, defaut) => absent(v) ? defaut : M.nombre(v);

/* La mélangeuse complète avec ce qui reste à l'auge, les deux ensemble partagés nord / sud (35 % au nord par défaut).
   totalKg = la part des vaches seulement (box 3 déjà enlevée par l'appelant). Restes en kilos : l'appelant change les heures
   en kilos (heures × kg par heure ÷ 2 par couloir). */
function nordSud(o) {
  o = o || {};
  var total = lire(o.totalKg, null), rn = lire(o.resteNordKg, 0), rs = lire(o.resteSudKg, 0),
    part = lire(o.partNordPct, 35), pas = lire(o.pasKg, 50);
  if (total === null || !(total > 0)) return M.erreur('KG', 'Total de kilos illisible.');
  if (rn === null || rn < 0 || rs === null || rs < 0) return M.erreur('RESTE', 'Reste à l\'auge illisible.');
  if (part === null || part < 0 || part > 100) return M.erreur('PART', 'Part du nord illisible.');
  if (pas === null || !(pas > 0)) return M.erreur('PAS', 'Arrondi illisible.');
  var voulu = (total + rn + rs) * part / 100 - rn;   // ce qu'il faudrait mettre au nord, sans bornes
  var nord = Math.min(total, Math.max(0, Math.round(voulu / pas + 1e-9) * pas));
  var sud = Math.round((total - nord) * 100) / 100, alertes = [];
  if (voulu <= 1e-9) alertes.push(M.alerte('NORD_ASSEZ', 'orange', 'Il y en a déjà assez au nord : tout va au sud.'));
  else if (voulu >= total - 1e-9) alertes.push(M.alerte('SUD_ASSEZ', 'orange', 'Il y en a déjà assez au sud : tout va au nord.'));
  return {ok: true, nordKg: nord, sudKg: sud, nordTotalKg: nord + rn, sudTotalKg: sud + rs, alertes: alertes};
}

/* « pas plus de X kg » : la cible + 5 %, arrondie EN DESSOUS (5 kg dès 100, sinon 0,5) */
function mineralMax(cible, seuilPct) {
  var c = M.nombre(cible), s = lire(seuilPct, 5);
  if (c === null || c < 0 || s === null || s < 0) return null;
  var x = c * (100 + s) / 100, pas = x >= 100 - 1e-9 ? 5 : 0.5;
  return Math.floor(x / pas + 1e-9) * pas;
}

/* 8 000 kg (espace insécable) ; 9,5 kg sous 100 ; null si illisible */
function kgDit(v) {
  var x = M.nombre(v);
  if (x === null || x < 0) return null;
  if (x >= 100 || x % 1 === 0) return String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + ' kg';
  return String(Math.round(x * 10) / 10).replace('.', ',') + ' kg';
}

/* un lien personnel ne part jamais : aucun paramètre, ni clé ni démo */
var lienPersonnel = t => /\?|(cle|demo|jeton)\s*(=|%3d)/i.test(t);

/* {titre, total, lignes: [{nom, kg, deja?}], mineral?: {max}, nordKg?, sudKg?, tournee?: [{etape, nom?, kg}], lien?}
   Kilos nets seulement : jamais de cumul. Un chiffre illisible = aucun message. */
function message(o) {
  o = o || {};
  var illisible = () => M.erreur('MESSAGE', 'Message impossible : un chiffre ou un nom manque.');
  var lien = absent(o.lien) ? '' : String(o.lien).trim();
  if (lienPersonnel(lien) || /\s/.test(lien)) return M.erreur('LIEN', 'Ce lien ne doit pas être partagé.');
  var total = kgDit(o.total);
  if (absent(o.titre) || total === null || !Array.isArray(o.lignes) || !o.lignes.length) return illisible();
  var l = [o.titre + ' : ' + total, 'Kilos nets, dans cet ordre :'], n = 0, i, x, k;
  for (i = 0; i < o.lignes.length; i++) {
    x = o.lignes[i] || {};
    k = kgDit(x.kg);
    if (k === null || absent(x.nom)) return illisible();
    if (M.nombre(x.kg) === 0 && !x.deja) continue;   // rien à charger : pas de ligne « 0 kg »
    l.push(++n + '. ' + x.nom + ' : ' + k + (x.deja ? ' (déjà chargé)' : ''));
  }
  if (!n) return illisible();
  if (o.mineral) {
    k = kgDit(o.mineral.max);
    if (k === null) return illisible();
    l.push('Minéral : pas plus de ' + k + '.');
  }
  var couloirs = !absent(o.nordKg) || !absent(o.sudKg);
  if (couloirs) {
    var nord = kgDit(o.nordKg), sud = kgDit(o.sudKg);
    if (nord === null || sud === null) return illisible();
    l.push('Distribution : nord ' + nord + ', sud ' + sud + '.');
  }
  if (o.tournee && o.tournee.length) {
    var etapes = [];
    for (i = 0; i < o.tournee.length; i++) {
      x = o.tournee[i] || {};
      k = kgDit(x.kg);
      if (k === null || (x.etape !== 'paille' && absent(x.nom))) return illisible();
      etapes.push(x.etape === 'paille' ? 'recharge ' + k + ' de paille' : x.nom + ' ' + k);
    }
    l.push('Tournée : ' + etapes.join(', puis ') + '.');
  }
  l.push('Charge dans l\'appli, avec la photo de la balance.' + (lien ? ' ' + lien : ''),
    'Tu te trompes ? Arrête, et envoie ce que tu as chargé.',
    'À la fin, renvoie : kilos chargés, heure' + (couloirs ? ', kilos au nord' : '') + '.');
  var texte = l.join('\n');
  if (/(cle|jeton)\s*(=|%3d)/i.test(texte)) return M.erreur('LIEN', 'Ce lien ne doit pas être partagé.');
  return {ok: true, texte: texte};
}

Object.assign(M, {nordSud: nordSud, mineralMax: mineralMax, message: message});
})(typeof globalThis !== 'undefined' ? globalThis : this);
