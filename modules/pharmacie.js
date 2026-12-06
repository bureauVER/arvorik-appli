/* Module Pharmacie – appli Arvorik v0.5 (contrat des modules : docs/socle.md ; ce module : docs/pharmacie.md).
   Stock par produit, décompte automatique à partir des traitements relus dans l'export Horizon « Traitements saisis »
   (côté serveur : apps-script/Pharmacie.gs + Sante.gs), seuil mini et alertes, inventaire mensuel par photo de l'armoire,
   liste de commande préparée. Le valideur (réglage sante.valideurs, Xavier) commande à la clinique : l'appli prépare la liste,
   n'envoie rien. Droits : salariés = voir le stock, signaler un produit presque vide ; valideur = inventaire, commande,
   produits ; Kevin = tout + coûts.
   COÛTS : seulement sur le téléphone de Kevin, lus à la demande dans la Partie Kevin (action pharmacie_prix, son jeton),
   jamais gardés (ni localStorage, ni file hors réseau, ni cache), effacés quand l'appli passe en arrière-plan.
   Aucun prix, aucun identifiant de fichier dans ce fichier (dépôt public). Démo : produits et chiffres INVENTÉS. */
(function () {
'use strict';
const ARV = (self.ARVORIK = self.ARVORIK || {});
ARV.modules = ARV.modules || {};

const CLE_ETAT = 'arvorik_pharmacie_etat', CLE_ALERTES = 'arvorik_pharmacie_alertes', CLE_JETON_PK = 'arvorik_jeton_partie_kevin';
const escP = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const numP = s => { if (typeof s === 'number') return isFinite(s) ? s : null; const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
const frP = (n, d = 2) => n === null || n === undefined || n === '' ? '–' : Number(n).toLocaleString('fr-FR', {maximumFractionDigits: d});
const normP = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const LS = {lire(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, ecrire(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* plein */ } }};
const estKevin = u => ['kevin', 'admin'].includes(String((u || {}).role || '').toLowerCase());
const UNITES = ['flacon', 'ml', 'injecteur', 'tube', 'seringue', 'bolus', 'dose', 'sachet', 'boîte', 'comprimé', 'unité'];
const COULEUR = {rupture: 'rouge', sous_seuil: 'orange', ok: 'vert', inconnu: 'bleu'};
const LIBELLE = {rupture: 'épuisé', sous_seuil: 'sous le seuil', ok: 'ok', inconnu: 'pas encore compté'};
function reglageP(ctx, cle, def) { try { const v = ctx && typeof ctx.reglage === 'function' ? ctx.reglage(cle, def) : def; return v === undefined || v === null || v === '' ? def : v; } catch (e) { return def; } }
function valideurs(ctx) {
  const def = ((ARV.modules.sante && ARV.modules.sante.reglages) || {})['sante.valideurs'];
  const v = reglageP(ctx, 'sante.valideurs', def ? def.defaut : '');
  return (Array.isArray(v) ? v : String(v || '').split(/\s*[;,]\s*/)).map(x => String(x).trim()).filter(Boolean);
}
function estValideur(ctx, u) { return estKevin(u) || /^(chef|responsable)$/i.test(String((u || {}).role || '')) || valideurs(ctx).map(normP).includes(normP((u || {}).prenom)); }

/* ---------- coûts (Kevin seul) : consommation de la ferme × prix de la Partie Kevin, calculés sur le téléphone, jamais gardés ---------- */
function coutsPharmacie(conso, prix) {
  const p = {};
  (prix || []).forEach(x => { const k = normP(x.produit || x.nom); if (k) p[k] = x; });
  const totaux = {}, lignes = (conso || []).map(c => {
    const x = p[normP(c.produit)] || p[normP(c.id)] || null, pu = x ? numP(x.prix_eur_ht_unite ?? x.prix) : null;
    const memeUnite = !x || !x.unite || normP(x.unite).replace(/s$/, '') === normP(c.unite).replace(/s$/, '');
    const cout = pu !== null && memeUnite ? Math.round(c.quantite * pu * 100) / 100 : null;
    if (cout !== null) totaux[c.mois] = Math.round(((totaux[c.mois] || 0) + cout) * 100) / 100;
    return {mois: c.mois, produit: c.produit, quantite: c.quantite, unite: c.unite, prix: pu, cout, note: !x ? 'pas de prix dans la Partie Kevin' : !memeUnite ? 'prix par ' + x.unite + ', stock en ' + c.unite : ''};
  });
  return {lignes, totaux};
}
const cfgK = () => (self.ARVORIK_CONFIG || {});
async function appelPK(action, donnees) {
  const url = String(cfgK().kevinApiUrl || '').trim();
  if (!url) return demoPK(action);
  let jeton = ''; try { jeton = localStorage.getItem(CLE_JETON_PK) || ''; } catch (e) { jeton = ''; }
  if (!jeton) throw new Error('Pas de jeton de la Partie Kevin sur ce téléphone : ouvre d\'abord « Partie Kevin ».');
  const r = await fetch(url, {method: 'POST', body: JSON.stringify(Object.assign({}, donnees || {}, {action, jeton})), headers: {'Content-Type': 'text/plain;charset=utf-8'},
    cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow'});
  const j = await r.json();
  if (!j.ok) throw new Error(j.erreur || 'Partie Kevin : erreur');
  return j;
}
/* démo de la Partie Kevin : prix INVENTÉS, calculés (aucun prix réel dans ce dépôt) */
function demoPK(action) {
  if (action !== 'pharmacie_prix') return {ok: true, lignes: []};
  return {ok: true, exemple: true, lignes: DEMO.produits.map((p, i) => ({produit: p.nom, unite: p.unite, prix_eur_ht_unite: Math.round((3 + 4.5 * i) * 100) / 100, date: '2026-12-01', source: 'EXEMPLE (inventé)'}))};
}

/* ---------- démo (produits et chiffres INVENTÉS) ---------- */
const DEMO = {
  produits: [
    {id: 'PH001', nom: 'Mamivet (démo)', unite: 'injecteur', contenance: '', unite_contenance: '', seuil: 4, vise: 12, alias: 'MAMIVET FORTE', stock: 3},
    {id: 'PH002', nom: 'Pneumovac (démo)', unite: 'flacon', contenance: 100, unite_contenance: 'ml', seuil: 1, vise: 3, alias: '', stock: 1.8},
    {id: 'PH003', nom: 'Calcibol (démo)', unite: 'bolus', contenance: '', unite_contenance: '', seuil: 4, vise: 10, alias: '', stock: 0},
    {id: 'PH004', nom: 'Produit D (démo)', unite: 'tube', contenance: '', unite_contenance: '', seuil: 2, vise: 0, alias: '', stock: null}],
  commandes: [], inventaireMois: false,
  inconnus: [{date: '2026-12-05', animal: '9903', produit: 'Produit inconnu X', dose: '10 cc', raison: 'produit pas dans la pharmacie'}]
};
const statutDemo = p => p.stock === null ? 'inconnu' : p.stock <= 0 ? 'rupture' : p.stock <= p.seuil ? 'sous_seuil' : 'ok';
const DEMO_API = {
  etat: (d, ctx) => {
    const produits = DEMO.produits.map(p => ({id: p.id, nom: p.nom, unite: p.unite, stock: p.stock, seuil: p.seuil, vise: p.vise, statut: statutDemo(p), contenance: p.contenance, unite_contenance: p.unite_contenance, alias: p.alias,
      inventaire: p.stock === null ? null : {date: '2026-12-01', quantite: p.stock}}));
    if (!estValideur(ctx, (ctx || {}).utilisateur)) return {produits: produits.map(p => ({id: p.id, nom: p.nom, unite: p.unite, stock: p.stock, seuil: p.seuil, statut: p.statut})), valideur: false};
    const enCours = {}; DEMO.commandes.filter(c => c.statut === 'commandée').forEach(c => { enCours[c.produit_id] = c.commandee; });
    const commande = produits.filter(p => (p.statut === 'rupture' || p.statut === 'sous_seuil') && !enCours[p.id])
      .map(p => ({id: p.id, produit: p.nom, stock: p.stock, seuil: p.seuil, unite: p.unite, statut: p.statut, quantite: Math.max(1, Math.ceil((p.vise || 2 * p.seuil) - Math.max(p.stock || 0, 0)))}));
    return {produits, valideur: true, kevin: estKevin((ctx || {}).utilisateur), commande, commandes: DEMO.commandes.filter(c => c.statut === 'commandée'), inconnus: DEMO.inconnus,
      inventaire_mois: DEMO.inventaireMois, depuis: '2026-12-01', mouvements: []};
  },
  produit: d => { let p = DEMO.produits.find(x => x.id === d.id); if (!p) { p = {id: 'PH' + String(DEMO.produits.length + 1).padStart(3, '0'), stock: null}; DEMO.produits.push(p); }
    Object.assign(p, {nom: d.nom, unite: d.unite, contenance: d.contenance, unite_contenance: d.unite_contenance, seuil: numP(d.seuil) || 0, vise: numP(d.vise) || 0, alias: d.alias || ''}); return {enregistre: true, id: p.id}; },
  inventaire: d => { if (!d.photo && !d.raison) throw new Error("Prends la photo de l'armoire, ou dis pourquoi tu ne peux pas.");
    const ecarts = []; (d.comptes || []).forEach(c => { const p = DEMO.produits.find(x => x.id === c.id); if (!p) return; if (p.stock !== null && p.stock !== numP(c.quantite)) ecarts.push(p.nom + ' : compté ' + c.quantite + ', calculé ' + p.stock); p.stock = numP(c.quantite); });
    DEMO.inventaireMois = true; return {enregistre: true, ecarts, photo: !!d.photo}; },
  entree: d => { const p = DEMO.produits.find(x => x.id === d.id); p.stock = (p.stock || 0) + numP(d.quantite); return {enregistre: true}; },
  commander: d => { const l = []; (d.lignes || []).forEach(x => { const p = DEMO.produits.find(y => y.id === x.id); if (!p) return; DEMO.commandes.push({id: 'C' + Date.now().toString(36) + l.length, produit_id: p.id, produit: p.nom, quantite: numP(x.quantite), unite: p.unite, statut: 'commandée', commandee: new Date().toISOString().slice(0, 10)}); l.push(p.nom + ' : ' + x.quantite + ' ' + p.unite); });
    return {enregistre: true, texte: 'Commande pharmacie (' + new Date().toLocaleDateString('fr-FR') + ') :\n' + l.join('\n')}; },
  recu: d => { const c = DEMO.commandes.find(x => x.id === d.commande); c.statut = 'reçue'; const p = DEMO.produits.find(x => x.id === c.produit_id); p.stock = (p.stock || 0) + c.quantite; return {enregistre: true}; },
  signaler: (d, ctx) => ({enregistre: true, a: valideurs(ctx)}),
  decompter: () => ({import: {fichiers: [{fichier: 'export du jour (démo)'}], nouvelles: 0}, decompte: {sorties: 0, inconnus: DEMO.inconnus.length, depuis: '2026-12-01'}}),
  consommation: () => { const m = k => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - k); return d.toISOString().slice(0, 7); };
    return {lignes: [0, 1, 2].flatMap(k => DEMO.produits.slice(0, 3).map((p, i) => ({mois: m(k), id: p.id, produit: p.nom, unite: p.unite, quantite: (i + 1) * (3 - k) + (p.unite === 'flacon' ? 0.4 : 0), traitements: (i + 2) * (3 - k)})))}; },
  alertes: (d, ctx) => {
    const e = DEMO_API.etat(d, ctx); if (!e.valideur) return {alertes: []};
    const enCours = {}; DEMO.commandes.filter(c => c.statut === 'commandée').forEach(c => { enCours[c.produit_id] = c.commandee; });
    const out = [];
    e.produits.forEach(p => {
      if (p.statut === 'rupture') out.push({id: 'pharma_rupture_' + p.id, module: 'pharmacie', niveau: enCours[p.id] ? 'bleu' : 'rouge', titre: 'Pharmacie : ' + p.nom + ' épuisé', sous: enCours[p.id] ? 'commandé' : 'à commander à la clinique', lien: 'pharmacie?onglet=commande'});
      if (p.statut === 'sous_seuil') out.push({id: 'pharma_seuil_' + p.id, module: 'pharmacie', niveau: enCours[p.id] ? 'bleu' : 'orange', titre: 'Pharmacie : ' + p.nom + ' sous le seuil', sous: 'stock ' + frP(p.stock) + ' ' + p.unite + ' / seuil ' + p.seuil, lien: 'pharmacie?onglet=commande'});
    });
    if (!e.inventaire_mois) out.push({id: 'pharma_inventaire', module: 'pharmacie', niveau: 'jaune', titre: 'Inventaire de la pharmacie du mois', sous: "photo de l'armoire + comptage", lien: 'pharmacie?onglet=inventaire'});
    if (e.inconnus.length) out.push({id: 'pharma_inconnus', module: 'pharmacie', niveau: 'jaune', titre: e.inconnus.length + ' traitement Horizon pas décompté', sous: 'produit ou dose à vérifier', lien: 'pharmacie?onglet=produits'});
    return {alertes: out};
  }
};
let CTX_DEMO = null, EFFACER = null;
if (typeof document !== 'undefined' && typeof addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && EFFACER) EFFACER(); });
  addEventListener('pagehide', () => { if (EFFACER) EFFACER(); });
}

const ONGLETS = [{id: 'stock', titre: 'Stock'}, {id: 'inventaire', titre: 'Inventaire', v: true}, {id: 'commande', titre: 'Commande', v: true}, {id: 'produits', titre: 'Produits', v: true}, {id: 'couts', titre: 'Coûts', k: true}];
let ONGLET = 'stock', ETAT = null;

ARV.modules.pharmacie = {
  titre: 'Pharmacie',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 8v8M8 12h8"/></svg>',
  groupe: 'sante',
  roles: ['salarie', 'kevin'],
  css: true,
  reglages: {
    'pharmacie.depuis': {defaut: '', defautTexte: 'vide = date du premier inventaire', titre: 'Pharmacie : décompter les traitements Horizon à partir de cette date (AAAA-MM-JJ)'}
  },
  tuile(ctx) {
    const u = (ctx && ctx.utilisateur) || {}, e = LS.lire(CLE_ETAT);
    const n = e && e.prenom === u.prenom ? (e.produits || []).filter(p => p.statut === 'rupture' || p.statut === 'sous_seuil').length : 0;
    const r = e && e.prenom === u.prenom ? (e.produits || []).some(p => p.statut === 'rupture') : false;
    return {titre: 'Pharmacie', sous: n ? n + ' produit' + (n > 1 ? 's' : '') + ' à commander' : 'Stock des médicaments', etat: r ? 'alerte' : n ? 'a_faire' : 'ok', badge: n ? String(n) : ''};
  },
  /* pour « Ma journée » : pharmacie sous le seuil, épuisée, inventaire du mois, traitements pas décomptés (valideur et Kevin) */
  async alertes(ctx) {
    const u = (ctx && ctx.utilisateur) || {};
    if (ctx && ctx.demo) CTX_DEMO = ctx;
    try {
      const r = await ctx.api('pharmacie.alertes', {}), l = ((r && r.alertes) || []).filter(a => a && a.titre);
      LS.ecrire(CLE_ALERTES, {prenom: u.prenom, quand: Date.now(), l});
      return l;
    } catch (e) { const c = LS.lire(CLE_ALERTES); return c && c.prenom === u.prenom ? c.l : []; }
  },
  rendre(el, ctx) {
    if (ctx.demo) CTX_DEMO = ctx;
    const p = ctx.params || {};
    if (p.onglet && ONGLETS.some(o => o.id === p.onglet)) ONGLET = p.onglet;
    vue(el, ctx).afficher();
  },
  demo: {},
  _outils: {coutsPharmacie, estValideur, DEMO_API}
};
Object.keys(DEMO_API).forEach(k => { const f = (d, c) => DEMO_API[k](d || {}, c || CTX_DEMO); ARV.modules.pharmacie.demo[k] = f; ARV.modules.pharmacie.demo['pharmacie.' + k] = f; });

function vue(el, ctx) {
  const esc = ctx.esc || escP, u = ctx.utilisateur || {}, kevin = estKevin(u), val = estValideur(ctx, u);
  const api = (a, d) => ctx.api('pharmacie.' + a, d || {});
  const bandeau = (m, n) => { if (ctx.bandeau) ctx.bandeau(m, n); };
  let couts = null;   // coûts de Kevin : en mémoire seulement, effacés quand l'appli passe en arrière-plan
  EFFACER = () => { couts = null; const z = el.querySelector('#ph-couts'); if (z && z.innerHTML) z.innerHTML = '<div class="mut">Chiffres effacés (appli en arrière-plan). Touche « Voir les coûts ».</div>'; };

  function tete(titre) {
    const l = ONGLETS.filter(o => (!o.v || val) && (!o.k || kevin));
    return `<div class="ph-tete"><div class="mut">Santé · pharmacie</div><h2>${esc(titre)}</h2></div>
      <nav class="ph-onglets">${l.map(o => `<button type="button" class="ph-onglet" data-o="${o.id}" aria-pressed="${ONGLET === o.id}">${esc(o.titre)}</button>`).join('')}</nav>`;
  }
  async function charger() {
    try { ETAT = await api('etat', {}); LS.ecrire(CLE_ETAT, {prenom: u.prenom, quand: Date.now(), produits: (ETAT.produits || []).map(p => ({id: p.id, nom: p.nom, unite: p.unite, stock: p.stock, seuil: p.seuil, statut: p.statut}))}); }
    catch (e) { const c = LS.lire(CLE_ETAT); ETAT = c && c.prenom === u.prenom ? {produits: c.produits, horsReseau: c.quand, valideur: false} : {produits: [], erreur: e.message || String(e)}; }
    try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'pharmacie'}})); } catch (e) { /* rien */ }
  }
  async function afficher() {
    if (!val && ONGLET !== 'stock') ONGLET = 'stock';
    if (!kevin && ONGLET === 'couts') ONGLET = 'stock';
    el.innerHTML = `<div class="ph">${tete('Pharmacie')}<div class="mut">Chargement…</div></div>`;
    await charger();
    ({stock: ecranStock, inventaire: ecranInventaire, commande: ecranCommande, produits: ecranProduits, couts: ecranCouts})[ONGLET]();
  }
  const carte = p => `<div class="card ph-prod ${COULEUR[p.statut] || ''}"><div class="ph-prod-h"><b>${esc(p.nom)}</b><span class="badge ${p.statut === 'rupture' ? 'b' : p.statut === 'sous_seuil' ? 'w' : p.statut === 'ok' ? 'o' : ''}">${esc(LIBELLE[p.statut] || p.statut)}</span></div>
      <div>Stock : <b>${p.stock === null ? '?' : esc(frP(p.stock))}</b> ${esc(p.unite)} · seuil ${esc(frP(p.seuil))}${p.vise ? ' · visé ' + esc(frP(p.vise)) : ''}</div>
      ${p.inventaire ? `<div class="mut">Compté le ${esc(String(p.inventaire.date).split('-').reverse().join('/'))} : ${esc(frP(p.inventaire.quantite))}</div>` : ''}
      ${val ? '' : `<button type="button" class="btn petit" data-sig="${esc(p.id)}">Presque vide ? Prévenir ${esc(valideurs(ctx).join(', '))}</button>`}</div>`;
  function ecranStock() {
    const l = (ETAT.produits || []).slice().sort((a, b) => ['rupture', 'sous_seuil', 'inconnu', 'ok'].indexOf(a.statut) - ['rupture', 'sous_seuil', 'inconnu', 'ok'].indexOf(b.statut) || a.nom.localeCompare(b.nom));
    el.innerHTML = `<div class="ph">${tete('Stock de la pharmacie')}
      ${ETAT.erreur ? `<div class="alert w">${esc(ETAT.erreur)}</div>` : ''}${ETAT.horsReseau ? `<div class="alert w">Pas de réseau : stock du ${esc(new Date(ETAT.horsReseau).toLocaleString('fr-FR'))}.</div>` : ''}
      <div class="ph-info">Le stock baisse tout seul avec les traitements saisis dans Horizon (export du matin). C'est ${esc(valideurs(ctx).join(', ') || 'Kevin')} qui commande à la clinique.</div>
      ${l.length ? l.map(carte).join('') : '<div class="alert i">Aucun produit encore. ' + (val ? 'Ajoute-les dans l\'onglet « Produits ».' : '') + '</div>'}
      ${val ? `<div class="ph-barre"><button type="button" class="btn" data-act="decompter">Relire Horizon et décompter</button>${ETAT.depuis ? `<span class="mut">Décompte depuis le ${esc(String(ETAT.depuis).split('-').reverse().join('/'))}</span>` : '<span class="mut">Le décompte commence au premier inventaire.</span>'}</div>
        ${(ETAT.inconnus || []).length ? `<div class="card ph-prod jaune"><b>Traitements Horizon pas décomptés</b>${ETAT.inconnus.map(x => `<div class="mut">${esc(String(x.date).split('-').reverse().join('/'))} · ${esc(x.animal)} · ${esc(x.produit)} · ${esc(x.dose)} : ${esc(x.raison)}</div>`).join('')}
          <div class="mut">Ajoute le nom Horizon au produit (onglet Produits), ou l'unité de la dose.</div></div>` : ''}` : ''}
      <div id="ph-msg"></div></div>`;
    brancher();
  }
  function ecranInventaire() {
    const l = ETAT.produits || [];
    el.innerHTML = `<div class="ph">${tete('Inventaire du mois')}
      ${ETAT.inventaire_mois ? '<div class="alert o">Inventaire de ce mois déjà fait. Tu peux en refaire un (il devient le nouveau point de départ).</div>' : '<div class="alert i">Une fois par mois : la photo de l\'armoire, puis le compte de chaque produit.</div>'}
      <div class="card"><div id="ph-photo"></div></div>
      ${l.map(p => `<label class="ph-ligne"><span><b>${esc(p.nom)}</b><small>calculé : ${p.stock === null ? '?' : esc(frP(p.stock))} ${esc(p.unite)}</small></span>
        <input class="champ ph-nb" inputmode="decimal" data-compte="${esc(p.id)}" value="${p.stock === null ? '' : esc(String(p.stock).replace('.', ','))}" aria-label="Compté : ${esc(p.nom)}"><span>${esc(p.unite)}</span></label>`).join('')}
      <div id="ph-msg"></div><button type="button" class="btn p ph-gros" data-act="inventaire">Enregistrer l'inventaire</button></div>`;
    brancher();
    const z = el.querySelector('#ph-photo'), etat = {photo: null, raison: null};
    el._inv = etat;
    const rs = reglageP(ctx, 'photos.raisons', 'Appareil en panne ; Urgence ; Autre');
    const opts = {cle: 'armoire', titre: "Photo de l'armoire à pharmacie", aide: 'Portes ouvertes, toutes les étagères visibles.', exemples: 'pharmacie_armoire', categories: [], obligatoire: 'presque', envoyer: false,
      raisons: Array.isArray(rs) ? rs : String(rs).split(/\s*;\s*/).filter(Boolean),
      surChange: r => { etat.photo = r && r.photo; etat.raison = r && !r.photo ? r.raison : null; }};
    if (typeof ctx.photoEtape === 'function') Promise.resolve(ctx.photoEtape(z, opts)).then(opts.surChange).catch(() => {});
    else {
      z.innerHTML = `<label class="btn p ph-gros">Photo de l'armoire<input type="file" accept="image/*" capture="environment" hidden></label><button type="button" class="btn petit" data-act="sansphoto">Pas de photo possible</button>`;
      z.querySelector('input').addEventListener('change', async e => { const p = ctx.photo ? await ctx.photo(e.target) : null; if (p) { etat.photo = p; z.insertAdjacentHTML('beforeend', '<div class="alert o">Photo prise.</div>'); } });
    }
  }
  function ecranCommande() {
    const l = ETAT.commande || [];
    el.innerHTML = `<div class="ph">${tete('Commande à la clinique')}
      <div class="ph-info">Liste préparée : produits épuisés ou sous le seuil, pour revenir au stock visé (sinon 2 fois le seuil). Corrige les quantités, puis commande à la clinique (téléphone ou comptoir). L'appli n'envoie rien.</div>
      ${l.length ? `${l.map(x => `<label class="ph-ligne ${COULEUR[x.statut]}"><input type="checkbox" data-cmd="${esc(x.id)}" checked><span><b>${esc(x.produit)}</b><small>stock ${x.stock === null ? '?' : esc(frP(x.stock))} · seuil ${esc(frP(x.seuil))}</small></span>
          <input class="champ ph-nb" inputmode="decimal" data-qte="${esc(x.id)}" value="${esc(x.quantite)}"><span>${esc(x.unite)}</span></label>`).join('')}
        <div class="ph-barre"><button type="button" class="btn" data-act="copier">Copier la liste</button><button type="button" class="btn p" data-act="commander">C'est commandé à la clinique</button></div>`
        : '<div class="alert o">Rien à commander.</div>'}
      ${(ETAT.commandes || []).length ? `<h3>Commandé, pas encore reçu</h3>${ETAT.commandes.map(c => `<div class="card ph-prod bleu"><b>${esc(c.produit)}</b> : ${esc(frP(c.quantite))} ${esc(c.unite)} · commandé le ${esc(String(c.commandee).split('-').reverse().join('/'))}
        <button type="button" class="btn ok petit" data-recu="${esc(c.id)}">Reçu</button></div>`).join('')}` : ''}
      <div id="ph-msg"></div></div>`;
    brancher();
  }
  function texteCommande() {
    return 'Commande pharmacie (' + new Date().toLocaleDateString('fr-FR') + ') :\n' + [...el.querySelectorAll('[data-cmd]')].filter(c => c.checked).map(c => {
      const x = (ETAT.commande || []).find(y => y.id === c.dataset.cmd), q = el.querySelector(`[data-qte="${CSS.escape(c.dataset.cmd)}"]`).value;
      return x.produit + ' : ' + q + ' ' + x.unite;
    }).join('\n');
  }
  function ecranProduits() {
    let noms = [];
    try { const b = (JSON.parse(localStorage.getItem('arvorik_sante_base') || 'null') || {}).base || {}; noms = Object.values(b.pharmacie || {}).map(x => x.nom).filter(Boolean).sort(); } catch (e) { noms = []; }
    el.innerHTML = `<div class="ph">${tete('Produits de la pharmacie')}
      <div class="ph-info">Pas de prix ici : les prix restent dans la Partie Kevin. « Noms dans Horizon » : les noms exacts de l'export, séparés par ; (ex. le nom long du produit).</div>
      <div class="ph-table"><table><thead><tr><th>Produit</th><th>Unité</th><th>Contenance</th><th>Seuil</th><th>Visé</th><th>Noms dans Horizon</th><th></th></tr></thead><tbody>
        ${(ETAT.produits || []).map(p => `<tr><td>${esc(p.nom)}</td><td>${esc(p.unite)}</td><td>${p.contenance ? esc(p.contenance + ' ' + (p.unite_contenance || '')) : ''}</td><td>${esc(frP(p.seuil))}</td><td>${esc(frP(p.vise))}</td><td>${esc(p.alias || '')}</td>
          <td><button type="button" class="btn petit" data-mod="${esc(p.id)}">Modifier</button></td></tr>`).join('')}</tbody></table></div>
      <form class="card ph-form" id="ph-form"><h3 id="ph-form-t">Ajouter un produit</h3><input type="hidden" name="id">
        <label>Produit<input class="champ" name="nom" list="ph-noms" required></label><datalist id="ph-noms">${noms.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        <label>Unité de stock<select class="champ" name="unite">${UNITES.map(x => `<option>${x}</option>`).join('')}</select></label>
        <div class="ph-deux"><label>Contenance<input class="champ" name="contenance" inputmode="decimal" placeholder="ex. 100"></label><label>Unité<select class="champ" name="unite_contenance"><option></option><option>ml</option><option>g</option><option>tube</option><option>dose</option><option>bolus</option></select></label></div>
        <div class="ph-deux"><label>Seuil mini<input class="champ" name="seuil" inputmode="decimal" required></label><label>Stock visé<input class="champ" name="vise" inputmode="decimal"></label></div>
        <label>Noms dans Horizon<input class="champ" name="alias" placeholder="NOM DANS L'EXPORT ; autre nom"></label>
        <button type="submit" class="btn p ph-gros">Enregistrer le produit</button></form><div id="ph-msg"></div></div>`;
    brancher();
    el.querySelector('#ph-form').addEventListener('submit', async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target).entries());
      try { await api('produit', Object.assign({_ecriture: true}, f)); bandeau('Produit enregistré.', 'o'); afficher(); }
      catch (x) { el.querySelector('#ph-msg').innerHTML = `<div class="alert w">${esc(x.message || x)}</div>`; }
    });
  }
  async function ecranCouts() {
    el.innerHTML = `<div class="ph">${tete('Coûts de la pharmacie (Kevin)')}
      <div class="ph-info">Visible par toi seul. Prix lus dans la Partie Kevin à la demande, jamais gardés sur le téléphone ni dans la base de la ferme.</div>
      <button type="button" class="btn p" data-act="couts">Voir les coûts (3 derniers mois)</button><div id="ph-couts"></div></div>`;
    brancher();
  }
  async function voirCouts() {
    const z = el.querySelector('#ph-couts'); z.innerHTML = '<div class="mut">Lecture…</div>';
    try {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 2);
      const [c, p] = await Promise.all([api('consommation', {du: d.toISOString().slice(0, 10)}), appelPK('pharmacie_prix', {})]);
      couts = coutsPharmacie(c.lignes || [], p.lignes || []);
      const mois = [...new Set(couts.lignes.map(x => x.mois))].sort();
      z.innerHTML = `${p.exemple ? '<div class="alert w">EXEMPLE : prix inventés (Partie Kevin pas encore branchée).</div>' : ''}
        <div class="ph-table"><table><thead><tr><th>Mois</th><th>Produit</th><th>Quantité</th><th>Prix HT / unité</th><th>Coût HT</th></tr></thead><tbody>
        ${couts.lignes.map(x => `<tr><td>${esc(x.mois)}</td><td>${esc(x.produit)}</td><td>${esc(frP(x.quantite))} ${esc(x.unite)}</td><td>${x.prix === null ? '–' : esc(frP(x.prix)) + ' €'}</td><td>${x.cout === null ? `<span class="mut">${esc(x.note)}</span>` : esc(frP(x.cout)) + ' €'}</td></tr>`).join('')}
        ${mois.map(m => `<tr class="ph-total"><td>${esc(m)}</td><td colspan="3">Total du mois</td><td>${esc(frP(couts.totaux[m] || 0))} €</td></tr>`).join('')}</tbody></table></div>`;
    } catch (e) { z.innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
  }

  function brancher() {
    el.onclick = async e => {
      const o = e.target.closest('[data-o]'); if (o) { ONGLET = o.dataset.o; return afficher(); }
      const sig = e.target.closest('[data-sig]');
      if (sig) { const p = (ETAT.produits || []).find(x => x.id === sig.dataset.sig); try { const r = await api('signaler', {_ecriture: true, produit: p.nom, texte: 'presque vide'}); bandeau(r && r.enAttente ? 'Pas de réseau : le message partira dès que possible.' : 'Prévenu : ' + ((r && r.a) || valideurs(ctx)).join(', ') + '.', 'o'); sig.disabled = true; } catch (x) { bandeau(x.message); } return; }
      const mod = e.target.closest('[data-mod]');
      if (mod) { const p = (ETAT.produits || []).find(x => x.id === mod.dataset.mod), f = el.querySelector('#ph-form'); ['id', 'nom', 'unite', 'contenance', 'unite_contenance', 'seuil', 'vise', 'alias'].forEach(k => { if (f.elements[k]) f.elements[k].value = p[k] ?? ''; }); el.querySelector('#ph-form-t').textContent = 'Modifier ' + p.nom; f.scrollIntoView({behavior: 'smooth'}); return; }
      const rec = e.target.closest('[data-recu]');
      if (rec) { try { await api('recu', {_ecriture: true, commande: rec.dataset.recu}); bandeau('Reçu : stock mis à jour.', 'o'); afficher(); } catch (x) { bandeau(x.message); } return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const msg = el.querySelector('#ph-msg'), a = b.dataset.act;
      if (a === 'decompter') { b.disabled = true; try { const r = await api('decompter', {}); bandeau(r.decompte && r.decompte.attente ? r.decompte.attente : 'Décompte fait : ' + ((r.decompte || {}).sorties || 0) + ' sortie(s).', 'o'); afficher(); } catch (x) { bandeau(x.message); b.disabled = false; } return; }
      if (a === 'sansphoto') { el._inv.raison = 'pas de photo possible'; b.textContent = 'Sans photo (raison notée)'; return; }
      if (a === 'inventaire') {
        const inv = el._inv || {};
        if (!inv.photo && !inv.raison) { msg.innerHTML = '<div class="alert b">Prends la photo de l\'armoire, ou choisis pourquoi tu ne peux pas.</div>'; return; }
        const comptes = [...el.querySelectorAll('[data-compte]')].filter(i => i.value.trim() !== '').map(i => ({id: i.dataset.compte, quantite: numP(i.value)})).filter(c => c.quantite !== null && c.quantite >= 0);
        if (!comptes.length) { msg.innerHTML = '<div class="alert b">Compte au moins un produit.</div>'; return; }
        b.disabled = true;
        try {
          const r = await api('inventaire', {_ecriture: true, _file: !!inv.photo, photo: inv.photo ? {base64: inv.photo.base64, type: inv.photo.type || 'image/jpeg'} : null, raison: inv.raison || '', comptes});
          msg.innerHTML = `<div class="alert o">${r && r.enAttente ? 'Pas de réseau : l\'inventaire partira dès que possible.' : 'Inventaire enregistré.'}${(r && r.ecarts || []).length ? '<br>Écarts : ' + r.ecarts.map(esc).join(' ; ') : ''}</div>`;
        } catch (x) { msg.innerHTML = `<div class="alert w">${esc(x.message || x)}</div>`; b.disabled = false; }
        return;
      }
      if (a === 'copier') { const t = texteCommande(); try { await navigator.clipboard.writeText(t); bandeau('Liste copiée.', 'o'); } catch (x) { msg.innerHTML = `<pre class="ph-pre">${esc(t)}</pre>`; } return; }
      if (a === 'commander') {
        const lignes = [...el.querySelectorAll('[data-cmd]')].filter(c => c.checked).map(c => ({id: c.dataset.cmd, quantite: numP(el.querySelector(`[data-qte="${CSS.escape(c.dataset.cmd)}"]`).value)})).filter(x => x.quantite > 0);
        if (!lignes.length) { msg.innerHTML = '<div class="alert b">Coche au moins un produit.</div>'; return; }
        try { const r = await api('commander', {_ecriture: true, lignes}); bandeau('Commande notée.', 'o'); await afficher(); const m = el.querySelector('#ph-msg'); if (m && r && r.texte) m.innerHTML = `<pre class="ph-pre">${esc(r.texte)}</pre>`; }
        catch (x) { msg.innerHTML = `<div class="alert w">${esc(x.message || x)}</div>`; }
        return;
      }
      if (a === 'couts') return voirCouts();
    };
  }
  return {afficher};
}
})();
