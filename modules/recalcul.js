/* Arvorik – le recalcul pendant « Je charge » : pont entre le moteur et l'écran.
   Aucun kilo n'est jugé ni recalculé ici : tout vient du moteur (ARV_MOTEUR.suivreChargement). Ici on prépare ses entrées et on écrit les phrases.

   A.recalcul.calculer(t, ch, reglages)
     t : la tournée ({lignes: [{code, aliment, cible, ms, compensePar?, maxBrut?, categorie?, lot?}], plafond?, plafondMax, categories?, brutVache?, animaux, pct, jours, autreLot?})
     ch : le chargement ({lignes: [null | {net, cible, transfert, raison}], facteur?, regles?, sansComplement?, nonCompletables?: [codes],
       stocks?: {code: kg qui restent}, stocksA?: {code: kg chargés quand on l'a dit}})
     reglages : {regles (le réglage des consignes ; ch.regles passe devant), vaches (tournée des vaches), capMax, brutVache (kg bruts par vache et par jour),
       ecart(l, i, cible) → {moins, plus} (l'écart d'un aliment sans règle)}
     rend null si le moteur manque ou refuse (l'appelant garde alors son ancien calcul), sinon
     {cibles: [kg, dans l'ordre de t.lignes], charge, total, compromis, parRang, avis: [{n: 'b'|'w', texte, rajout?: {i, kg}}], cle, ouvrir: false, …}
   A.recalcul.ecran(zone, resultatDeCalculer, actions) : ouvert seulement par « Voir le calcul »
     actions (toutes facultatives) : rajouter(i, kg) « Je le rajoute » (i = rang dans t.lignes) · continuer() « Retour au chargement » ·
     plusPossible(code) et stock(code, kg) : l'écran a DÉJÀ noté dans ch et recalculé ; l'appelant n'a qu'à garder ch. */
(function () {
'use strict';
const racine = typeof window !== 'undefined' ? window : globalThis;
const A = racine.ARVORIK = racine.ARVORIK || {};

const moteur = () => racine.ARV_MOTEUR || (A.calculs && A.calculs.moteur) || null;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : null; };
const fr = (x, d = 1) => Number(x).toLocaleString('fr-FR', {maximumFractionDigits: d});
/* kilos d'un écart : au kilo près à partir de 10 kg */
const ecartTxt = x => fr(Math.abs(x), Math.abs(x) >= 10 ? 0 : 1) + ' kg';
const parVache = x => Math.abs(x) < 0.005 ? 'moins de 0,01 kg par vache' : Math.abs(x).toLocaleString('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' kg par vache';
const minus = n => /^\S[a-zà-ÿ]+([\s-]|$)/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n;
const de = n => (/^[aeiouyàâéèêëîïôöûüœh]/i.test(n) ? 'd’' : 'de ') + minus(n);

const codeDe = (l, i) => String(l.code || '') || 'L' + i;

/* kg bruts par vache et par jour : donnés, sinon retrouvés dans la tournée ; sinon null (on n'écrit alors aucun « par vache ») */
function brutParVache(t, r, prevu) {
  const donne = num(r.brutVache) || num(t.brutVache);
  if (donne > 0) return donne;
  const vaches = num(t.animaux), pct = num(t.pct), jours = num(t.jours) || 1;
  if (!(vaches > 0 && pct > 0)) return null;
  const x = (prevu - (num(t.autreLot && t.autreLot.kg) || 0)) / (vaches * pct * jours);
  return x >= 10 && x <= 120 ? x : null;   // hors de ces bornes, le « pct » de la tournée ne veut pas dire ce qu'on croit
}

/* les phrases, dans l'ordre : minéral en trop, à compléter, en trop, ce qui ne viendra plus, plafond. Un aliment chargé juste n'est jamais cité. */
function phrases(c, rang, plafondMax, sansVache) {
  const groupes = [[], [], [], []], cles = [];
  c.lignes.forEach(x => {
    const vache = sansVache || !(c.vachesJour > 0) ? '' : ', ' + parVache(x.ecartKgVache);
    let g, a;
    if (x.rouge) { g = 0; a = {n: 'b', texte: `${x.nom} : ${ecartTxt(x.ecartKg)} de trop. N’en rajoute pas.`}; }
    else if (x.complement) { g = 1; a = {n: 'w', texte: `${x.nom} : il manque ${ecartTxt(x.ecartKg)}.`, rajout: {i: rang[x.code], kg: x.aCharger}}; }
    else if (x.etat === 'exces') { g = 2; a = {n: 'w', texte: `${x.nom} : ${ecartTxt(x.ecartKg)} de trop${vache}.`}; }
    else if (x.etat === 'manque') { g = 3; a = {n: 'w', texte: `${x.nom} : ${ecartTxt(x.ecartKg)} en moins${vache}.`}; }
    else return;
    a.code = x.code;
    groupes[g].push(a);
    cles.push([x.code, x.complement ? 'rajout' : x.etat, x.charge].join(':'));
  });
  const avis = [].concat(...groupes);
  if (c.plafonne) {
    avis.push({n: 'w', texte: `${fr(plafondMax, 0)} kg au plus : le reste ${c.kApplique < 1 - 1e-9 ? 'a baissé' : 'monte moins'}.`});
    cles.push('plafond');
  }
  return {avis, cle: cles.join('|')};
}

function calculer(t, ch, reglages) {
  const M = moteur(), r = reglages || {};
  if (!M || ['suivreChargement', 'reglesChargement', 'regleAliment'].some(f => typeof M[f] !== 'function') || !t || !Array.isArray(t.lignes) || !ch) return null;
  const facteur = ch.facteur || 1, L = ch.lignes || [], regles = M.reglesChargement(ch.regles || r.regles);
  const depart = t.lignes.map(l => (num(l.cible) || 0) * facteur);
  /* ce que l'écran montrait au moment de charger : c'est à ça, pas au plan de départ, qu'on juge le chauffeur */
  const cibleVue = i => L[i] ? num(L[i].cible) ?? depart[i] : depart[i];
  const rangs = {}, plan = {}, montre = {};
  t.lignes.forEach((l, i) => {
    if (l.lot) return;   // additifs d'après le mélange (prépa…) : dose fixe, pas recalculée
    const code = codeDe(l, i);
    (rangs[code] = rangs[code] || []).push(i);
    plan[code] = (plan[code] || 0) + depart[i];
    montre[code] = (montre[code] || 0) + cibleVue(i);
  });
  const prevu = Object.values(plan).reduce((a, x) => a + x, 0);
  if (!(prevu > 0)) return null;
  const charge = code => rangs[code].reduce((a, i) => a + (L[i] ? num(L[i].net) || 0 : 0), 0);
  /* stock dit par le chauffeur : ce qui restait à ce moment-là, moins ce qu'il a chargé depuis */
  const stocks = {};
  Object.keys(ch.stocks || {}).forEach(code => {
    const n = num(ch.stocks[code]);
    if (!rangs[code] || n === null) return;
    const depuis = charge(code) - (num((ch.stocksA || {})[code]) || 0);
    stocks[code] = Math.max(0, n - Math.max(0, depuis));
  });
  /* une ligne pour le moteur par rang : le même aliment deux fois dans la tournée garde ses deux pesées */
  const nomme = (code, i) => rangs[code].length > 1 ? code + '#' + i : code;
  const rang = {}, codes = {};
  const lignes = [];
  t.lignes.forEach((l, i) => {
    if (l.lot) return;
    const code = codeDe(l, i), cle = nomme(code, i), pese = !!L[i];
    rang[cle] = i;
    codes[cle] = code;
    const categorie = (t.categories && t.categories[code]) || l.categorie;
    const regle = M.regleAliment({code: l.code, nom: l.aliment, categorie, lot: l.lot}, {vaches: !!r.vaches}, regles);
    const x = {code: cle, nom: l.aliment, cible: depart[i], charge: pese ? num(L[i].net) || 0 : null, montre: pese ? cibleVue(i) : null,
      transfert: pese ? num(L[i].transfert) || 0 : 0, regle, ms: num(l.ms) || 0,
      ferme: pese && (L[i].raison === 'pas chargé' || (ch.nonCompletables || []).includes(code))};
    if (!regle && typeof r.ecart === 'function') Object.assign(x, r.ecart(l, i, cibleVue(i)));
    const vers = l.compensePar && rangs[l.compensePar];
    if (vers && x.ms > 0) x.compensePar = nomme(l.compensePar, vers.find(k => !L[k]) ?? vers[0]);
    if (num(l.maxBrut) > 0) x.maxBrut = num(l.maxBrut);
    if (code in stocks) {   // aliment en double : le stock se partage entre les pesées qui restent à faire
      const libres = rangs[code].filter(k => !L[k]), tot = libres.reduce((a, k) => a + depart[k], 0);
      x.stock = !pese && libres.length > 1 && tot > 0 ? stocks[code] * depart[i] / tot : stocks[code];
    }
    lignes.push(x);
  });
  const brut = brutParVache(t, r, prevu / facteur);
  const plafondMax = num(t.plafondMax) || num(r.capMax) || 11000;
  const c = M.suivreChargement({lignes, plafond: num(t.plafond) || 10000, plafondMax, brutVache: brut || 0, regles, sansComplement: !!ch.sansComplement});
  if (!c || c.ok === false || !Array.isArray(c.lignes)) return null;

  const parRang = t.lignes.map(() => null);
  c.lignes.forEach(x => { parRang[rang[x.code]] = x; });
  const cibles = depart.map((x, i) => t.lignes[i].lot ? x : L[i] ? cibleVue(i) : parRang[i].aCharger);
  const dejaCharge = L.reduce((a, l) => a + (l ? num(l.net) || 0 : 0), 0);
  const additifs = t.lignes.reduce((a, l, i) => a + (l.lot ? (L[i] ? num(L[i].net) || 0 : depart[i]) : 0), 0);
  const {avis, cle} = phrases(c, rang, plafondMax, !brut);
  return {cibles, charge: dejaCharge, total: c.total + additifs, ouvrir: false, cle, avis, compromis: c, parRang,
    t, ch, reglages: r, rangs, codes, rang, depart: plan, montre, mineral: c.lignes.some(x => x.rouge), stocks, sansVache: !brut};
}

/* ---------- l'écran « Voir le calcul » ---------- */
function ecran(zone, donnees, actions) {
  const d = donnees, act = actions || {};
  if (!zone || !d || !d.compromis) return;
  const c = d.compromis, pese = i => (d.ch.lignes || [])[i];
  const ligne = cle => c.lignes.find(y => y.code === cle);
  let html = '';

  d.avis.filter(a => a.n === 'b').forEach(a => { html += `<div class="rc-mineral" role="alert"><b>${esc(a.texte)}</b></div>`; });
  html += '<div class="rc-phrase">Voici le calcul.</div>';

  c.lignes.filter(x => x.complement).forEach(x => {
    html += `<div class="rc-rajout" data-code="${esc(x.code)}"><div class="rc-q">Rajoute ${fr(x.aCharger)} kg ${esc(de(x.nom))}</div>
      <button type="button" class="rc-btn rc-oui" data-rajoute="${esc(x.code)}">Je le rajoute</button>
      <button type="button" class="rc-btn" data-plus="${esc(x.code)}">On ne peut plus en rajouter</button></div>`;
  });

  const aFaire = c.lignes.filter(x => !pese(d.rang[x.code]));
  html += '<div class="rc-carte">';
  if (aFaire.length) {
    html += '<table class="rc-tab"><caption>Ce qu’il te reste à charger</caption><thead><tr><th scope="col">Aliment</th><th scope="col">Avant</th><th scope="col">Après</th></tr></thead><tbody>' +
      aFaire.map(x => `<tr data-code="${esc(x.code)}"><td>${esc(x.nom)}</td><td>${fr(d.t.lignes[d.rang[x.code]].cible * (d.ch.facteur || 1))}</td><td><b>${fr(x.aCharger)} kg</b></td></tr>`).join('') + '</tbody></table>';
  }
  html += `<div class="rc-total"><span>Nouveau total</span><b>${fr(d.total)} kg</b></div></div>`;

  d.avis.filter(a => a.n !== 'b' && !a.rajout).forEach(a => {
    const x = a.code && ligne(a.code);
    html += `<div class="${x ? 'rc-ecart rc-' + x.etat : 'rc-avis'}">${esc(a.texte)}</div>`;
  });
  c.lignes.filter(x => x.etat === 'compense').forEach(x => { html += `<div class="rc-ecart rc-compense">${esc(x.nom)} : remplacé.</div>`; });

  const choix = [...new Set(c.lignes.filter(x => x.aCharger > 0).map(x => d.codes[x.code]))];
  if (choix.length) {
    html += `<button type="button" class="rc-btn" data-stock-ouvrir aria-expanded="false">Je n’ai plus assez de…</button>
      <div class="rc-stock" hidden><div class="rc-choix">${choix.map(code => `<button type="button" class="rc-btn" aria-pressed="false" data-stock="${esc(code)}">${esc(d.t.lignes[d.rangs[code][0]].aliment)}</button>`).join('')}</div>
      <label for="rc-kg">Combien de kg il te reste ?</label><input id="rc-kg" inputmode="numeric" autocomplete="off">
      <button type="button" class="rc-btn rc-oui" data-stock-ok>Refaire le calcul</button><div class="rc-msg" aria-live="polite"></div></div>`;
  }
  html += '<button type="button" class="rc-continue" data-continue>Retour au chargement</button>';
  zone.innerHTML = `<div class="rc">${html}</div>`;

  const un = s => zone.querySelector(s), tous = s => zone.querySelectorAll(s);
  const refaire = () => { const n = calculer(d.t, d.ch, d.reglages); if (n) ecran(zone, n, act); };
  tous('[data-rajoute]').forEach(b => b.addEventListener('click', () => {
    const cle = b.dataset.rajoute;
    if (typeof act.rajouter === 'function') act.rajouter(d.rang[cle], ligne(cle).aCharger);
  }));
  tous('[data-plus]').forEach(b => b.addEventListener('click', () => {
    const code = d.codes[b.dataset.plus], l = d.ch.nonCompletables = d.ch.nonCompletables || [];
    if (!l.includes(code)) l.push(code);
    refaire();
    if (typeof act.plusPossible === 'function') act.plusPossible(code);
  }));
  let choisi = null;
  un('[data-stock-ouvrir]')?.addEventListener('click', e => {
    const p = un('.rc-stock');
    p.hidden = !p.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!p.hidden));
    if (!p.hidden) p.scrollIntoView({block: 'nearest'});
  });
  tous('[data-stock]').forEach(b => b.addEventListener('click', () => {
    choisi = b.dataset.stock;
    tous('[data-stock]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  }));
  un('[data-stock-ok]')?.addEventListener('click', () => {
    const texte = un('#rc-kg').value.trim(), kg = /^\d+([.,]\d+)?$/.test(texte.replace(/\s/g, '')) ? num(texte) : null;
    if (!choisi) { un('.rc-msg').textContent = 'Touche d’abord l’aliment.'; return; }
    if (kg === null || kg > 20000) { un('.rc-msg').textContent = 'Tape les kg qui restent (0 s’il n’y en a plus).'; return; }
    const code = choisi;
    (d.ch.stocks = d.ch.stocks || {})[code] = kg;
    (d.ch.stocksA = d.ch.stocksA || {})[code] = d.rangs[code].reduce((a, i) => a + (pese(i) ? num(pese(i).net) || 0 : 0), 0);
    refaire();
    if (typeof act.stock === 'function') act.stock(code, kg);
  });
  un('[data-continue]').addEventListener('click', () => {
    d.ch.recalculVu = d.cle;
    if (typeof act.continuer === 'function') act.continuer();
  });
}

A.recalcul = {calculer, ecran, parVache};
if (typeof module !== 'undefined' && module.exports) module.exports = A.recalcul;
})();
