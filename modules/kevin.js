/* Module « Partie Kevin » (v0.4) – chiffres financiers lus EN DIRECT dans l'API Partie Kevin
   (Apps Script séparé, compte arvorik.bzh). Voir docs/kevin.md.
   Deux écrans dans ce fichier :
   - ARVORIK.modules.kevin          : rôle kevin seulement (MCA de toute la ferme par défaut, coût par lot, propositions,
                                      rations, alertes des 30 derniers jours, journal) ;
   - ARVORIK.modules.nutritionniste : rôle nutritionniste : rations + analyses + lait, JAMAIS de MCA, de prix ni de coût (K1).
   Aucun lien personnel dans ce fichier : le lien du tableau de bord privé vient de l'API (propriété PK_TABLEAU_URL).
   RÈGLE : aucun chiffre n'est gardé. Pas d'IndexedDB, pas de localStorage, pas de cache du service worker.
   Les données sont redemandées à chaque affichage et effacées de l'écran quand l'appli passe en arrière-plan.
   Seul le JETON personnel est gardé sur le téléphone de la personne (comme le lien personnel de l'appli).
   Ce fichier ne contient aucun vrai chiffre : en mode démo, tout est inventé et marqué « exemple ». */
window.ARVORIK = window.ARVORIK || {modules: {}};
window.ARVORIK.modules = window.ARVORIK.modules || {};
(function () {
'use strict';

const CLE_JETON = 'arvorik_jeton_partie_kevin';   // le jeton seulement, jamais un chiffre
const DELAI_MS = 25000;
const MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/* ---------- petits outils (ceux du socle s'ils existent) ---------- */
const escL = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const frL = (n, d = 0) => Number(n).toLocaleString('fr-FR', {minimumFractionDigits: d, maximumFractionDigits: d});
const outils = ctx => ({esc: (ctx && ctx.esc) || escL, fr: (ctx && ctx.fr) || frL});
const cfg = () => window.ARVORIK_CONFIG || {};
const estDemo = () => !String(cfg().kevinApiUrl || '').trim();
const nombre = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
const jeton = {
  lire() { try { return localStorage.getItem(CLE_JETON) || ''; } catch (e) { return ''; } },
  ecrire(j) { try { localStorage.setItem(CLE_JETON, j); } catch (e) { /* navigation privée */ } },
  oublier() { try { localStorage.removeItem(CLE_JETON); } catch (e) { /* rien */ } }
};
function moisLong(m) { const [a, mm] = String(m || '').split('-'); return mm ? MOIS_COURT[Number(mm) - 1] + ' ' + a : String(m || ''); }
function dateFr(d) { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4]}` : String(d || ''); }

/* ---------- appel de l'API Partie Kevin : POST texte (pas de jeton dans l'adresse), jamais de cache ---------- */
async function appeler(action, donnees = {}) {
  if (estDemo()) { await new Promise(r => setTimeout(r, 120)); return nettoyerNutri(DEMO.reponse(action, donnees)); }
  const j = jeton.lire();
  if (!j) { const e = new Error('Pas de jeton'); e.code = 'sans_jeton'; throw e; }
  const ctrl = new AbortController(), minuteur = setTimeout(() => ctrl.abort(), DELAI_MS);
  let r;
  try {
    r = await fetch(cfg().kevinApiUrl, {
      method: 'POST', body: JSON.stringify({...donnees, action, jeton: j}),
      headers: {'Content-Type': 'text/plain;charset=utf-8'},
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow', signal: ctrl.signal
    });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'L\'API Partie Kevin ne répond pas (25 s). Réessaie.' : 'Pas de réseau : les chiffres de la Partie Kevin ne sont jamais gardés hors ligne.');
  } finally { clearTimeout(minuteur); }
  let rep;
  try { rep = await r.json(); } catch (e) { throw new Error('Réponse illisible de l\'API Partie Kevin.'); }
  if (!rep.ok) { const e = new Error(rep.erreur || 'Erreur inconnue'); e.code = rep.code; throw e; }
  return nettoyerNutri(rep);
}
/* K1 : un nutritionniste ne voit jamais d'argent. L'API retire déjà ces champs ; l'écran les retire aussi (filet de sécurité). */
const ARGENT = /eur|prix|co[uû]t|mca|marge|montant|tarif|_ht$|ttc|tva|facture/i;
function sansArgent(o) {
  if (Array.isArray(o)) return o.map(sansArgent);
  if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).filter(([k]) => !ARGENT.test(k)).map(([k, v]) => [k, sansArgent(v)]));
  return typeof o === 'string' && /€|\d+[.,]\d{2}\s*(eur|e)\b/i.test(o) ? '(texte retiré : il contenait un montant)' : o;
}
function nettoyerNutri(rep) { return rep && rep.qui && rep.qui.role === 'nutritionniste' ? sansArgent(rep) : rep; }

/* ---------- données de démonstration : INVENTÉES, marquées « exemple » ---------- */
const DEMO = (() => {
  const auj = new Date();
  const iso = d => d.toISOString().slice(0, 10);
  const moisAvant = n => { const d = new Date(auj.getFullYear(), auj.getMonth() - n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const mca = [];
  for (let i = 12; i >= 1; i--) {   // 12 mois terminés, valeurs inventées
    const k = 12 - i, base = 300 + 20 * Math.sin(k / 2);
    ['Ferme', 'Bréhand', 'Plessala'].forEach((site, s) => { if (site === 'Plessala' && k < 9) return;   // exemple : Plessala depuis 3 mois
      mca.push({
      mois: moisAvant(i), site, mca_reelle_eur_1000l: Math.round(base - s * 6), mca_prix_constant_eur_1000l: Math.round(base - 12 + 4 * Math.cos(k) - s * 3),
      mca_eur_vl_jour: Math.round((base / 100) * 100) / 100, cout_alim_eur_1000l: Math.round(140 - 5 * Math.sin(k) + s * 4),
      lait_livre_l: site === 'Plessala' ? 60000 + 500 * k : 600000 + 1000 * k - s * 100000, nb_vl_moyen: site === 'Plessala' ? 22 : 200 + k - s * 30, source: 'exemple'
    }); });
  }
  const hier = iso(new Date(auj.getTime() - 864e5));
  const lots = [['Bréhand', 'VL', 2.9, 200], ['Bréhand', 'Prépa vêlage', 2.1, 20], ['Maguelo', 'Maguelo taries', 1.2, 25],
    ['Bréhand', 'Génisses hangar', 1.4, 60], ['Plémy', 'Génisses Plémy', 1.1, 45], ['Bréhand', 'Veaux', 1.6, 40], ['Plessala', 'VL Plessala', 3.1, 22]];
  const cout_lot = {demande: iso(auj), date: hier, du_jour: false, lignes: lots.map(l => ({date: hier, site: l[0], lot: l[1], animaux: l[3],
    cout_eur_ht_animal_jour: l[2], cout_eur_ht_lot_jour: Math.round(l[2] * l[3]), complet: l[1] === 'Veaux' ? 'non' : 'oui', source: 'exemple'}))};
  const propositions = {lignes: [
    {id_proposition: 'P-20261201-VI-01', lot: 'VL', cout_eur_ht_animal_jour: 2.95, cout_ration_actuelle_eur_ht_animal_jour: 2.9, ecart_eur_ht_animal_jour: 0.05, complet: 'oui', source: 'exemple'},
    {id_proposition: 'P-20261125-LG-01', lot: 'VL', cout_eur_ht_animal_jour: 2.8, cout_ration_actuelle_eur_ht_animal_jour: 2.9, ecart_eur_ht_animal_jour: -0.1, complet: 'oui', source: 'exemple'},
    {id_proposition: 'P-20261125-LG-02', lot: 'Prépa vêlage', cout_eur_ht_animal_jour: 2.2, source: 'exemple'}
  ]};
  const alertes = {jours: 30, lignes: [
    {date: iso(auj), type: 'MCA', niveau: 'attention', texte: 'Exemple : MCA du mois en baisse de plus de 5 %.'},
    {date: hier, type: 'contrat', niveau: 'info', texte: 'Exemple : un contrat d\'aliment finit dans 90 jours.'}
  ]};
  const rations = {date: hier, lignes: [   // rations distribuées : quantités seulement (aucun prix)
    {code_lot: 'VL_BREHAND', code_ferme: 'A130', aliment: 'Maïs ensilage (exemple)', kg_brut_animal_j: 38, kg_ms_animal_j: 15},
    {code_lot: 'VL_BREHAND', code_ferme: 'A127', aliment: 'Ensilage d\'herbe (exemple)', kg_brut_animal_j: 12, kg_ms_animal_j: 2.4},
    {code_lot: 'VL_BREHAND', code_ferme: 'A027', aliment: 'Tourteau de soja (exemple)', kg_brut_animal_j: 2.5, kg_ms_animal_j: 2.2},
    {code_lot: 'GEN_HANGAR', code_ferme: 'A115', aliment: 'Concentré génisses (exemple)', kg_brut_animal_j: 1.5, kg_ms_animal_j: 1.3}]};
  const h = (min) => { const d = new Date(auj.getTime() - min * 6e4); return iso(d) + ' ' + d.toTimeString().slice(0, 8); };
  const journal = {lignes: [
    {date_heure: h(5), qui: 'Kevin', role: 'kevin', action: 'resume', filtre: '', nb_lignes: 40, resultat: 'ok'},
    {date_heure: h(95), qui: 'Vitalac', role: 'nutritionniste', action: 'resume', filtre: '', nb_lignes: 30, resultat: 'ok'},
    {date_heure: h(97), qui: 'Vitalac', role: 'nutritionniste', action: 'journal', filtre: '', nb_lignes: 0, resultat: 'refusé : Cette demande n\'est pas ouverte pour ton accès.'},
    {date_heure: h(1500), qui: 'Le Gouessant', role: 'nutritionniste', action: 'cout_propositions', filtre: 'id=P-20261125-LG-01', nb_lignes: 1, resultat: 'ok'}
  ], par_personne: [
    {qui: 'Vitalac', role: 'nutritionniste', consultations: 7, refus: 1, derniere: h(95)},
    {qui: 'Le Gouessant', role: 'nutritionniste', consultations: 3, refus: 0, derniere: h(1500)}
  ]};
  const garde = (o, k) => Object.fromEntries(k.filter(x => x in o).map(x => [x, o[x]]));
  function mcaPour(droits) {
    const seulLait = !droits.includes('mca');
    const lignes = mca.map(l => seulLait ? garde(l, ['mois', 'site', 'lait_livre_l', 'nb_vl_moyen']) : l);
    return {lignes, sites: ['Ferme', 'Bréhand', 'Plessala'], site_defaut: 'Ferme', dernier_mois: moisAvant(1), seulement_lait: seulLait, nb_lignes: lignes.length};
  }
  let role = 'kevin', droitsNutri = ['rations', 'analyses', 'lait'];
  return {
    regler(r, d) { role = r; if (d) droitsNutri = d; },
    reponse(action) {
      const base = {ok: true, exemple: true, version: 'démo', lu_le: iso(new Date()) + ' ' + new Date().toTimeString().slice(0, 8), sheet_lu: 'exemple – chiffres inventés'};
      const droits = role === 'kevin' ? ['rations', 'mca', 'analyses', 'lait', 'prix'] : droitsNutri.filter(d => ['rations', 'analyses', 'lait'].includes(d));   // K1
      const qui = {prenom: role === 'kevin' ? 'Kevin' : 'Vitalac', role};
      if (action === 'moi') return {...base, qui, utilisateur: {...qui, droits}};
      if (action === 'journal') return {...base, qui, ...journal};
      if (action !== 'resume') return {...base, qui, lignes: []};
      const r = {...base, droits, qui};
      if (role === 'kevin') r.mca = mcaPour(droits);
      else if (droits.includes('lait')) r.lait = mcaPour(droits);
      if (droits.includes('rations')) r.rations = rations;
      if (role === 'kevin') { r.cout_lot = cout_lot; r.propositions = propositions; }
      if (droits.includes('analyses')) r.analyses = {lignes: [{date: hier, produit: 'Maïs silo (exemple)', ms_pct: 33, uf_kg_ms: 0.9, source: 'exemple'}]};
      if (role === 'kevin') { r.alertes = alertes; r.journal = journal; }
      else r.mon_journal = {lignes: journal.lignes.filter(l => l.qui === 'Vitalac')};
      return r;
    }
  };
})();

/* ---------- courbe MCA 12 mois (SVG, sans bibliothèque) ---------- */
function courbe(lignes, o, sansTableau) {
  const {esc, fr} = o;
  const S = [{k: 'mca_reelle_eur_1000l', nom: 'MCA prix payé', cls: 'kevin-s1'}, {k: 'mca_prix_constant_eur_1000l', nom: 'MCA prix de base constant', cls: 'kevin-s2'}]
    .filter(s => lignes.some(l => nombre(l[s.k]) !== null));
  if (lignes.length < 2 || !S.length) return '<p class="mut">Pas assez de mois pour une courbe.</p>';
  const W = 340, H = 170, g = 40, d = 10, h = 12, b = 26, n = lignes.length;
  const vals = lignes.flatMap(l => S.map(s => nombre(l[s.k]))).filter(v => v !== null);
  let min = Math.min(...vals), max = Math.max(...vals);
  const pas = Math.max(5, Math.pow(10, Math.floor(Math.log10(Math.max(max - min, 1)))) * (max - min > 50 ? 2 : 1));
  min = Math.floor(min / pas) * pas; max = Math.ceil(max / pas) * pas; if (max === min) max = min + pas;
  const X = i => g + (W - g - d) * (n === 1 ? 0.5 : i / (n - 1)), Y = v => h + (H - h - b) * (1 - (v - min) / (max - min));
  const graduations = []; for (let v = min; v <= max + 1e-9; v += pas) graduations.push(v);
  const garder = graduations.length > 5 ? graduations.filter((_, i) => i % Math.ceil(graduations.length / 4) === 0) : graduations;
  const grille = garder.map(v => `<line x1="${g}" x2="${W - d}" y1="${Y(v)}" y2="${Y(v)}" class="kevin-grille"/><text x="${g - 6}" y="${Y(v) + 4}" text-anchor="end" class="kevin-axe">${fr(v)}</text>`).join('');
  const etiquettes = lignes.map((l, i) => (i % 3 === (n - 1) % 3) ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" class="kevin-axe">${esc(moisLong(l.mois).replace(/ (\d{2})(\d{2})$/, ' $2'))}</text>` : '').join('');
  const traits = S.map(s => {
    const pts = lignes.map((l, i) => nombre(l[s.k]) === null ? null : [X(i), Y(nombre(l[s.k]))]);
    let dPath = '', ouvert = false;
    pts.forEach(p => { if (!p) { ouvert = false; return; } dPath += (ouvert ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); ouvert = true; });
    const der = [...pts].reverse().find(Boolean);
    return `<path d="${dPath}" class="kevin-trait ${s.cls}"/>${der ? `<circle cx="${der[0]}" cy="${der[1]}" r="4" class="kevin-point ${s.cls}"/>` : ''}`;
  }).join('');
  const legende = S.map(s => `<span class="kevin-leg"><i class="${s.cls}"></i>${esc(s.nom)}</span>`).join('');
  const tableau = `<details class="kevin-details"><summary>Voir le tableau</summary><table><thead><tr><th>Mois</th>${S.map(s => `<th class="num">${esc(s.nom)}</th>`).join('')}</tr></thead><tbody>`
    + lignes.map(l => `<tr><td>${esc(moisLong(l.mois))}</td>${S.map(s => `<td class="num">${nombre(l[s.k]) === null ? '—' : fr(l[s.k])}</td>`).join('')}</tr>`).join('') + '</tbody></table></details>';
  return `<div class="kevin-legende">${legende}<span class="mut">€/1 000 L</span></div>
    <div class="kevin-courbe" data-n="${n}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Courbe de la MCA sur ${n} mois">${grille}${etiquettes}${traits}
      <line class="kevin-viseur hide" y1="${h}" y2="${H - b}"/></svg><div class="kevin-bulle hide" role="status"></div></div>${sansTableau ? '' : tableau}`;
}
function brancherCourbe(el, lignes, o) {
  const boite = el.querySelector('.kevin-courbe'); if (!boite) return;
  const svg = boite.querySelector('svg'), viseur = boite.querySelector('.kevin-viseur'), bulle = boite.querySelector('.kevin-bulle');
  const n = lignes.length, W = 340, g = 40, d = 10;
  const montrer = ev => {
    const r = svg.getBoundingClientRect(); if (!r.width) return;
    const x = (ev.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(n - 1, Math.round((x - g) / ((W - g - d) / Math.max(n - 1, 1)))));
    const xi = g + (W - g - d) * (n === 1 ? 0.5 : i / (n - 1));
    viseur.setAttribute('x1', xi); viseur.setAttribute('x2', xi); viseur.classList.remove('hide');
    const l = lignes[i], f = v => nombre(v) === null ? '—' : o.fr(v) + ' €';
    bulle.innerHTML = `<b>${o.esc(moisLong(l.mois))}</b><br>Prix payé : ${f(l.mca_reelle_eur_1000l)}<br>Prix de base constant : ${f(l.mca_prix_constant_eur_1000l)}`;
    bulle.classList.remove('hide');
    bulle.style.left = Math.min(Math.max(xi * r.width / W - 70, 0), r.width - 150) + 'px';
  };
  svg.addEventListener('pointermove', montrer);
  svg.addEventListener('pointerdown', montrer);
  svg.addEventListener('pointerleave', () => { viseur.classList.add('hide'); bulle.classList.add('hide'); });
}

/* ---------- morceaux d'écran ---------- */
/* v0.5 : sites toujours proposés (calculs séparés par la Partie Kevin) ; « Ferme » = toute la ferme (K2) */
const SITES_PILOTAGE = ['Ferme', 'Bréhand', 'Plessala'];
function sitesDe(M) { const d = (M && M.sites && M.sites.length ? M.sites : [...new Set(((M && M.lignes) || []).map(l => l.site))]).filter(Boolean); return SITES_PILOTAGE.concat(d.filter(x => !SITES_PILOTAGE.includes(x))); }
function blocSites(R, etat, o) {
  const M = R.mca; if (!M || M.absent) return '';
  const sites = sitesDe(M), defaut = etat.siteDefaut || M.site_defaut || 'Ferme';
  if (!etat.site || !sites.includes(etat.site)) etat.site = sites.includes(defaut) ? defaut : sites[0];
  return `<div class="card kevin-sites"><div class="chips" role="group" aria-label="Site">${sites.map(s => `<button class="chip" data-kevin-site="${o.esc(s)}" aria-pressed="${s === etat.site}">${o.esc(s === 'Ferme' ? 'Toute la ferme' : s)}</button>`).join('')}</div>
    <p class="mut">Chiffres calculés séparément pour chaque site (Partie Kevin).</p></div>`;
}
function blocMca(R, etat, o) {
  const {esc, fr} = o, M = R.mca || R.lait;   // R.lait : nutritionniste (lait seulement, K1)
  if (!M) return '';
  if (M.absent) return `<div class="card"><h3>MCA</h3><p class="mut">Onglet MCA_mois absent du Sheet.</p></div>`;
  const sites = R.mca ? sitesDe(M) : (M.sites && M.sites.length ? M.sites : [...new Set(M.lignes.map(l => l.site))]).filter(Boolean);
  const defaut = etat.siteDefaut || M.site_defaut || 'Ferme';   // K2 : toute la ferme par défaut
  if (!etat.site || !sites.includes(etat.site)) etat.site = sites.includes(defaut) ? defaut : sites[0];
  const L = M.lignes.filter(l => l.site === etat.site).sort((a, b) => a.mois < b.mois ? -1 : 1).slice(-12);
  const der = L[L.length - 1], avant = L[L.length - 2];
  const puces = !R.mca && sites.length > 1 ? `<div class="chips" role="group" aria-label="Site">${sites.map(s => `<button class="chip" data-kevin-site="${esc(s)}" aria-pressed="${s === etat.site}">${esc(s)}</button>`).join('')}</div>` : '';
  const nomSite = etat.site === 'Ferme' ? 'toute la ferme' : etat.site;
  if (!der) return `<div class="card"><h3>MCA – ${esc(nomSite)}</h3>${puces}<p class="mut">Pas encore de chiffres pour ${esc(nomSite)} dans la Partie Kevin (le calcul de ce site est à ajouter par Claude Arvorik dans MCA_mois).</p></div>`;
  const ecart = (k) => { const a = nombre(der[k]), b = avant && nombre(avant[k]); if (a === null || b === null || !b) return ''; const p = (a - b) / Math.abs(b) * 100; return `<small class="${p <= -5 ? 'kevin-bas' : ''}">${p >= 0 ? '+' : '−'}${fr(Math.abs(p), 1)} % vs ${esc(moisLong(avant.mois))}</small>`; };
  const tuile = (titre, k, unite, dec, cls) => nombre(der[k]) === null ? '' : `<div class="tile ${cls || ''}"><span>${esc(titre)}</span><b>${fr(der[k], dec)}</b><span>${esc(unite)}</span>${ecart(k)}</div>`;
  if (M.seulement_lait) {
    const lait = `<table><thead><tr><th>Mois</th><th class="num">Lait livré (L)</th><th class="num">VL</th></tr></thead><tbody>${L.map(l => `<tr><td>${esc(moisLong(l.mois))}</td><td class="num">${nombre(l.lait_livre_l) === null ? '—' : fr(l.lait_livre_l)}</td><td class="num">${nombre(l.nb_vl_moyen) === null ? '—' : fr(l.nb_vl_moyen)}</td></tr>`).join('')}</tbody></table>`;
    return `<div class="card"><h3>Lait livré – ${esc(moisLong(der.mois))}</h3>${puces}<div class="tiles kevin-tuiles">${tuile('Lait livré', 'lait_livre_l', 'litres', 0) + tuile('VL traites (moyenne)', 'nb_vl_moyen', 'vaches', 0)}</div>${lait}</div>`;
  }
  /* v0.5 : MCA prix payé et MCA prix de base constant CÔTE À CÔTE, puis coût alimentaire €/1 000 L */
  const a = nombre(der.mca_reelle_eur_1000l), b = nombre(der.mca_prix_constant_eur_1000l), dif = a !== null && b !== null ? a - b : null;
  const cote = `<div class="kevin-cote">${tuile('MCA prix payé', 'mca_reelle_eur_1000l', '€ / 1 000 L', 0, 'kevin-paye')}${tuile('MCA prix de base constant', 'mca_prix_constant_eur_1000l', '€ / 1 000 L', 0, 'kevin-base')}</div>
    ${dif === null ? '' : `<p class="mut kevin-dif">Écart dû au prix du lait (payé − base) : <b>${dif >= 0 ? '+' : '−'}${fr(Math.abs(dif))} €</b> / 1 000 L</p>`}`;
  const autres = tuile('Coût alimentaire', 'cout_alim_eur_1000l', '€ / 1 000 L', 0, 'kevin-cout') + tuile('MCA par vache', 'mca_eur_vl_jour', '€ / VL / jour', 2) + tuile('Lait livré', 'lait_livre_l', 'litres', 0) + tuile('VL traites (moyenne)', 'nb_vl_moyen', 'vaches', 0);
  const num = (v, d) => nombre(v) === null ? '—' : fr(v, d || 0);
  const table = `<details class="kevin-details" open><summary>Mois par mois</summary><table class="kevin-table-mca"><thead><tr><th>Mois</th><th class="num">MCA prix payé</th><th class="num">MCA prix de base</th><th class="num">Écart</th><th class="num">Coût alim.</th></tr></thead><tbody>`
    + L.slice().reverse().map(l => { const x = nombre(l.mca_reelle_eur_1000l), y = nombre(l.mca_prix_constant_eur_1000l); return `<tr><td>${esc(moisLong(l.mois))}</td><td class="num">${num(x)}</td><td class="num">${num(y)}</td><td class="num">${x !== null && y !== null ? (x - y >= 0 ? '+' : '−') + fr(Math.abs(x - y)) : '—'}</td><td class="num">${num(l.cout_alim_eur_1000l)}</td></tr>`; }).join('')
    + '</tbody></table><p class="mut">€ / 1 000 L.</p></details>';
  return `<div class="card"><h3>MCA – ${esc(nomSite)} – ${esc(moisLong(der.mois))}</h3>${puces}
    ${cote}<div class="tiles kevin-tuiles">${autres}</div>
    <h3 class="kevin-sous">12 derniers mois</h3>${courbe(L, o, true)}${table}</div>`;
}
/* v0.5 : stocks et commandes à passer (base de la ferme, quantités seulement, jamais de prix) */
function blocStocks() { return window.ARVORIK.modules.stocks && typeof window.ARVORIK.modules.stocks.alertes === 'function' ? '<div class="card kevin-stocks" data-kevin-stocks><h3>Stocks et commandes à passer</h3><p class="mut">Lecture des stocks…</p></div>' : ''; }
async function remplirStocks(el, ctx, o) {
  const z = el.querySelector('[data-kevin-stocks]'); if (!z) return;
  let L = [];
  try { L = await window.ARVORIK.modules.stocks.alertes(ctx); } catch (e) { z.innerHTML = `<h3>Stocks et commandes à passer</h3><div class="alert w">${o.esc(e.message)}</div>`; return; }
  if (!z.isConnected) return;
  const cmd = L.filter(a => a.titre === 'Commande d\'aliment'), autres = L.filter(a => a.titre !== 'Commande d\'aliment');
  const cls = n => ({rouge: 'b', orange: 'w', jaune: 'i'}[n] || 'i');
  z.innerHTML = `<h3>Stocks et commandes à passer</h3>
    ${cmd.length ? cmd.map(a => `<div class="alert ${cls(a.niveau)} kevin-bord-${o.esc(a.niveau)}">${o.esc(a.texte)}</div>`).join('') : '<div class="alert o">Rien à commander pour l\'instant.</div>'}
    ${autres.length ? `<details class="kevin-details"><summary>Autres points stocks (${autres.length})</summary>${autres.map(a => `<div class="alert ${cls(a.niveau)}">${o.esc(a.titre)} : ${o.esc(a.texte)}</div>`).join('')}</details>` : ''}
    <div class="btns"><button class="btn" data-kevin-aller="stocks">Ouvrir les stocks</button></div>`;
  const b = z.querySelector('[data-kevin-aller]'); if (b && ctx && typeof ctx.aller === 'function') b.addEventListener('click', () => ctx.aller('stocks')); else if (b) b.remove();
}
/* v0.5 : site choisi : « Ferme » = tous les lots ; Plessala = lots du site Plessala ; Bréhand = les autres (Plémy, Maguelo compris) */
function lotDuSite(l, site) { const p = /plessala/i.test(String(l.site || '') + ' ' + String(l.lot || '')); return !site || site === 'Ferme' ? true : /plessala/i.test(site) ? p : !p; }
function blocCoutLot(R, o, site) {
  const {esc, fr} = o, C0 = R.cout_lot;
  if (!C0) return '';
  if (C0.absent || !C0.lignes.length) return `<div class="card"><h3>Coût par lot</h3><p class="mut">${C0.absent ? 'Onglet Cout_lot_jour absent.' : 'Pas encore de coût par lot.'}</p></div>`;
  const C = Object.assign({}, C0, {lignes: C0.lignes.filter(l => lotDuSite(l, site))});
  if (!C.lignes.length) return `<div class="card"><h3>Coût par lot – ${esc(site)}</h3><p class="mut">Pas de lot pour ${esc(site)} dans la Partie Kevin.</p></div>`;
  const partiel = C.lignes.some(l => String(l.complet || '').toLowerCase() === 'non');
  return `<div class="card"><h3>Coût par lot – ${esc(dateFr(C.date))}${site && site !== 'Ferme' ? ' – ' + esc(site) : ''}</h3>
    ${C.du_jour ? '' : `<p class="mut">Pas encore de chiffre aujourd'hui : derniers connus.</p>`}
    <table><thead><tr><th>Lot</th><th class="num">€ HT / animal / j</th><th class="num">€ HT / lot / j</th></tr></thead><tbody>
    ${C.lignes.map(l => `<tr><td>${esc(l.lot)}<small class="kevin-site">${esc(l.site || '')}${nombre(l.animaux) !== null ? ' · ' + fr(l.animaux) + ' an.' : ''}${String(l.complet || '').toLowerCase() === 'non' ? ' · <b>coût partiel</b>' : ''}</small></td>
      <td class="num">${nombre(l.cout_eur_ht_animal_jour) === null ? '—' : fr(l.cout_eur_ht_animal_jour, 2)}</td><td class="num">${nombre(l.cout_eur_ht_lot_jour) === null ? '—' : fr(l.cout_eur_ht_lot_jour)}</td></tr>`).join('')}
    </tbody></table>${partiel ? '<p class="mut">Coût partiel : un aliment du jour n\'a pas encore de prix.</p>' : ''}</div>`;
}
function blocPropositions(R, o) {
  const {esc, fr} = o, P = R.propositions;
  if (!P) return '';
  if (P.absent || !P.lignes.length) return `<div class="card"><h3>Propositions des nutritionnistes</h3><p class="mut">Aucune proposition chiffrée.</p></div>`;
  const qui = id => ({VI: 'Vitalac', LG: 'Le Gouessant', CO: 'Coréal'}[(String(id).match(/^P-\d{8}-([A-Z]{2})-/) || [])[1]] || '');
  const date = id => { const m = String(id).match(/^P[R]?-(\d{4})(\d{2})(\d{2})-/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  return `<div class="card"><h3>Propositions des nutritionnistes</h3>
    ${P.lignes.slice(0, 10).map(l => {
      const e = nombre(l.ecart_eur_ht_animal_jour);
      return `<div class="kevin-prop"><div><b>${esc([qui(l.id_proposition), l.lot].filter(Boolean).join(' · ') || l.id_proposition)}</b>
        <small>${esc(date(l.id_proposition))} · ${esc(l.id_proposition)}${String(l.complet || '').toLowerCase() === 'non' ? ' · coût partiel' : ''}</small></div>
        <div class="kevin-prop-c"><b>${nombre(l.cout_eur_ht_animal_jour) === null ? '—' : fr(l.cout_eur_ht_animal_jour, 2) + ' €'}</b><small>HT / animal / j</small>
        ${e === null ? '' : `<small class="${e > 0 ? 'kevin-bas' : 'kevin-haut'}">${e > 0 ? '+' : '−'}${fr(Math.abs(e), 2)} € vs ration actuelle</small>`}</div></div>`;
    }).join('')}</div>`;
}
function blocAlertes(R, o, jours) {
  const {esc} = o, A = R.alertes;
  if (!A) return '';
  const n = A.jours || jours || 30;   // K3 : 30 derniers jours
  const cls = n2 => ({urgent: 'b', attention: 'w', info: 'i'}[String(n2 || '').toLowerCase()] || 'w');
  return `<div class="card"><h3>Alertes <small class="mut">${esc(String(n))} derniers jours</small></h3>${A.lignes.length ? A.lignes.slice(0, 20).map(a => `<div class="alert ${cls(a.niveau)}"><b>${esc(a.type || 'Alerte')}</b> · ${esc(dateFr(a.date))}<br>${esc(a.texte)}</div>`).join('') : `<p class="mut">Aucune alerte sur ${esc(String(n))} jours.</p>`}</div>`;
}
/* K1 : rations distribuées (quantités, jamais de prix) */
function blocRations(R, o) {
  const {esc, fr} = o, Ra = R.rations;
  if (!Ra) return '';
  if (Ra.absent || !Ra.lignes.length) return `<div class="card"><h3>Rations</h3><p class="mut">${Ra.absent ? 'Onglet Rations absent.' : 'Pas encore de ration.'}</p></div>`;
  const lots = [...new Set(Ra.lignes.map(l => l.code_lot || l.lot || ''))];
  const num = (v, d) => nombre(v) === null ? '—' : fr(v, d);
  return `<div class="card"><h3>Rations – ${esc(dateFr(Ra.date))}</h3>${lots.map(lot => `<h4 class="kevin-sous">${esc(lot || 'Lot')}</h4>
    <table><thead><tr><th>Aliment</th><th class="num">kg brut / animal / j</th><th class="num">kg MS</th></tr></thead><tbody>
    ${Ra.lignes.filter(l => (l.code_lot || l.lot || '') === lot).map(l => `<tr><td>${esc(l.aliment || l.code_ferme)}<small class="kevin-site">${esc(l.code_ferme || '')}</small></td><td class="num">${num(l.kg_brut_animal_j, 1)}</td><td class="num">${num(l.kg_ms_animal_j, 1)}</td></tr>`).join('')}
    </tbody></table>`).join('')}<p class="mut">Quantités distribuées par animal et par jour.</p></div>`;
}
function lignesJournal(L, o, avecQui) {
  const {esc} = o;
  if (!L || !L.length) return '<p class="mut">Rien pour l\'instant.</p>';
  return `<table class="kevin-journal"><thead><tr><th>Heure exacte</th>${avecQui ? '<th>Qui</th>' : ''}<th>Quoi</th><th>Résultat</th></tr></thead><tbody>`
    + L.map(l => `<tr><td>${esc(dateFr(l.date_heure))}</td>${avecQui ? `<td>${esc(l.qui)}</td>` : ''}<td>${esc(l.action)}${l.filtre ? `<small class="kevin-site">${esc(l.filtre)}</small>` : ''}</td><td>${/^refus/.test(l.resultat) ? '<b class="kevin-bas">refusé</b>' : 'ok'}</td></tr>`).join('')
    + '</tbody></table>';
}
function blocJournalKevin(R, o) {
  const {esc, fr} = o, J = R.journal;
  if (!J) return '';
  const nutri = (J.par_personne || []).filter(p => p.role !== 'kevin');
  return `<div class="card"><h3>Journal des consultations</h3>
    <p class="mut">Chaque appel à la Partie Kevin est noté : qui, quoi, heure exacte.</p>
    ${nutri.length ? `<div class="kv">${nutri.map(p => `<span>${esc(p.qui)} <small class="kevin-site">dernière : ${esc(dateFr(p.derniere))}</small></span><b>${fr(p.consultations)} fois${p.refus ? ' · ' + fr(p.refus) + ' refus' : ''}</b>`).join('')}</div><p class="mut">Sur 30 jours.</p>` : '<p class="mut">Aucun nutritionniste sur 30 jours.</p>'}
    <details class="kevin-details"><summary>Dernières lignes</summary>${lignesJournal((J.lignes || []).slice(0, 15), o, true)}</details></div>`;
}
function blocAnalyses(R, o) {
  const {esc} = o, A = R.analyses;
  if (!A) return '';
  if (A.absent || !A.lignes.length) return `<div class="card"><h3>Analyses</h3><p class="mut">Pas encore d'analyses dans la Partie Kevin.</p></div>`;
  const cols = Object.keys(A.lignes[0]).filter(k => k !== 'source' && k !== 'date_maj').slice(0, 5);
  return `<div class="card"><h3>Analyses</h3><table><thead><tr>${cols.map(c => `<th>${esc(c.replace(/_/g, ' '))}</th>`).join('')}</tr></thead><tbody>${A.lignes.slice(0, 20).map(l => `<tr>${cols.map(c => `<td>${esc(c === 'date' ? dateFr(l[c]) : (l[c] ?? '—'))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* ---------- écran commun : jeton, chargement, erreurs, effacement ---------- */
function ecranJeton(el, o, qui, relancer, msg) {
  el.innerHTML = `<div class="kevin"><h2>${o.esc(qui)}</h2>
    <div class="card"><p>${msg ? `<b>${o.esc(msg)}</b><br>` : ''}Colle ici ton jeton personnel de la Partie Kevin.</p>
    <p class="mut">Kevin le trouve dans le Sheet « Partie Kevin – Accès et journal ». Le jeton reste sur ce téléphone. Les chiffres, jamais.</p>
    <label for="kevinJeton">Jeton</label><input id="kevinJeton" class="kevin-champ" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="text">
    <div class="btns"><button class="btn p" data-kevin="enregistrer">Enregistrer le jeton</button></div></div></div>`;
  el.querySelector('[data-kevin="enregistrer"]').addEventListener('click', () => {
    const v = el.querySelector('#kevinJeton').value.trim();
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(v)) { ecranJeton(el, o, qui, relancer, 'Ce jeton n\'a pas la bonne forme.'); return; }
    jeton.ecrire(v); relancer();
  });
}

function monter(el, ctx, cfgEcran) {
  const o = outils(ctx);
  const etat = el._kevinEtat || (el._kevinEtat = {site: null, n: 0});
  /* effacer les chiffres dès que l'appli passe en arrière-plan ; les redemander au retour */
  if (el._kevinNettoyer) el._kevinNettoyer();
  const effacer = () => { etat.n++; el.innerHTML = '<div class="kevin"><p class="mut">Chiffres effacés de l\'écran. Ils seront relus en direct.</p></div>'; };
  const surVisibilite = () => { if (document.visibilityState === 'hidden') effacer(); else if (el.isConnected && el.offsetParent !== null) charger(); };
  document.addEventListener('visibilitychange', surVisibilite);
  window.addEventListener('pagehide', effacer);
  el._kevinNettoyer = () => { document.removeEventListener('visibilitychange', surVisibilite); window.removeEventListener('pagehide', effacer); };

  async function charger() {
    const n = ++etat.n;
    /* K4 : la clé de Kevin est rangée dans les réglages PRIVÉS de la base (propriété de script) : on la demande à la base une fois. */
    if (!estDemo() && !jeton.lire() && cfgEcran.cleDeLaBase && ctx && typeof ctx.api === 'function') {
      try { const r = await ctx.api('kevin.jeton', {}); if (r && /^[A-Za-z0-9_-]{20,100}$/.test(String(r.jeton || ''))) jeton.ecrire(String(r.jeton)); } catch (e) { /* pas encore dans la base : saisie à la main */ }
      if (n !== etat.n) return;
    }
    if (!estDemo() && !jeton.lire()) { ecranJeton(el, o, cfgEcran.titre, charger); return; }
    el.innerHTML = `<div class="kevin"><h2>${o.esc(cfgEcran.titre)}</h2><div class="card" aria-busy="true"><p>Lecture en direct de la Partie Kevin…</p></div></div>`;
    let R;
    try { R = await appeler('resume', cfgEcran.params || {}); }
    catch (e) {
      if (n !== etat.n) return;
      if (e.code === 'sans_jeton' || e.code === 'jeton') { if (e.code === 'jeton') jeton.oublier(); ecranJeton(el, o, cfgEcran.titre, charger, e.code === 'jeton' ? e.message : ''); return; }
      el.innerHTML = `<div class="kevin"><h2>${o.esc(cfgEcran.titre)}</h2><div class="alert b">${o.esc(e.message)}</div><div class="btns"><button class="btn p" data-kevin="relire">Réessayer</button></div></div>`;
      el.querySelector('[data-kevin="relire"]').addEventListener('click', charger);
      return;
    }
    if (n !== etat.n) return;   // une lecture plus récente est partie entre-temps
    const dessiner = () => {
      el.innerHTML = `<div class="kevin">
        <div class="kevin-entete"><h2>${o.esc(cfgEcran.titre)}</h2><button class="btn" data-kevin="relire" aria-label="Relire les chiffres">Relire</button></div>
        ${R.exemple ? '<div class="kevin-exemple">EXEMPLE – chiffres inventés (mode démo). Aucun vrai chiffre.</div>' : ''}
        <p class="mut kevin-lu">Lu en direct à ${o.esc(String(R.lu_le || '').slice(11, 19))} · ${o.esc(R.sheet_lu || '')}. Rien n'est gardé sur ce téléphone.</p>
        ${cfgEcran.corps(R, etat, o)}
        <div class="card kevin-pied"><button class="btn" data-kevin="oublier">Oublier mon jeton sur ce téléphone</button></div>
      </div>`;
      el.querySelector('[data-kevin="relire"]').addEventListener('click', charger);
      el.querySelector('[data-kevin="oublier"]').addEventListener('click', () => { jeton.oublier(); R = null; charger(); });
      el.querySelectorAll('[data-kevin-site]').forEach(b => b.addEventListener('click', () => { etat.site = b.dataset.kevinSite; dessiner(); }));
      if (R.mca && !R.mca.seulement_lait) brancherCourbe(el, R.mca.lignes.filter(l => l.site === etat.site).sort((a, b) => a.mois < b.mois ? -1 : 1).slice(-12), o);
      remplirStocks(el, ctx, o);
    };
    dessiner();
  }
  charger();
}

/* ---------- les deux écrans ---------- */
const ICONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>';

window.ARVORIK.modules.kevin = {
  titre: 'Partie Kevin',
  icone: ICONE,
  groupe: 'kevin',
  roles: ['kevin'],
  tuile() { return {titre: 'Partie Kevin', sous: 'MCA, coût alimentaire, commandes – lus en direct', etat: 'ok'}; },   // aucun chiffre sur l'accueil
  rendre(el, ctx) {
    DEMO.regler('kevin');
    const reg = (k, d) => { try { return ctx && typeof ctx.reglage === 'function' ? ctx.reglage(k, d) : d; } catch (e) { return d; } };
    const jours = Number(reg('kevin.alertes_jours', 30)) || 30;   // K3
    monter(el, ctx, {
      titre: 'Partie Kevin', cleDeLaBase: true, params: {alertes_jours: jours},
      corps: (R, etat, o) => { etat.siteDefaut = reg('kevin.mca_site', 'Ferme');   // K2
        const lien = R.liens && /^https:\/\//.test(R.liens.tableau || '') ? R.liens.tableau : '';
        return blocSites(R, etat, o) + blocMca(R, etat, o) + blocStocks() + blocAlertes(R, o, jours) + blocCoutLot(R, o, etat.site) + blocPropositions(R, o) + blocRations(R, o) + blocJournalKevin(R, o)
          + `<div class="card"><h3>Tableau de bord privé</h3><p class="mut">Factures, prix, contrats : sur ton compte arvorik.bzh seulement.</p>
             ${lien ? `<a class="btn p kevin-lien" href="${o.esc(lien)}" target="_blank" rel="noopener noreferrer">Ouvrir le tableau de bord</a>` : '<p class="mut">Lien pas encore réglé (propriété PK_TABLEAU_URL de la Partie Kevin).</p>'}</div>`; }
    });
  },
  reglages: {mca_site: {defaut: 'Ferme', titre: 'Partie Kevin : site de la MCA montré d\'abord (Ferme = toute la ferme)'},
    alertes_jours: {defaut: 30, titre: 'Partie Kevin : alertes des N derniers jours'}},
  demo: {resume: () => { DEMO.regler('kevin'); return DEMO.reponse('resume'); }, journal: () => DEMO.reponse('journal')}
};

const NOMS_DROITS = {rations: 'rations', analyses: 'analyses', lait: 'lait livré'};   // K1 : jamais MCA, prix ni coût
window.ARVORIK.modules.nutritionniste = {
  titre: 'Nutritionniste',
  icone: ICONE,
  groupe: 'kevin',
  roles: ['nutritionniste'],
  tuile() { return {titre: 'Chiffres de la ferme', sous: 'ce que Kevin a ouvert, lu en direct', etat: 'ok'}; },
  rendre(el, ctx) {
    DEMO.regler('nutritionniste');
    monter(el, ctx, {
      titre: 'Nutritionniste',
      corps: (R, etat, o) => {
        const d = (R.droits || []).filter(x => NOMS_DROITS[x]);
        const ouvert = d.length ? d.map(x => NOMS_DROITS[x]).join(', ') : 'rien pour l\'instant';
        return `<div class="card"><p>Bonjour ${o.esc((R.qui || {}).prenom || '')}. Kevin t'a ouvert : <b>${o.esc(ouvert)}</b>.</p>
            <p class="mut">Chaque consultation est notée (qui, quoi, heure exacte). Kevin voit ce journal.</p></div>`
          + blocRations(R, o) + blocAnalyses(R, o) + blocMca({lait: R.lait}, etat, o)
          + `<div class="card"><h3>Ton journal</h3>${lignesJournal((R.mon_journal || {}).lignes, o, false)}</div>`;
      }
    });
  },
  demo: {resume: () => { DEMO.regler('nutritionniste'); return nettoyerNutri(DEMO.reponse('resume')); }}
};

/* pour les tests (aucune donnée) */
window.ARVORIK.modules.kevin._test = {estDemo, moisLong, dateFr, courbe, sansArgent, demo: DEMO};
})();
