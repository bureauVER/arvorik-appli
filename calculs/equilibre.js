/* Arvorik – lot 2 – LE VOYANT D'ÉQUILIBRE (vert / orange / rouge). JS pur : navigateur et Node (tests). Mode d'emploi : docs/commande.md.
   C'est un CONSEIL : rien n'est bloqué. Seuils proposés, à faire relire par le nutritionniste.

   evaluer(lignes, ration, o)
     lignes = [{cle, nom, kg, ms}]        la mélangeuse (plan, ou kilos vraiment chargés)
     ration = [{cle, nom, ms, kgMS}]      la ration de base (kg de matière sèche par vache et par jour)
     o      = {reglages?, mineralVeillePct?}   mineralVeillePct : écart du minéral de la mélangeuse d'hier (le « ecartPct » rendu hier)
   → {ok: true, conseil: true, etat: 'vert' | 'orange' | 'rouge', titre, messages, regles: [{regle, etat, valeur, base, ecart, ecartPct, texte}], total, vachesJour}
     {ok: false, code, message} : on ne sait pas ; l'écran ne montre AUCUNE couleur.

   La règle de calcul : on divise par le total RÉEL. Vaches nourries = total de la mélangeuse ÷ kilos bruts par vache de la ration de base ;
   puis, pour chaque aliment, kg de matière sèche par vache. Un minéral juste dans une mélangeuse plus petite reste donc vert.
   Une ration de base déjà hors d'un seuil n'allume rien toute seule : on avertit seulement si la mélangeuse est moins bonne qu'elle. */
(function () {
'use strict';
const D = {};
const moteur = () => typeof module !== 'undefined' && module.exports && typeof require === 'function' ? require('./ration_depart.js') : window.ARVORIK.calculs.rationDepart;
/* [orange, rouge] ; clé du réglage de Kevin (config de l'écran) */
const REGLAGES = {fibre: [1.5, 1.0], orge: [0.5, 1.0], soja: [0.5, 1.0], mineralPct: [20, 40], mineralManque2j: 10, maisPct: [55, 58]};
const CLES = {fibre: 'melangeuse.equilibre_fibre', orge: 'melangeuse.equilibre_orge', soja: 'melangeuse.equilibre_soja', mineralPct: 'melangeuse.equilibre_mineral_pct',
  mineralManque2j: 'melangeuse.equilibre_mineral_2_jours_pct', maisPct: 'melangeuse.equilibre_mais_pct'};
const RANG = {vert: 0, orange: 1, rouge: 2}, EPS = 1e-9, PIRE = 0.05;   // PIRE : 50 g de matière sèche par vache (ou 0,05 point) = pareil que la base
const num = v => { const n = typeof v === 'number' ? v : Number(String(v === null || v === undefined || v === '' ? 'x' : v).replace(',', '.')); return isFinite(n) ? n : null; };
const fr = (x, d) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',').replace('-', '−'), signe = (x, d) => (x > 0 ? '+' : '') + fr(x, d);
const non = (code, message) => ({ok: false, code, message});

/* « 1,5 ; 1 » (texte du réglage) ou [1.5, 1] ; illisible ou à l'envers : le défaut. lire(cle) = valeur du réglage. */
function reglages(lire) {
  const R = {};
  Object.keys(REGLAGES).forEach(k => {
    const d = REGLAGES[k]; let v; try { v = lire ? lire(CLES[k]) : undefined; } catch (e) { v = undefined; }
    if (!Array.isArray(d)) { const n = num(v); R[k] = n !== null && n > 0 ? n : d; return; }
    const l = (Array.isArray(v) ? v : String(v === undefined || v === null ? '' : v).split(/[;\/]/)).map(num);
    R[k] = l.length === 2 && l.every(x => x !== null && x > 0) && (d[0] > d[1] ? l[0] >= l[1] : l[0] <= l[1]) ? l : d;
  });
  return R;
}

function evaluer(lignes, ration, o) {
  const M = moteur(), s = Object.assign({}, REGLAGES, o && o.reglages), B = [], L = [];
  for (const a of ration || []) {
    const ms = num(a.ms), kgMS = num(a.kgMS); if (kgMS === 0) continue;
    if (!(ms > 0 && ms <= 100) || !(kgMS > 0)) return non('RATION', 'Ration de base illisible (' + (a.nom || a.aliment || a.cle) + ').');
    B.push({cle: String(a.cle), nom: a.nom || a.aliment, ms, kgMS, role: M.role(a)});
  }
  if (!B.length) return non('RATION', 'La ration de base est vide.');
  for (const a of lignes || []) {
    const kg = num(a.kg), b = B.find(x => x.cle === String(a.cle)), ms = num(a.ms) || (b && b.ms), nom = a.nom || a.aliment || (b && b.nom) || a.cle; if (kg === 0) continue;
    if (!(kg > 0)) return non('KG', nom + ' : poids illisible.');
    if (!(ms > 0 && ms <= 100)) return non('MS', nom + ' : matière sèche inconnue.');
    L.push({kg, ms, role: b ? b.role : M.role(Object.assign({}, a, {nom}))});
  }
  const total = L.reduce((t, l) => t + l.kg, 0); if (!(total > 0)) return non('VIDE', 'La mélangeuse est vide.');
  const brut = B.reduce((t, b) => t + b.kgMS * 100 / b.ms, 0), vaches = total / brut;
  const deMel = r => L.reduce((t, l) => t + (l.role === r ? l.kg * l.ms / 100 : 0), 0) / vaches, deBase = r => B.reduce((t, b) => t + (b.role === r ? b.kgMS : 0), 0);
  const tMel = L.reduce((t, l) => t + l.kg * l.ms / 100, 0) / vaches, tBase = B.reduce((t, b) => t + b.kgMS, 0), regles = [];
  const noter = (regle, etat, valeur, base, texte) => regles.push({regle, etat, valeur: Math.round(valeur * 100) / 100, base: Math.round(base * 100) / 100, ecart: Math.round((valeur - base) * 100) / 100,
    ecartPct: base > 0 ? Math.round((valeur / base - 1) * 1000) / 10 : null, texte: etat === 'vert' ? '' : texte});
  const niveau = (x, [orange, rouge]) => x > rouge + EPS ? 'rouge' : x > orange + EPS ? 'orange' : 'vert';
  const ms = ' kg de matière sèche par vache';

  let v = deMel('fibre'), b = deBase('fibre');
  if (b > 0) noter('fibre', v < b - PIRE ? niveau(-v, [-s.fibre[0], -s.fibre[1]]) : 'vert', v, b, 'Pas assez de foin et de paille : ' + fr(v, 1) + ms + ', au lieu de ' + fr(b, 1) + '.');
  v = deMel('orge'); b = deBase('orge');
  noter('orge', niveau(v - b, s.orge), v, b, 'Trop d\'orge : ' + signe(v - b, 1) + ms + '.');
  v = deMel('soja'); b = deBase('soja');
  noter('soja', niveau(Math.abs(v - b), s.soja), v, b, (v > b ? 'Trop' : 'Pas assez') + ' de soja : ' + signe(v - b, 1) + ms + '.');
  v = deMel('mineral'); b = deBase('mineral');
  if (b > 0) {
    const e = (v / b - 1) * 100, veille = num(o && o.mineralVeillePct), deux = veille !== null && veille < -s.mineralManque2j - EPS && e < -s.mineralManque2j - EPS;
    noter('mineral', deux ? 'rouge' : niveau(Math.abs(e), s.mineralPct), v, b, (e > 0 ? 'Trop' : 'Pas assez') + ' de minéral : ' + signe(e, 0) + ' %' + (deux ? ', deux jours de suite' : '') + '.');
  }
  v = deMel('mais') / tMel * 100; b = deBase('mais') / tBase * 100;
  noter('mais', v > b + PIRE ? niveau(v, s.maisPct) : 'vert', v, b, 'Beaucoup de maïs : ' + fr(v, 0) + ' % de la matière sèche, au lieu de ' + fr(b, 0) + ' %.');

  const etat = regles.reduce((x, r) => RANG[r.etat] > RANG[x] ? r.etat : x, 'vert');
  return {ok: true, conseil: true, etat, titre: {vert: 'Équilibre bon', orange: 'Équilibre à surveiller', rouge: 'Équilibre mauvais'}[etat],
    messages: regles.filter(r => r.etat !== 'vert').sort((x, y) => RANG[y.etat] - RANG[x.etat]).map(r => r.texte), regles, total: Math.round(total * 10) / 10, vachesJour: Math.round(vaches * 10) / 10};
}

Object.assign(D, {REGLAGES, CLES, reglages, evaluer});
if (typeof module !== 'undefined' && module.exports) module.exports = D;
if (typeof window !== 'undefined') { const A = window.ARVORIK = window.ARVORIK || {}; (A.calculs = A.calculs || {}).equilibre = D; }
})();
