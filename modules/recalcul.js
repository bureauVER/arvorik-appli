/* Arvorik – écran du recalcul (M4) pendant « Je charge ».
   Aucun calcul de ration ici : les kilos viennent du moteur (ARV_MOTEUR.compromis).

   A.recalcul.calculer(t, ch, reglages)
     t : la tournée ({lignes: [{code, aliment, cible, ms, compensePar?, categorie?, lot?}], plafondMax, categories?, brutVache?, animaux, pct, jours, autreLot?})
     ch : le chargement ({lignes: [null | {net, raison}], facteur?, nonCompletables?: [codes], stocks?: {code: kg qui restent}, recalculVu?})
     (ch.sansComplement : plus rien à rajouter, p. ex. mélange déjà fait)
     reglages : {capMax, seuilPct?, mineralPct?, codesFibre?, brutVache? (kg bruts par vache et par jour : à donner si on l'a)}
     rend null si le moteur manque ou refuse (l'appelant garde alors son ancien calcul), sinon
     {cibles: [kg, dans l'ordre de t.lignes], charge, total, ouvrir, compromis, cle, …ce que l'écran demande}
   A.recalcul.ecran(zone, resultatDeCalculer, actions)
     actions (toutes facultatives) : rajouter(i, kg) « Je le rajoute » (i = rang dans t.lignes) · continuer() « J'ai compris » ·
     plusPossible(code) et stock(code, kg) : l'écran a DÉJÀ noté dans ch et recalculé ; l'appelant n'a qu'à garder ch.
     « J'ai compris » note ch.recalculVu : le même écart ne rouvre pas l'écran (ouvrir = false). */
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

function categorie(t, l, code, r) {
  const c = (t.categories && t.categories[code]) || l.categorie;
  if (c) return c === 'fourrage' && /foin|paille/i.test(l.aliment) ? 'fibre' : c;
  if (/min[ée]ral|1700|vitacarte/i.test(l.aliment || '')) return 'mineral';
  const fibres = String(r.codesFibre || '').split(/[,;]\s*/).filter(Boolean);
  return (fibres.length ? fibres.includes(code) : /foin|paille/i.test(l.aliment || '')) ? 'fibre' : 'autre';
}

/* kg bruts par vache et par jour : donnés, sinon retrouvés dans la tournée ; sinon null (on n'écrit alors aucun « par vache ») */
function brutParVache(t, r, prevu) {
  const donne = num(r.brutVache) || num(t.brutVache);
  if (donne > 0) return donne;
  const vaches = num(t.animaux), pct = num(t.pct), jours = num(t.jours) || 1;
  if (!(vaches > 0 && pct > 0)) return null;
  const x = (prevu - (num(t.autreLot && t.autreLot.kg) || 0)) / (vaches * pct * jours);
  return x >= 10 && x <= 120 ? x : null;   // hors de ces bornes, le « pct » de la tournée ne veut pas dire ce qu'on croit
}

function calculer(t, ch, reglages) {
  const M = moteur(), r = reglages || {};
  if (!M || typeof M.compromis !== 'function' || !t || !Array.isArray(t.lignes) || !ch) return null;
  const facteur = ch.facteur || 1, L = ch.lignes || [];
  const depart = t.lignes.map(l => (num(l.cible) || 0) * facteur);
  const R = {ok: true, lignes: [], brutVache: 0}, cibles = {}, categories = {}, rangs = {}, pesees = [], nonCompletables = (ch.nonCompletables || []).slice(), stocks = {};
  t.lignes.forEach((l, i) => {
    if (l.lot) return;   // additifs d'après le mélange (prépa…) : dose fixe, pas recalculée
    const code = codeDe(l, i);
    if (!rangs[code]) {
      rangs[code] = [];
      cibles[code] = 0;
      categories[code] = categorie(t, l, code, r);
      const ligne = {code, nom: l.aliment, ordre: R.lignes.length + 1, ms: num(l.ms) || 0};
      if (l.compensePar && ligne.ms > 0) ligne.compensePar = l.compensePar;
      if (l.maxBrut > 0) ligne.maxBrut = l.maxBrut;   // le moteur dit s'il est dépassé
      R.lignes.push(ligne);
    }
    rangs[code].push(i);
    cibles[code] += depart[i];
    if (!L[i]) return;
    pesees.push({code, kg: num(L[i].net) || 0});
    if (L[i].raison === 'pas chargé') { stocks[code] = 0; if (!nonCompletables.includes(code)) nonCompletables.push(code); }
  });
  const charge = code => pesees.reduce((a, p) => a + (p.code === code ? p.kg : 0), 0);
  /* stock dit par le chauffeur : ce qui restait à ce moment-là, moins ce qu'il a chargé depuis */
  Object.keys(ch.stocks || {}).forEach(code => {
    const n = num(ch.stocks[code]);
    if (!rangs[code] || n === null) return;
    const depuis = charge(code) - (num((ch.stocksA || {})[code]) || 0);
    stocks[code] = Math.max(0, n - Math.max(0, depuis));
  });
  const prevu = depart.reduce((a, x, i) => a + (t.lignes[i].lot ? 0 : x), 0);
  if (!(prevu > 0)) return null;
  const brut = brutParVache(t, r, prevu / facteur);
  R.brutVache = brut || 1;
  const seuil = num(r.seuilPct) ?? 3;
  const plafond = Math.max(num(t.plafondMax) || num(r.capMax) || 11000, prevu);
  const c = M.compromis(R, {cibles, pesees, plafondMax: plafond, seuilPct: seuil, seuilMineralPct: num(r.mineralPct) ?? 5,
    categories, nonCompletables, stocks, sansComplement: !!ch.sansComplement});
  if (!c || c.ok === false || !Array.isArray(c.lignes)) return null;

  const par = {};
  c.lignes.forEach(x => { par[x.code] = x; });
  /* ce que l'écran montrait au moment de charger : c'est à ça, pas au plan de départ, qu'on juge le chauffeur */
  const cibleVue = i => L[i] ? num(L[i].cible) ?? depart[i] : depart[i];
  const montre = {};
  Object.keys(rangs).forEach(code => { montre[code] = rangs[code].reduce((a, i) => a + cibleVue(i), 0); });
  const gros = Object.keys(rangs).filter(code => {
    const x = charge(code), v = montre[code], tol = Math.max(10, v * (v < 100 ? 5 : 2) / 100);
    return v > 0 && x > v + tol && x > v * (1 + seuil / 100);
  });
  /* minéral (consigne 25) : rouge dès que le chargé dépasse « pas plus de X kg », X = cible montrée à la pesée + 5 %,
     arrondi en dessous ; même si le recalcul peut diluer, et jamais à cause d'un recalcul fait ensuite */
  const rouges = {};
  t.lignes.forEach((l, i) => {
    const code = codeDe(l, i);
    if (!L[i] || l.lot || categories[code] !== 'mineral' || typeof M.mineralMax !== 'function') return;
    const vue = cibleVue(i), max = M.mineralMax(vue, num(r.mineralPct) ?? 5), net = num(L[i].net) || 0;
    if (!(vue > 0) || max === null || !(net > max + 1e-9)) return;
    const x = rouges[code] = rouges[code] || {ecartKg: 0, ref: 0};
    x.ecartKg += net - vue; x.ref += vue;
  });
  const mineral = Object.keys(rouges).length > 0;
  const signales = c.lignes.filter(x => x.complement || ['exces', 'manque', 'compense'].includes(x.etat));
  const change = Math.abs((c.kApplique ?? 1) - 1) > 1e-9 || Object.keys(stocks).length > 0 || c.lignes.some(x => x.complement || x.etat === 'compense');
  /* rien ne change : on garde les kilos du plan tels quels (le moteur les arrondirait) */
  const nouv = depart.slice();
  Object.keys(rangs).forEach(code => {
    const x = par[code], libres = rangs[code].filter(i => !L[i]);
    if (!x || !change || !libres.length) return;
    const tot = libres.reduce((a, i) => a + depart[i], 0);
    libres.forEach(i => { nouv[i] = tot > 0 ? x.aCharger * depart[i] / tot : x.aCharger / libres.length; });
  });
  t.lignes.forEach((l, i) => { if (L[i] && L[i].cible !== undefined) nouv[i] = L[i].cible; });   // chargé : la cible montrée à sa pesée
  const reste = nouv.reduce((a, x, i) => a + (L[i] ? 0 : x), 0), dejaCharge = L.reduce((a, l) => a + (l ? num(l.net) || 0 : 0), 0);
  const additifs = t.lignes.reduce((a, l, i) => a + (l.lot ? (L[i] ? num(L[i].net) || 0 : depart[i]) : 0), 0);
  const total = change ? c.total + additifs : dejaCharge + reste;

  const cle = Object.keys(rouges).map(code => 'mineral:' + code + ':' + charge(code)).concat(signales.map(x => [x.code, x.complement ? 'rajout' : x.etat, x.charge].join(':')),
    gros.map(code => code + ':gros:' + charge(code))).filter(Boolean).join('|');
  return {cibles: nouv, charge: dejaCharge, total, ouvrir: !!cle && cle !== ch.recalculVu, compromis: c, cle,
    t, ch, reglages: r, rangs, depart: cibles, montre, gros, mineral, rouges, stocks, sansVache: !brut};
}

/* ---------- l'écran ---------- */
function phrase(d) {
  const par = code => d.compromis.lignes.find(x => x.code === code);
  const court = code => { const x = par(code), v = d.montre[code]; return `${x.nom} : ${fr(x.charge)} kg pour ${fr(v)}.`; };
  if (d.gros.length) return d.gros.filter(c => !d.rouges[c]).slice(0, 2).map(court).concat('Voici la suite.').join(' ');
  const court1 = d.compromis.lignes.find(x => x.charge && x.charge < d.montre[x.code] - 0.5 && (x.complement || x.etat === 'manque' || x.etat === 'compense'));
  if (court1) return court(court1.code) + ' Voici la suite.';
  const s = Object.keys(d.stocks).find(c => par(c) && d.stocks[c] < d.depart[c] - par(c).charge);
  if (s) return `${par(s).nom} : il en reste ${fr(d.stocks[s])} kg. Voici la suite.`;
  return 'Voici la suite.';
}
const estMineral = (d, code) => categorie(d.t, d.t.lignes[d.rangs[code][0]], code, d.reglages) === 'mineral';

function ligneReste(d, x) {
  const vache = d.sansVache ? '' : ' · ' + parVache(x.ecartKgVache);
  if (x.etat === 'compense') return (!d.sansVache && x.texte) || `${x.nom} : ${ecartTxt(x.ecartKg)} de moins, remplacé.`;
  /* minéral chargé juste, puis la ration a baissé : on ne le lui reproche pas */
  if (x.ecartKg > 0 && !d.rouges[x.code] && estMineral(d, x.code)) return `${x.nom} : bien chargé. La ration a baissé ensuite : ${ecartTxt(x.ecartKg)} de plus${vache}.`;
  return `${x.nom} : ${ecartTxt(x.ecartKg)} ${x.ecartKg > 0 ? 'en trop' : 'en moins'}${vache}.`;
}

function ecran(zone, donnees, actions) {
  const d = donnees, act = actions || {};
  if (!zone || !d || !d.compromis) return;
  const c = d.compromis, noms = d.t.lignes;
  let html = '';

  const mins = c.lignes.filter(x => d.rouges[x.code]);
  mins.forEach(x => {
    const {ecartKg, ref} = d.rouges[x.code];
    html += `<div class="rc-mineral" role="alert"><b>Minéral : ${ecartTxt(ecartKg)} de trop (+ ${fr(ecartKg / ref * 100, 0)} %)</b>` +
      `${d.sansVache || !(c.vachesJour > 0) ? '' : `<span>${parVache(ecartKg / c.vachesJour)}</span>`}<span>N’en rajoute pas.</span></div>`;
  });
  html += `<div class="rc-phrase">${esc(phrase(d))}</div>`;

  (c.alertes || []).filter(a => a.code === 'PLAFOND_ATTEINT' || a.code === 'CONTRAINTE')   // les autres alertes : redites par les lignes d'écart
    .forEach(a => { html += `<div class="rc-avis">${esc(a.texte)}</div>`; });

  c.lignes.filter(x => x.complement).forEach(x => {
    html += `<div class="rc-rajout" data-code="${esc(x.code)}"><div class="rc-q">Rajoute ${fr(x.aCharger)} kg ${esc(de(x.nom))}</div>
      <button type="button" class="rc-btn rc-oui" data-rajoute="${esc(x.code)}">Je le rajoute</button>
      <button type="button" class="rc-btn" data-plus="${esc(x.code)}">On ne peut plus en rajouter</button></div>`;
  });

  const aFaire = c.lignes.filter(x => !x.complement && d.rangs[x.code].some(i => !(d.ch.lignes || [])[i]));
  html += '<div class="rc-carte">';
  if (aFaire.length) {
    html += '<table class="rc-tab"><caption>Ce qu’il te reste à charger</caption><thead><tr><th scope="col">Aliment</th><th scope="col">Avant</th><th scope="col">Après</th></tr></thead><tbody>' +
      aFaire.map(x => `<tr data-code="${esc(x.code)}"><td>${esc(x.nom)}</td><td>${fr(d.depart[x.code])}</td><td><b>${fr(x.aCharger)} kg</b></td></tr>`).join('') + '</tbody></table>';
  }
  html += `<div class="rc-total"><span>Nouveau total</span><b>${fr(d.total)} kg</b></div></div>`;

  c.lignes.filter(x => ['exces', 'manque', 'compense'].includes(x.etat) && !mins.includes(x)).forEach(x => {
    html += `<div class="rc-ecart rc-${x.etat}">${esc(ligneReste(d, x))}</div>`;
  });
  const petits = c.lignes.filter(x => x.etat === 'negligeable' && Math.abs(x.ecartKg) >= 0.25 && !mins.includes(x));
  if (petits.length) html += `<div class="rc-petit">Négligeable : ${petits.map(x => esc(`${minus(x.nom)} ${x.ecartKg > 0 ? '+' : '−'} ${ecartTxt(x.ecartKg)}${d.sansVache ? '' : ` (${parVache(x.ecartKgVache)})`}`)).join(' ; ')}.</div>`;

  const choix = c.lignes.filter(x => x.aCharger > 0);
  if (choix.length) {
    html += `<button type="button" class="rc-btn" data-stock-ouvrir aria-expanded="false">Je n’ai plus assez de…</button>
      <div class="rc-stock" hidden><div class="rc-choix">${choix.map(x => `<button type="button" class="rc-btn" aria-pressed="false" data-stock="${esc(x.code)}">${esc(x.nom)}</button>`).join('')}</div>
      <label for="rc-kg">Combien de kg il te reste ?</label><input id="rc-kg" inputmode="numeric" autocomplete="off">
      <button type="button" class="rc-btn rc-oui" data-stock-ok>Refaire le calcul</button><div class="rc-msg" aria-live="polite"></div></div>`;
  }
  html += '<button type="button" class="rc-continue" data-continue>J’ai compris, je continue</button>';
  zone.innerHTML = `<div class="rc">${html}</div>`;

  const un = s => zone.querySelector(s), tous = s => zone.querySelectorAll(s);
  const refaire = () => { const n = calculer(d.t, d.ch, d.reglages); if (n) ecran(zone, n, act); };
  tous('[data-rajoute]').forEach(b => b.addEventListener('click', () => {
    const code = b.dataset.rajoute, x = c.lignes.find(y => y.code === code);
    const i = d.rangs[code].filter(k => (d.ch.lignes || [])[k]).pop();
    if (i !== undefined && typeof act.rajouter === 'function') act.rajouter(i, x.aCharger);
  }));
  tous('[data-plus]').forEach(b => b.addEventListener('click', () => {
    const code = b.dataset.plus, l = d.ch.nonCompletables = d.ch.nonCompletables || [];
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
    (d.ch.stocksA = d.ch.stocksA || {})[code] = c.lignes.find(y => y.code === code).charge;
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
