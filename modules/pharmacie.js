/* Module Pharmacie – appli Arvorik v0.5 (contrat des modules : docs/socle.md ; ce module : docs/pharmacie.md).
   Stock par produit, décompte automatique à partir des traitements relus dans l'export Horizon « Traitements saisis »
   (côté serveur : apps-script/Pharmacie.gs + Sante.gs), seuil mini et alertes, inventaire mensuel par photo de l'armoire,
   liste de commande préparée. Le valideur (réglage sante.valideurs, Xavier) commande à la clinique : l'appli prépare la liste,
   n'envoie rien. Droits : salariés = voir le stock, signaler un produit presque vide ; valideur = inventaire, commande,
   produits ; Kevin = tout + coûts.
   COÛTS : seulement sur le téléphone de Kevin, lus à la demande dans la Partie Kevin (action pharmacie_prix, son jeton),
   jamais gardés (ni localStorage, ni file hors réseau, ni cache), effacés quand l'appli passe en arrière-plan.
   Aucun prix, aucun identifiant de fichier dans ce fichier (dépôt public). Démo : produits et chiffres INVENTÉS.
   v0.6.0 (santé v6) : stock des 48 produits gardés (conditionnement, stock minimum) ; « au besoin » = pas de stock permanent
   (jamais d'épuisé en rouge) ; un produit retiré montre son remplaçant (ou « à confirmer par Kevin ») ; bouton « Mettre à jour la
   liste v6 » (valideur). Les COÛTS ne se calculent QUE dans l'onglet « Coûts » (Kevin seul) : aucun prix ailleurs dans l'écran. */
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
const UNITES = ['flacon', 'ml', 'injecteur', 'tube', 'seringue', 'bolus', 'dose', 'sachet', 'boîte', 'comprimé', 'unité', 'kg', 'g', 'seau', 'fût', 'poche', 'aérosol', 'dispositif', 'bouteille', 'kit', 'ampoule'];
const UNITES_CONTENANCE = ['ml', 'L', 'g', 'kg', 'UI', 'tube', 'seringue', 'flacon', 'dose', 'bolus'];
const COULEUR = {rupture: 'rouge', sous_seuil: 'orange', ok: 'vert', inconnu: 'bleu', au_besoin: 'gris', a_completer: 'jaune', retire: 'gris'};
const LIBELLE = {rupture: 'épuisé', sous_seuil: 'sous le stock minimum', ok: 'ok', inconnu: 'pas encore compté', au_besoin: 'pas de stock permanent', a_completer: 'minimum à compléter', retire: 'retiré'};
const ORDRE_STATUT = ['rupture', 'sous_seuil', 'a_completer', 'inconnu', 'ok', 'au_besoin', 'retire'];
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
    {id: 'PH004', nom: 'Produit D (démo)', unite: 'tube', contenance: '', unite_contenance: '', seuil: 2, vise: 0, alias: '', stock: null},
    /* v0.6.0 : cas de la liste v6 (produits INVENTÉS « FAUX ») */
    {id: 'PH005', id6: 'P-901', nom: 'Seau FAUX (démo)', unite: 'seau', contenance: 10, unite_contenance: 'kg', seuil: 1, vise: 0, alias: '', stock: 2},
    {id: 'PH006', id6: 'P-902', nom: 'Vaccin FAUX (démo)', unite: 'flacon', contenance: 50, unite_contenance: 'ml', seuil: 0, vise: 0, alias: '', stock: 0, au_besoin: true},
    {id: 'PH007', id6: 'P-903', nom: 'Pâte FAUSSE (démo)', unite: 'unité', contenance: '', unite_contenance: '', seuil: 0, vise: 0, alias: '', stock: null, seuil_a_completer: true},
    {id: 'PH008', id6: 'P-904', nom: 'Ancien produit FAUX (démo)', unite: 'flacon', contenance: '', unite_contenance: '', seuil: 0, vise: 0, alias: 'ANCIEN FAUX', stock: null, retire: true, remplace_par: ['P-901']},
    {id: 'PH009', id6: 'P-905', nom: 'Autre ancien FAUX (démo)', unite: 'flacon', contenance: '', unite_contenance: '', seuil: 0, vise: 0, alias: '', stock: null, retire: true, remplace_par: ['P-904']},
    {id: 'PH010', id6: 'P-906', nom: 'Dernier ancien FAUX (démo)', unite: 'flacon', contenance: '', unite_contenance: '', seuil: 0, vise: 0, alias: '', stock: null, retire: true, remplace_par: []}],
  commandes: [], inventaireMois: false,
  inconnus: [{date: '2026-12-05', animal: '9903', produit: 'Produit inconnu X', dose: '10 cc', raison: 'produit pas dans la pharmacie'}],
  retires_horizon: [{date: '2026-12-06', animal: '9904', produit: 'ANCIEN FAUX', dose: '10 ml', retire: 'Ancien produit FAUX (démo)', statut: 'remplace', texte: '« Ancien produit FAUX (démo) » est retiré. À la place : Seau FAUX (démo).', raison: 'produit retiré'}]
};
const memeNom = (a, b) => { const f = x => normP(String(x ?? '').replace(/\(d[ée]mo\)/i, '')); return !!f(a) && f(a) === f(b); };
/* même règle que le serveur (pharmaStock_) : « au besoin » = jamais d'épuisé ; retiré = jamais d'alerte ; minimum à compléter = ni rouge ni orange */
const statutDemo = p => p.stock === null ? (p.retire ? 'retire' : p.au_besoin ? 'au_besoin' : 'inconnu')
  : p.stock <= 0 ? (p.retire ? 'retire' : p.au_besoin ? 'au_besoin' : p.seuil_a_completer ? 'a_completer' : 'rupture') : p.stock <= p.seuil ? 'sous_seuil' : 'ok';
/* « « X » est retiré. À la place : … » : même texte que le serveur (pharmaRemplacement_) */
function remplacementDemo(r) {
  const par = (r.remplace_par || []).map(id => DEMO.produits.find(x => x.id6 === id)).filter(x => x && !x.retire);
  const tete = '« ' + r.nom + ' » est retiré.';
  if (par.length) return {statut: 'remplace', par: par.map(x => ({id: x.id6, nom: x.nom})), texte: tete + ' À la place : ' + par.map(x => x.nom).join(' ou ') + '.'};
  if ((r.remplace_par || []).length) return {statut: 'a_confirmer', par: [], texte: tete + ' Le remplaçant écrit est lui aussi retiré : à confirmer par Kevin.'};
  return {statut: 'aucun', par: [], texte: tete + ' Pas de remplaçant écrit : à voir avec Kevin.'};
}
const noteDemo = p => p.retire ? remplacementDemo(p).texte : p.au_besoin ? 'Pas de stock permanent : commandé au besoin.' : p.seuil_a_completer ? 'Stock minimum à compléter par Kevin.' : '';
const DEMO_API = {
  etat: (d, ctx) => {
    const produits = DEMO.produits.filter(p => !p.retire || (p.stock || 0) > 0).map(p => ({id: p.id, nom: p.nom, unite: p.unite, stock: p.stock, seuil: p.seuil, vise: p.vise, statut: statutDemo(p), contenance: p.contenance, unite_contenance: p.unite_contenance, alias: p.alias,
      au_besoin: !!p.au_besoin, seuil_a_completer: !!p.seuil_a_completer, retire: !!p.retire, note: noteDemo(p), inventaire: p.stock === null ? null : {date: '2026-12-01', quantite: p.stock}}));
    if (!estValideur(ctx, (ctx || {}).utilisateur)) return {produits: produits.map(p => ({id: p.id, nom: p.nom, unite: p.unite, stock: p.stock, seuil: p.seuil, statut: p.statut, au_besoin: p.au_besoin, retire: p.retire, note: p.note})), valideur: false};
    const enCours = {}; DEMO.commandes.filter(c => c.statut === 'commandée').forEach(c => { enCours[c.produit_id] = c.commandee; });
    const commande = produits.filter(p => (p.statut === 'rupture' || p.statut === 'sous_seuil') && !enCours[p.id])
      .map(p => ({id: p.id, produit: p.nom, stock: p.stock, seuil: p.seuil, unite: p.unite, statut: p.statut, quantite: Math.max(1, Math.ceil((p.vise || 2 * p.seuil) - Math.max(p.stock || 0, 0)))}));
    const retires = DEMO.produits.filter(p => p.retire).map(p => { const r = remplacementDemo(p); return {id6: p.id6, nom: p.nom, statut: r.statut, par: r.par, texte: r.texte, stock_restant: '', stock: p.stock, unite: p.unite}; });
    return {produits, valideur: true, kevin: estKevin((ctx || {}).utilisateur), commande, commandes: DEMO.commandes.filter(c => c.statut === 'commandée'), inconnus: DEMO.inconnus,
      retires_horizon: DEMO.retires_horizon, retires, v6: {actif: true, gardes: DEMO.produits.filter(p => p.id6 && !p.retire).length, retires: retires.length, a_completer: DEMO.produits.filter(p => p.seuil_a_completer).length, synchro: '2026-12-20 05:00:00'},
      inventaire_mois: DEMO.inventaireMois, depuis: '2026-12-01', mouvements: []};
  },
  produit: d => { let p = DEMO.produits.find(x => x.id === d.id); if (!p) { p = {id: 'PH' + String(DEMO.produits.length + 1).padStart(3, '0'), stock: null}; DEMO.produits.push(p); }
    Object.assign(p, {nom: d.nom, unite: d.unite, contenance: d.contenance, unite_contenance: d.unite_contenance, seuil: numP(d.seuil) || 0, vise: numP(d.vise) || 0, alias: d.alias || '', au_besoin: d.au_besoin === 'on' || d.au_besoin === true}); return {enregistre: true, id: p.id}; },
  v6_synchroniser: () => ({ajoutes: 0, modifies: 0, retires: 0, inchanges: DEMO.produits.filter(p => p.id6).length, total_gardes: DEMO.produits.filter(p => p.id6 && !p.retire).length, total_retires: DEMO.produits.filter(p => p.retire).length,
    ecarts: [], conserves: [], retires_avec_stock: [], a_completer: {stock_minimum: DEMO.produits.filter(p => p.seuil_a_completer).map(p => p.nom), conditionnement: []}}),
  inventaire: d => { if (!d.photo && !d.raison) throw new Error("Prends la photo de l'armoire, ou dis pourquoi tu ne peux pas.");
    const ecarts = [], crees = [];
    (d.comptes || []).forEach(c => {
      let p = c.id ? DEMO.produits.find(x => x.id === c.id) : DEMO.produits.find(x => memeNom(x.nom, c.nom) || String(x.alias || '').split(/\s*;\s*/).some(a => a && memeNom(a, c.nom)));
      const cont = numP(c.contenance);
      if (!p && !c.id && String(c.nom || '').trim()) { p = {id: 'PH' + String(DEMO.produits.length + 1).padStart(3, '0'), nom: String(c.nom).trim(), unite: 'flacon', contenance: cont || '', unite_contenance: cont ? (c.unite_contenance || 'ml') : '', seuil: 0, vise: 0, alias: '', stock: null}; DEMO.produits.push(p); crees.push(p.nom); }
      if (!p) return;
      if (cont && !numP(p.contenance) && ['flacon', 'ml'].includes(p.unite)) { p.contenance = cont; p.unite_contenance = c.unite_contenance || 'ml'; }
      if (p.stock !== null && p.stock !== numP(c.quantite)) ecarts.push(p.nom + ' : compté ' + c.quantite + ', calculé ' + p.stock); p.stock = numP(c.quantite); });
    DEMO.inventaireMois = true; return {enregistre: true, ecarts, photo: !!d.photo, crees}; },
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
      if (p.statut === 'sous_seuil') out.push({id: 'pharma_seuil_' + p.id, module: 'pharmacie', niveau: enCours[p.id] ? 'bleu' : 'orange', titre: 'Pharmacie : ' + p.nom + ' sous le stock minimum', sous: 'stock ' + frP(p.stock) + ' ' + p.unite + ' / minimum ' + p.seuil, lien: 'pharmacie?onglet=commande'});
    });
    if (!e.inventaire_mois) out.push({id: 'pharma_inventaire', module: 'pharmacie', niveau: 'jaune', titre: 'Inventaire de la pharmacie du mois', sous: "photo de l'armoire + comptage", lien: 'pharmacie?onglet=inventaire'});
    if (e.inconnus.length) out.push({id: 'pharma_inconnus', module: 'pharmacie', niveau: 'jaune', titre: e.inconnus.length + ' traitement Horizon pas décompté', sous: 'produit ou dose à vérifier', lien: 'pharmacie?onglet=produits'});
    if ((e.retires_horizon || []).length) out.push({id: 'pharma_retires', module: 'pharmacie', niveau: 'jaune', titre: e.retires_horizon.length + ' traitement Horizon avec un produit retiré', sous: 'voir le produit de remplacement', lien: 'pharmacie?onglet=produits'});
    return {alertes: out};
  }
};
let CTX_DEMO = null, EFFACER = null;
if (typeof document !== 'undefined' && typeof addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && EFFACER) EFFACER(); });
  addEventListener('pagehide', () => { if (EFFACER) EFFACER(); });
}

/* ---------- v0.5.6e : inventaire en photos (une photo par médicament, à la chaîne) ----------
   Chaque photo : l'appli lit le nom et la contenance (ctx.lireTexte), propose le produit le plus proche de la liste
   (noms et « noms dans Horizon », fautes de lecture tolérées), on corrige si besoin, on dit combien on en a et à combien
   est rempli le flacon entamé. Stock compté = (flacons − 1) + part du flacon entamé (en ml si le produit se compte en ml).
   Plusieurs photos du même produit s'additionnent. Brouillon gardé sur le téléphone (photos en petit) tant que ce n'est
   pas enregistré : rien de perdu si l'appli se recharge pendant la photo. Un médicament pas encore dans la liste est
   ajouté par le serveur à l'enregistrement (seuil à mettre ensuite dans « Produits »). */
const CLE_INV = 'arvorik_pharmacie_inventaire_photos';
const PCTS = [{v: null, t: 'Aucun entamé'}, {v: 90, t: '90 %'}, {v: 80, t: '80 %'}, {v: 75, t: '¾'}, {v: 70, t: '70 %'}, {v: 200 / 3, t: '⅔'}, {v: 60, t: '60 %'},
  {v: 50, t: '½'}, {v: 40, t: '40 %'}, {v: 100 / 3, t: '⅓'}, {v: 30, t: '30 %'}, {v: 25, t: '¼'}, {v: 20, t: '20 %'}, {v: 10, t: '10 %'}];
const MOTS_VIDES = new Set(['solution', 'injectable', 'injection', 'pour', 'bovins', 'bovin', 'bovine', 'cattle', 'flacon', 'usage', 'veterinaire', 'veterinary', 'les', 'des', 'avec',
  'and', 'the', 'demo', 'suspension', 'sterile', 'lot', 'exp', 'mg', 'ml', 'voie', 'intramusculaire', 'sous', 'cutanee', 'intraveineuse', 'intramammaire', 'vaches', 'vache', 'lait']);
const motsP = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(demo\)/g, ' ').split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !/^\d+$/.test(w));
function lev(a, b) {
  if (a === b) return 0; const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({length: n + 1}, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
const sansDemo = s => String(s ?? '').replace(/\s*\(d[ée]mo\)\s*/i, ' ').trim();
/* candidats = [{nom, noms:[…]}] → les 3 plus proches du texte lu (score 0,6 à 1) */
function devinerProduit(texte, cands) {
  const mots = motsP(texte), plat = normP(texte);
  if (!mots.length && plat.length < 4) return [];
  return (cands || []).map(c => {
    let best = 0;
    (c.noms || [c.nom]).forEach(n => {
      const k = normP(sansDemo(n));
      if (k.length >= 4 && plat.includes(k)) { best = Math.max(best, 1); return; }
      const mn = motsP(sansDemo(n)).filter(w => !MOTS_VIDES.has(w)); if (!mn.length) return;
      let tot = 0, poids = 0;   // le 1er mot (la marque) pèse double
      mn.forEach((w, i) => { const pw = i === 0 ? 2 : 1; let sc = 0; mots.forEach(m => { sc = Math.max(sc, 1 - lev(w, m) / Math.max(w.length, m.length)); }); tot += sc * pw; poids += pw; });
      best = Math.max(best, tot / poids);
    });
    return {c, score: Math.round(best * 100) / 100};
  }).filter(x => x.score >= 0.6).sort((a, b) => b.score - a.score).slice(0, 3);
}
/* aucun produit connu ne ressemble : le mot en MAJUSCULES le plus haut sur l'étiquette (souvent la marque), ex. « Metacam » */
const MOTS_ETIQUETTE = new Set([...MOTS_VIDES, 'chiens', 'chats', 'porcins', 'ovins', 'caprins', 'ruminants', 'equins', 'animaux', 'animal', 'health', 'sante', 'antibiotique', 'vaccin',
  'zoetis', 'msd', 'boehringer', 'ingelheim', 'vetoquinol', 'ceva', 'elanco', 'virbac', 'bayer', 'intervet', 'merial', 'dechra', 'norbrook', 'kela', 'emulsion', 'oral', 'orale',
  'poudre', 'comprimes', 'pommade', 'seringue', 'seringues', 'injecteur', 'injecteurs', 'contient', 'composition', 'conserver', 'avant', 'ouverture', 'jours', 'temps', 'attente', 'viande', 'abats']);
function motMarque(texte) {
  const mots = String(texte || '').split(/[^A-Za-zÀ-ÿ0-9-]+/).filter(Boolean), ok = w => w.replace(/[^A-Za-zÀ-ÿ]/g, '').length >= 4 && !MOTS_ETIQUETTE.has(normP(w)) && !/\d{2,}/.test(w);
  const w = mots.find(x => x === x.toUpperCase() && /[A-Z]/.test(x) && ok(x)) || mots.find(x => /^[A-ZÀ-Ý][a-zà-ÿ]{4,}$/.test(x) && ok(x));
  return w ? w.charAt(0) + w.slice(1).toLowerCase() : '';
}
/* contenance lue (« 100 ml », « 250mL », « 50 cl », « 1 L », « 500 g ») : la plus grande valeur plausible (pas la posologie « 1 ml/20 kg ») */
function lireContenance(texte) {
  const t = ' ' + String(texte || '').replace(/[|]/g, 'l') + ' ', re = /(\d{1,4}(?:[.,]\d{1,2})?)\s?(ml|mi|m1|cl|l|g|kg)(?![a-z])/gi, l = [];
  let m;
  while ((m = re.exec(t))) {
    let v = numP(m[1]); const u = m[2].toLowerCase(); if (v === null || v <= 0) continue;
    if (u === 'cl') v *= 10; else if (u === 'l') { if (v > 10) continue; v *= 1000; } else if (u === 'kg') v *= 1000;
    if (v >= 1 && v <= 5000) l.push({v: Math.round(v * 10) / 10, unite: /g/.test(u) ? 'g' : 'ml'});
  }
  return l.length ? l.sort((a, b) => b.v - a.v)[0] : null;
}
const uniteNb = p => p ? (p.unite === 'ml' ? 'flacon' : p.unite || 'unité') : 'flacon';
const pluriel = (u, n = 2) => n > 1 && !/[sx]$/.test(u) ? u + 's' : u;
const avecPct = p => !p || ['flacon', 'ml'].includes(p.unite) || /^(ml|g)$/.test(String(p.unite_contenance || ''));
const pctTexte = v => { const x = PCTS.find(y => y.v !== null && Math.abs(y.v - v) < 0.01); return x ? x.t : frP(v, 0) + ' %'; };
/* quantité comptée pour une photo, dans l'unité de stock du produit (null : il manque la contenance d'un produit compté en ml) */
function quantiteItem(it, p) {
  const nb = Math.max(0, Math.round(numP(it.nb) || 0));
  const part = it.pct === null || it.pct === undefined || !avecPct(p) ? 1 : it.pct / 100;
  const flacons = nb ? nb - 1 + part : 0;
  if (p && p.unite === 'ml') { const c = numP(it.contenance) || numP(p.contenance); return c ? Math.round(flacons * c * 10) / 10 : (nb ? null : 0); }
  return Math.round(flacons * 1000) / 1000;
}
function detailItem(it, p) {
  const nb = Math.max(0, Math.round(numP(it.nb) || 0)), u = uniteNb(p), c = numP(it.contenance);
  return nb + ' ' + pluriel(u, nb) + (nb && avecPct(p) && it.pct !== null && it.pct !== undefined ? ', dont 1 entamé à ' + pctTexte(it.pct) : '') + (c ? ' de ' + frP(c, 1) + ' ' + (it.uniteC || 'ml') : '');
}
let INV = null, FICHIER = null, SUR_PHOTO = null, MODE_PHOTO = 'med', ETAT_PRET = null;
function invCharger(u) {
  if (INV && INV.prenom === u.prenom) return INV;
  const b = LS.lire(CLE_INV);
  const garde = b && b.prenom === u.prenom && Date.now() - (b.quand || 0) < 3 * 864e5 && (b.items || []).length;
  INV = {prenom: u.prenom, items: [], manuel: {}, zero: {}, armoire: null, repris: false};
  if (garde) Object.assign(INV, {items: b.items.map(x => Object.assign(x, {photo: null, ouvert: false, lecture: x.lecture === 'en cours' ? 'rien' : x.lecture})), manuel: b.manuel || {}, zero: b.zero || {}, repris: true});
  return INV;
}
function invSauver() {
  if (!INV) return;
  const base = {prenom: INV.prenom, quand: Date.now(), manuel: INV.manuel, zero: INV.zero};
  const items = INV.items.map(x => { const o = Object.assign({}, x); delete o.photo; return o; });
  try { localStorage.setItem(CLE_INV, JSON.stringify(Object.assign({}, base, {items}))); }
  catch (e) { try { localStorage.setItem(CLE_INV, JSON.stringify(Object.assign({}, base, {items: items.map(x => Object.assign(x, {mini: ''}))}))); } catch (e2) { /* plein */ } }
}
function invVider() { INV = null; try { localStorage.removeItem(CLE_INV); } catch (e) { /* rien */ } }
/* un seul champ « photo » pour toute la page (il survit aux changements d'écran : la photo prise arrive toujours) */
function fichierPhoto() {
  if (FICHIER && FICHIER.isConnected) return FICHIER;
  FICHIER = document.createElement('input');
  Object.assign(FICHIER, {type: 'file', accept: 'image/*', id: 'ph-fichier', hidden: true});
  FICHIER.setAttribute('capture', 'environment');
  FICHIER.addEventListener('change', () => { const f = FICHIER; if (f.files && f.files[0] && SUR_PHOTO) Promise.resolve(SUR_PHOTO(f, MODE_PHOTO)).catch(e => console.error(e)).finally(() => { f.value = ''; }); });
  document.body.appendChild(FICHIER);
  return FICHIER;
}
const urlDe = ph => ph ? (ph.dataUrl || (ph.base64 ? 'data:' + (ph.type || 'image/jpeg') + ';base64,' + ph.base64 : '')) : '';
function miniature(dataUrl, cote = 480) {
  return new Promise(res => {
    if (!dataUrl || typeof Image === 'undefined') return res('');
    const img = new Image();
    img.onload = () => { try { const k = Math.min(1, cote / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.7)); } catch (e) { res(''); } };
    img.onerror = () => res(''); img.src = dataUrl;
  });
}
const ICONE_PHOTO = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6l2-3h4l2 3"/></svg>';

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
  /* « + » : pour celui qui fait l'inventaire (valideur, Kevin), la pharmacie s'ouvre directement sur l'inventaire en photos */
  saisies(ctx) {
    const u = (ctx && ctx.utilisateur) || {};
    return estValideur(ctx, u) ? [{titre: 'Pharmacie', sous: 'inventaire : une photo par médicament', params: {onglet: 'inventaire'}}]
      : [{titre: 'Pharmacie', sous: 'stock des médicaments, produit presque vide'}];
  },
  rendre(el, ctx) {
    if (ctx.demo) CTX_DEMO = ctx;
    const p = ctx.params || {};
    if (p.onglet && ONGLETS.some(o => o.id === p.onglet)) ONGLET = p.onglet;
    /* venu du « + » : l'appareil photo s'ouvre tout de suite (si le navigateur le permet encore, sinon le gros bouton vert) */
    if (ONGLET === 'inventaire' && p.saisie && estValideur(ctx, ctx.utilisateur) && typeof navigator !== 'undefined' && navigator.userActivation && navigator.userActivation.isActive) {
      MODE_PHOTO = 'med'; try { fichierPhoto().click(); } catch (e) { /* le bouton reste là */ }
    }
    vue(el, ctx).afficher();
  },
  demo: {},
  _outils: {coutsPharmacie, estValideur, DEMO_API, devinerProduit, lireContenance, quantiteItem, motMarque}
};
Object.keys(DEMO_API).forEach(k => { const f = (d, c) => DEMO_API[k](d || {}, c || CTX_DEMO); ARV.modules.pharmacie.demo[k] = f; ARV.modules.pharmacie.demo['pharmacie.' + k] = f; });

function vue(el, ctx) {
  const esc = ctx.esc || escP, u = ctx.utilisateur || {}, kevin = estKevin(u), val = estValideur(ctx, u);
  const api = (a, d) => ctx.api('pharmacie.' + a, d || {});
  const bandeau = (m, n) => { if (ctx.bandeau) ctx.bandeau(m, n); };
  if (val) SUR_PHOTO = (input, mode) => { invCharger(u); return ajouterPhoto(input, mode); };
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
    ETAT_PRET = charger();
    await ETAT_PRET;
    ({stock: ecranStock, inventaire: ecranInventaire, commande: ecranCommande, produits: ecranProduits, couts: ecranCouts})[ONGLET]();
  }
  /* ligne « stock · minimum » : un produit « au besoin » n'a pas de minimum à montrer (jamais d'épuisé en rouge) */
  const ligneStock = p => `Stock : <b>${p.stock === null ? '?' : esc(frP(p.stock))}</b> ${esc(p.unite)}${p.au_besoin ? ' · à commander au besoin' : p.seuil_a_completer ? ' · minimum à compléter' : ' · minimum ' + esc(frP(p.seuil))}${p.vise ? ' · visé ' + esc(frP(p.vise)) : ''}`;
  const carte = p => `<div class="card ph-prod ${COULEUR[p.statut] || ''}"><div class="ph-prod-h"><b>${esc(p.nom)}</b><span class="badge ${p.statut === 'rupture' ? 'b' : p.statut === 'sous_seuil' ? 'w' : p.statut === 'ok' ? 'o' : ''}">${esc(LIBELLE[p.statut] || p.statut)}</span></div>
      <div>${ligneStock(p)}</div>
      ${p.note ? `<div class="mut ph-note">${esc(p.note)}</div>` : ''}
      ${p.inventaire ? `<div class="mut">Compté le ${esc(String(p.inventaire.date).split('-').reverse().join('/'))} : ${esc(frP(p.inventaire.quantite))}</div>` : ''}
      ${val ? '' : `<button type="button" class="btn petit" data-sig="${esc(p.id)}">Presque vide ? Prévenir ${esc(valideurs(ctx).join(', '))}</button>`}</div>`;
  function ecranStock() {
    const l = (ETAT.produits || []).slice().sort((a, b) => ORDRE_STATUT.indexOf(a.statut) - ORDRE_STATUT.indexOf(b.statut) || a.nom.localeCompare(b.nom));
    el.innerHTML = `<div class="ph">${tete('Stock de la pharmacie')}
      ${ETAT.erreur ? `<div class="alert w">${esc(ETAT.erreur)}</div>` : ''}${ETAT.horsReseau ? `<div class="alert w">Pas de réseau : stock du ${esc(new Date(ETAT.horsReseau).toLocaleString('fr-FR'))}.</div>` : ''}
      <div class="ph-info">Le stock baisse tout seul avec les traitements saisis dans Horizon (export du matin). C'est ${esc(valideurs(ctx).join(', ') || 'Kevin')} qui commande à la clinique.</div>
      ${val ? `<button type="button" class="btn ph-photo-bt" data-o="inventaire">${ICONE_PHOTO}<span>Inventaire en photos</span></button>` : ''}
      ${l.length ? l.map(carte).join('') : '<div class="alert i">Aucun produit encore. ' + (val ? 'Ajoute-les dans l\'onglet « Produits ».' : '') + '</div>'}
      ${val ? `<div class="ph-barre"><button type="button" class="btn" data-act="decompter">Relire Horizon et décompter</button>${ETAT.depuis ? `<span class="mut">Décompte depuis le ${esc(String(ETAT.depuis).split('-').reverse().join('/'))}</span>` : '<span class="mut">Le décompte commence au premier inventaire.</span>'}</div>
        ${(ETAT.inconnus || []).length ? `<div class="card ph-prod jaune"><b>Traitements Horizon pas décomptés</b>${ETAT.inconnus.map(x => `<div class="mut">${esc(String(x.date).split('-').reverse().join('/'))} · ${esc(x.animal)} · ${esc(x.produit)} · ${esc(x.dose)} : ${esc(x.raison)}</div>`).join('')}
          <div class="mut">Ajoute le nom Horizon au produit (onglet Produits), ou l'unité de la dose.</div></div>` : ''}
        ${(ETAT.retires_horizon || []).length ? `<div class="card ph-prod gris"><b>Produit retiré saisi dans Horizon</b>${ETAT.retires_horizon.map(x => `<div class="mut">${esc(String(x.date).split('-').reverse().join('/'))} · ${esc(x.animal)} · ${esc(x.produit)} ${esc(x.dose)}</div><div class="ph-remp">${esc(x.texte)}</div>`).join('')}
          <div class="mut">Rien n'est décompté pour ces lignes. Corrige la saisie dans Horizon si besoin.</div></div>` : ''}` : ''}
      <div id="ph-msg"></div></div>`;
    brancher();
  }
  /* ----- inventaire en photos ----- */
  const produits = () => (ETAT && ETAT.produits) || [];
  function produitParNom(nom) {
    const k = normP(sansDemo(nom)); if (!k) return null;
    return produits().find(p => normP(sansDemo(p.nom)) === k || String(p.alias || '').split(/\s*;\s*/).some(a => a && normP(a) === k)) || null;
  }
  function nomsSante() {
    try { const b = (JSON.parse(localStorage.getItem('arvorik_sante_base') || 'null') || {}).base || {}; return Object.values(b.pharmacie || {}).map(x => x && x.nom).filter(Boolean); } catch (e) { return []; }
  }
  function candidats() {
    const l = produits().map(p => ({nom: p.nom, noms: [p.nom, ...String(p.alias || '').split(/\s*;\s*/)].filter(Boolean)}));
    const vus = new Set(l.map(c => normP(sansDemo(c.nom))));
    nomsSante().forEach(n => { const k = normP(n); if (k && !vus.has(k)) { vus.add(k); l.push({nom: n, noms: [n]}); } });
    return l;
  }
  const texteLecture = it => ({'en cours': 'Lecture du nom et du contenu…', ok: 'Lu sur la photo : vérifie le nom et le contenu.', rien: 'Rien de lisible : tape le nom ou choisis-le dans la liste.',
    erreur: 'Lecture automatique indisponible : tape le nom.', reprise: 'Photo gardée en petit (inventaire repris).'})[it.lecture] || '';
  function noteProduit(it) {
    const nom = String(it.nom || '').trim(); if (!nom) return '<span class="ph-attn">Nom du médicament ?</span>';
    const p = produitParNom(nom);
    if (!p) return "<b>Nouveau :</b> pas encore dans la liste, il sera ajouté à l'enregistrement (mets ensuite son seuil dans « Produits »).";
    return 'Dans la liste · stock calculé : ' + (p.stock === null || p.stock === undefined ? '?' : esc(frP(p.stock))) + ' ' + esc(p.unite);
  }
  function totalTexte(it) {
    const p = produitParNom(it.nom), q = quantiteItem(it, p), c = numP(it.contenance);
    if (q === null) return 'Contenu d\'un flacon ? (ce produit se compte en ml)';
    if (p && p.unite === 'ml') return '= ' + frP(q, 1) + ' ml';
    const u = uniteNb(p);
    return '= ' + frP(q) + ' ' + pluriel(u, q) + (c && q && avecPct(p) ? ' (' + frP(q * c, 1) + ' ' + (it.uniteC || 'ml') + ')' : '');
  }
  function carteItem(it, i) {
    const p = produitParNom(it.nom), u = uniteNb(p), mini = it.mini || urlDe(it.photo);
    if (!it.ouvert) return `<div class="ph-it-r" data-k="${esc(it.k)}">${mini ? `<img class="ph-mini" src="${esc(mini)}" alt="">` : '<span class="ph-mini"></span>'}
      <span><b>${esc(it.nom || 'Nom ?')}</b><small>${esc(detailItem(it, p))} ${esc(totalTexte(it))}</small></span><button type="button" class="btn petit" data-ouvrir="${esc(it.k)}">Modifier</button></div>`;
    const sugg = (it.sugg || []).filter(x => normP(x) !== normP(it.nom));
    return `<div class="card ph-it" data-k="${esc(it.k)}">
      <div class="ph-it-h">${mini ? `<img class="ph-mini grand" src="${esc(mini)}" alt="Photo ${i + 1}">` : ''}<div><b>Photo ${i + 1}</b><span class="mut ph-lect">${esc(texteLecture(it))}</span></div></div>
      <label class="ph-champ">Médicament<input class="champ ph-nom" data-f="nom" list="ph-noms-inv" value="${esc(it.nom || '')}" placeholder="nom du médicament" autocomplete="off" enterkeyhint="done"></label>
      <div class="ph-sugg">${sugg.length ? '<span class="mut">C\'est peut-être :</span>' + sugg.map(x => `<button type="button" class="ph-chip" data-sugg="${esc(x)}">${esc(x)}</button>`).join('') : ''}</div>
      <div class="ph-nouv">${noteProduit(it)}</div>
      <div class="ph-deux">
        <label class="ph-champ">Contenu d'un ${esc(u)}<span class="ph-cont"><input class="champ" data-f="contenance" inputmode="decimal" value="${esc(it.contenance === null || it.contenance === undefined ? '' : String(it.contenance).replace('.', ','))}" placeholder="ex. 100">
          <select class="champ" data-f="uniteC">${['ml', 'g', 'doses'].map(x => `<option${(it.uniteC || 'ml') === x ? ' selected' : ''}>${x}</option>`).join('')}</select></span></label>
        <div class="ph-champ">Combien de ${esc(pluriel(u))} ?<div class="ph-pm"><button type="button" class="btn" data-pm="-1" aria-label="Un de moins">−</button><input class="champ" data-f="nb" inputmode="numeric" value="${esc(it.nb)}" aria-label="Nombre de ${esc(pluriel(u))}"><button type="button" class="btn" data-pm="1" aria-label="Un de plus">+</button></div></div>
      </div>
      ${avecPct(p) ? `<div class="ph-champ">Un ${esc(u)} entamé ? Il est rempli à :</div>
        <div class="ph-pcts">${PCTS.map((x, n) => `<button type="button" class="ph-chip" data-pct="${n}" aria-pressed="${(it.pct === null || it.pct === undefined) ? x.v === null : x.v !== null && Math.abs(x.v - it.pct) < 0.01}">${x.t}</button>`).join('')}</div>` : ''}
      <div class="ph-tot">${esc(totalTexte(it))}</div>
      <div class="ph-barre"><button type="button" class="btn petit" data-retirer="${esc(it.k)}">Retirer cette photo</button><button type="button" class="btn petit" data-fermer="${esc(it.k)}">OK, replier</button></div>
    </div>`;
  }
  function recap() {
    const m = new Map();
    INV.items.forEach(it => {
      const nom = String(it.nom || '').trim(); if (!nom) return;
      const p = produitParNom(nom), k = p ? p.id : 'n:' + normP(sansDemo(nom)), q = quantiteItem(it, p);
      const r = m.get(k) || {p, nom: p ? p.nom : nom, q: 0, n: 0, manque: false, items: []};
      if (q === null) r.manque = true; else r.q = Math.round((r.q + q) * 1000) / 1000;
      r.n++; r.items.push(it); m.set(k, r);
    });
    return m;
  }
  function dessinerRecap() {
    const z = el.querySelector('#ph-recap'); if (!z) return;
    const m = recap(), l = [...m.values()], pas = produits().filter(p => !m.has(p.id));
    const man = id => String(INV.manuel[id] ?? '').trim() !== '' && numP(INV.manuel[id]) !== null;
    z.innerHTML = `<div class="card ph-recap"><b>${l.length ? 'Compté en photos : ' + l.length + ' médicament' + (l.length > 1 ? 's' : '') : 'Rien de compté pour l\'instant.'}</b>
      ${l.map(r => `<div class="ph-rl"><span>${esc(r.nom)}${r.p ? '' : ' <em class="ph-nv">nouveau</em>'}${r.n > 1 ? ` <small>(${r.n} photos)</small>` : ''}</span><b>${r.manque ? '<span class="ph-attn">contenu ?</span>' : esc(frP(r.q)) + ' ' + esc(pluriel(r.p ? r.p.unite : 'flacon', r.q))}</b></div>`).join('')}
      ${pas.length ? `<div class="mut ph-pas">Pas encore comptés (${pas.length}) : prends-les en photo, ou touche « Plus rien » s'il n'y en a plus.</div>
        ${pas.map(p => `<div class="ph-rl"><span>${esc(p.nom)}${man(p.id) ? ` <small>compté à la main : ${esc(INV.manuel[p.id])}</small>` : ''}</span>${man(p.id) ? '' : `<button type="button" class="ph-chip" data-zero="${esc(p.id)}" aria-pressed="${!!INV.zero[p.id]}">Plus rien</button>`}</div>`).join('')}` : ''}</div>`;
    const b = el.querySelector('[data-act="inventaire"]'), n = l.length + pas.filter(p => man(p.id) || INV.zero[p.id]).length;
    if (b) b.textContent = n ? `Enregistrer l'inventaire (${n} produit${n > 1 ? 's' : ''})` : "Enregistrer l'inventaire";
  }
  function dessinerItems() {
    const z = el.querySelector('#ph-items'); if (!z) return;
    z.innerHTML = INV.items.map(carteItem).join('');
    const b = el.querySelector('[data-act="photo-med"] span'); if (b) b.textContent = INV.items.length ? 'Photo du médicament suivant' : "Photo d'un médicament";
    dessinerRecap();
  }
  function majCarte(it, doux) {
    const c = el.querySelector(`[data-k="${CSS.escape(it.k)}"]`); if (!c || !c.parentNode) return;
    const i = INV.items.indexOf(it);
    if (!doux || !c.contains(document.activeElement) || !c.classList.contains('ph-it')) { c.outerHTML = carteItem(it, i); dessinerRecap(); return; }
    /* on est en train de taper dans cette carte : on ne remplace que ce qui a changé (le clavier reste ouvert) */
    const f = k => c.querySelector(`[data-f="${k}"]`);
    if (f('nom') && document.activeElement !== f('nom')) f('nom').value = it.nom || '';
    if (f('contenance') && document.activeElement !== f('contenance')) f('contenance').value = it.contenance === null || it.contenance === undefined ? '' : String(it.contenance).replace('.', ',');
    if (f('uniteC')) f('uniteC').value = it.uniteC || 'ml';
    const sugg = (it.sugg || []).filter(x => normP(x) !== normP(it.nom));
    c.querySelector('.ph-sugg').innerHTML = sugg.length ? '<span class="mut">C\'est peut-être :</span>' + sugg.map(x => `<button type="button" class="ph-chip" data-sugg="${esc(x)}">${esc(x)}</button>`).join('') : '';
    c.querySelector('.ph-lect').textContent = texteLecture(it);
    c.querySelector('.ph-nouv').innerHTML = noteProduit(it);
    c.querySelector('.ph-tot').textContent = totalTexte(it);
    dessinerRecap();
  }
  function choisirNom(it, nom, parToi) {
    it.nom = nom; if (parToi) it.nomTouche = true;
    const p = produitParNom(nom);
    if (p && numP(p.contenance) && it.contSource !== 'toi' && it.contSource !== 'lu') { it.contenance = numP(p.contenance); it.uniteC = p.unite_contenance || 'ml'; it.contSource = 'produit'; }
  }
  async function lecture(it) {
    const r = typeof ctx.lireTexte === 'function' ? await ctx.lireTexte(it.photo) : {texte: '', erreur: 'indisponible'};
    it.texte = String((r && r.texte) || '').slice(0, 600);
    try { await ETAT_PRET; } catch (e) { /* liste vide */ }
    const sugg = devinerProduit(it.texte, candidats()), c = lireContenance(it.texte);
    it.sugg = sugg.map(x => x.c.nom);
    if (c && it.contSource !== 'toi') { it.contenance = c.v; it.uniteC = c.unite; it.contSource = 'lu'; }
    const marque = sugg.length ? '' : motMarque(it.texte);
    if (!it.nomTouche && sugg[0]) choisirNom(it, sugg[0].c.nom, false);
    else if (!it.nomTouche && marque) choisirNom(it, marque, false);
    it.lecture = r && r.erreur && !it.texte ? 'erreur' : (sugg.length || marque || c ? 'ok' : 'rien');
    invSauver();
    if (INV && INV.items.includes(it)) majCarte(it, true);
  }
  async function ajouterPhoto(input, mode) {
    const ph = ctx.photo ? await ctx.photo(input, 1600) : null; if (!ph) return;
    if (!ph.dataUrl) { try { Object.defineProperty(ph, 'dataUrl', {value: urlDe(ph), enumerable: false, writable: true, configurable: true}); } catch (e) { /* rien */ } }
    if (mode === 'armoire') { INV.armoire = ph; const z = el.querySelector('#ph-armoire-etat'); if (z) z.innerHTML = '<span class="ph-ok">Photo de l\'armoire prise.</span>'; return; }
    INV.items.forEach(x => { x.ouvert = false; });
    const it = {k: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), photo: ph, mini: await miniature(urlDe(ph)), lecture: 'en cours', texte: '', sugg: [],
      nom: '', nomTouche: false, contenance: '', contSource: '', uniteC: 'ml', nb: 1, pct: null, ouvert: true};
    INV.items.push(it); invSauver(); dessinerItems();
    const c = el.querySelector(`[data-k="${CSS.escape(it.k)}"]`); if (c && c.scrollIntoView) c.scrollIntoView({block: 'start', behavior: 'smooth'});
    lecture(it);
  }
  function ecranInventaire() {
    invCharger(u);
    SUR_PHOTO = (input, mode) => ajouterPhoto(input, mode);
    const noms = [...new Set([...produits().map(p => p.nom), ...nomsSante()])].sort((a, b) => a.localeCompare(b));
    el.innerHTML = `<div class="ph ph-inv">${tete('Inventaire en photos')}
      ${INV.repris ? `<div class="alert i">Inventaire commencé repris (${INV.items.length} photo${INV.items.length > 1 ? 's' : ''}). <button type="button" class="btn petit" data-act="inv-vider">Tout recommencer</button></div>` : ''}
      ${ETAT.inventaire_mois ? '<div class="alert o">Inventaire de ce mois déjà fait. Tu peux en refaire un : il devient le nouveau point de départ.</div>' : ''}
      <div class="ph-info">Une photo par médicament : l'appli lit le nom et le contenu (corrige si besoin), tu dis combien tu en as et à combien est rempli le flacon entamé. Puis photo suivante.</div>
      <div id="ph-items"></div>
      <button type="button" class="btn ph-photo-bt" data-act="photo-med">${ICONE_PHOTO}<span>Photo d'un médicament</span></button>
      <div id="ph-recap"></div>
      <details class="card ph-plus"><summary>Compter sans photo</summary>
        <div class="mut">Seulement les produits que tu ne prends pas en photo (une case vide = pas compté).</div>
        ${produits().map(p => `<label class="ph-ligne"><span><b>${esc(p.nom)}</b><small>calculé : ${p.stock === null ? '?' : esc(frP(p.stock))} ${esc(p.unite)}</small></span>
          <input class="champ ph-nb" inputmode="decimal" data-manuel="${esc(p.id)}" value="${esc(INV.manuel[p.id] ?? '')}" aria-label="Compté : ${esc(p.nom)}"><span>${esc(p.unite)}</span></label>`).join('') || '<div class="mut">Aucun produit dans la liste.</div>'}
      </details>
      <div class="card ph-armoire"><div><b>Photo de l'armoire</b> <span class="mut">(facultatif)</span><div id="ph-armoire-etat">${INV.armoire ? '<span class="ph-ok">Photo de l\'armoire prise.</span>' : ''}</div></div>
        <button type="button" class="btn petit" data-act="photo-armoire">Prendre</button></div>
      <datalist id="ph-noms-inv">${noms.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div id="ph-msg"></div><button type="button" class="btn p ph-gros" data-act="inventaire">Enregistrer l'inventaire</button></div>`;
    brancher();
    fichierPhoto();
    INV.items.forEach(it => { if (it.lecture === 'rien' && !it.photo && it.mini && INV.repris) it.lecture = 'reprise'; });
    dessinerItems();
  }
  async function enregistrerInventaire(b, msg) {
    const sansNom = INV.items.findIndex(it => !String(it.nom || '').trim());
    if (sansNom >= 0) { INV.items.forEach((x, n) => { x.ouvert = n === sansNom; }); dessinerItems(); msg.innerHTML = `<div class="alert b">Photo ${sansNom + 1} : quel médicament ? Tape son nom.</div>`; return; }
    const m = recap(), comptes = [];
    for (const r of m.values()) {
      if (r.manque) { msg.innerHTML = `<div class="alert b">${esc(r.nom)} se compte en ml : mets le contenu d'un flacon.</div>`; return; }
      const avecC = r.items.find(it => numP(it.contenance));
      const c = {quantite: r.q, remarque: r.items.map(it => detailItem(it, r.p)).join(' + ') + ' (photo)'};
      if (avecC && avecPct(r.p)) Object.assign(c, {contenance: numP(avecC.contenance), unite_contenance: avecC.uniteC || 'ml'});
      comptes.push(r.p ? Object.assign(c, {id: r.p.id}) : Object.assign(c, {nom: r.nom}));
    }
    produits().filter(p => !m.has(p.id)).forEach(p => {
      const v = String(INV.manuel[p.id] ?? '').trim();
      if (v !== '' && numP(v) !== null && numP(v) >= 0) comptes.push({id: p.id, quantite: numP(v), remarque: 'compté sans photo'});
      else if (INV.zero[p.id]) comptes.push({id: p.id, quantite: 0, remarque: 'plus rien'});
    });
    if (!comptes.length) { msg.innerHTML = '<div class="alert b">Prends la photo d\'un médicament (ou compte un produit sans photo).</div>'; return; }
    const nbPhotos = INV.items.filter(it => it.photo || it.mini).length;
    b.disabled = true; b.textContent = 'Enregistrement…';
    try {
      const r = await api('inventaire', {_ecriture: true, _file: !!INV.armoire, photo: INV.armoire ? {base64: INV.armoire.base64, type: INV.armoire.type || 'image/jpeg'} : null,
        raison: INV.armoire ? '' : (nbPhotos ? 'photos des médicaments (' + nbPhotos + ')' : 'compté sans photo'), comptes});
      /* les photos des médicaments : dans Administration › Photos (par la file d'envoi : rien de perdu sans réseau) */
      INV.items.forEach(it => {
        const ph = it.photo || (it.mini ? {base64: it.mini.split(',')[1], type: 'image/jpeg'} : null); if (!ph || !ph.base64) return;
        const p = produitParNom(it.nom), lu = String(it.texte || '').replace(/\s+/g, ' ').trim().slice(0, 100);
        Promise.resolve(ctx.api('photos.enregistrer', {_ecriture: true, _file: true, module: 'pharmacie', cle: 'inventaire_medicament', ref: (it.nom + ' · ' + detailItem(it, p)).slice(0, 60),
          photo: {base64: ph.base64, type: ph.type || 'image/jpeg', largeur: ph.largeur || 0, hauteur: ph.hauteur || 0}, raison: '', exemple: '',
          chiffreLu: lu ? 'lu : ' + lu : '', chiffreRetenu: quantiteItem(it, p)})).catch(() => { /* la file réessaie */ });
      });
      const crees = (r && r.crees) || [], ecarts = (r && r.ecarts) || [];
      invVider();
      await afficher();
      const z = el.querySelector('#ph-msg');
      if (z) z.innerHTML = `<div class="alert o">${r && r.enAttente ? 'Pas de réseau : l\'inventaire partira dès que possible.' : 'Inventaire enregistré : ' + comptes.length + ' produit' + (comptes.length > 1 ? 's' : '') + '.'}
        ${crees.length ? '<br>Ajouté' + (crees.length > 1 ? 's' : '') + ' à la liste : ' + crees.map(esc).join(', ') + ' (mets leur seuil dans « Produits »).' : ''}
        ${ecarts.length ? '<br>Écarts avec le stock calculé : ' + ecarts.map(esc).join(' ; ') : ''}</div>`;
      bandeau(r && r.enAttente ? 'Inventaire en attente de réseau.' : 'Inventaire enregistré.', 'o');
    } catch (x) { msg.innerHTML = `<div class="alert w">${esc(x.message || x)}</div>`; b.disabled = false; dessinerRecap(); }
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
    const v6 = ETAT.v6 || {actif: false, gardes: 0, retires: 0, a_completer: 0};
    el.innerHTML = `<div class="ph">${tete('Produits de la pharmacie')}
      <div class="ph-info">Pas de prix ici : les prix restent dans la Partie Kevin. « Noms dans Horizon » : les noms exacts de l'export, séparés par ; (ex. le nom long du produit).</div>
      <div class="card ph-v6"><b>Liste de la santé v6</b>
        <div class="mut">${v6.actif ? esc(v6.gardes + ' produits gardés · ' + v6.retires + ' retirés' + (v6.a_completer ? ' · ' + v6.a_completer + ' à compléter (stock minimum ou conditionnement)' : '')) : 'Pas encore mise en place.'}</div>
        <button type="button" class="btn" data-act="v6-synchroniser">Mettre à jour la liste v6</button><div id="ph-v6-res"></div></div>
      <div class="ph-table"><table><thead><tr><th>Produit</th><th>Unité</th><th>Contenance</th><th>Stock minimum</th><th>Visé</th><th>Noms dans Horizon</th><th></th></tr></thead><tbody>
        ${(ETAT.produits || []).map(p => `<tr><td>${esc(p.nom)}${p.retire ? ' <em class="ph-nv gris">retiré</em>' : ''}</td><td>${esc(p.unite)}</td><td>${p.contenance ? esc(p.contenance + ' ' + (p.unite_contenance || '')) : (p.contenance_a_completer ? '<span class="ph-attn">à compléter</span>' : '')}</td><td>${p.au_besoin ? 'au besoin' : p.seuil_a_completer ? '<span class="ph-attn">à compléter</span>' : esc(frP(p.seuil))}</td><td>${esc(frP(p.vise))}</td><td>${esc(p.alias || '')}</td>
          <td><button type="button" class="btn petit" data-mod="${esc(p.id)}">Modifier</button></td></tr>`).join('')}</tbody></table></div>
      ${(ETAT.retires || []).length ? `<details class="card ph-retires"><summary>Produits retirés (${ETAT.retires.length}) : par quoi les remplacer</summary>
        ${ETAT.retires.map(r => `<div class="ph-rl ph-remp-l"><span><b>${esc(r.nom)}</b><small>${r.statut === 'remplace' ? 'À la place : ' + esc(r.par.map(x => x.nom).join(' ou ')) : r.statut === 'a_confirmer' ? '<span class="ph-attn">Remplaçant à confirmer par Kevin</span>' : 'Pas de remplaçant écrit'}${r.stock > 0 ? ' · il en reste ' + esc(frP(r.stock)) + ' ' + esc(r.unite) : ''}</small>
          ${r.stock_restant && r.stock_restant !== '—' ? `<small class="mut">Écrit dans l'encyclopédie : ${esc(r.stock_restant)} (règle pour finir les stocks : en attente de Kevin)</small>` : ''}</span></div>`).join('')}</details>` : ''}
      <form class="card ph-form" id="ph-form"><h3 id="ph-form-t">Ajouter un produit</h3><input type="hidden" name="id">
        <label>Produit<input class="champ" name="nom" list="ph-noms" required></label><datalist id="ph-noms">${noms.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        <label>Unité de stock<select class="champ" name="unite">${UNITES.map(x => `<option>${x}</option>`).join('')}</select></label>
        <div class="ph-deux"><label>Contenance<input class="champ" name="contenance" inputmode="decimal" placeholder="ex. 100"></label><label>Unité<select class="champ" name="unite_contenance"><option></option>${UNITES_CONTENANCE.map(x => `<option>${x}</option>`).join('')}</select></label></div>
        <div class="ph-deux"><label>Stock minimum<input class="champ" name="seuil" inputmode="decimal" required></label><label>Stock visé<input class="champ" name="vise" inputmode="decimal"></label></div>
        <label class="ph-case"><input type="checkbox" name="au_besoin"> Pas de stock permanent (commandé au besoin : jamais « épuisé » en rouge)</label>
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
    if (!kevin) { ONGLET = 'stock'; return ecranStock(); }   // les coûts (et les prix de la Partie Kevin) : Kevin seul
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
      if (mod) { const p = (ETAT.produits || []).find(x => x.id === mod.dataset.mod), f = el.querySelector('#ph-form');
        ['unite', 'unite_contenance'].forEach(k => { const sel = f.elements[k]; if (sel && p[k] && ![...sel.options].some(o => o.value === p[k])) sel.add(new Option(p[k], p[k])); });   // une unité écrite par la liste v6 (ex. « bouteille »)
        ['id', 'nom', 'unite', 'contenance', 'unite_contenance', 'seuil', 'vise', 'alias'].forEach(k => { if (f.elements[k]) f.elements[k].value = p[k] ?? ''; }); if (f.elements.au_besoin) f.elements.au_besoin.checked = !!p.au_besoin; el.querySelector('#ph-form-t').textContent = 'Modifier ' + p.nom; f.scrollIntoView({behavior: 'smooth'}); return; }
      /* inventaire en photos */
      const k = e.target.closest('[data-k]'), it = k && INV ? INV.items.find(x => x.k === k.dataset.k) : null;
      if (it) {
        const t = e.target.closest('[data-ouvrir],[data-fermer],[data-retirer],[data-sugg],[data-pm],[data-pct]');
        if (t && t.dataset.ouvrir !== undefined) { INV.items.forEach(x => { x.ouvert = x === it; }); dessinerItems(); const c = el.querySelector(`[data-k="${CSS.escape(it.k)}"]`); if (c && c.scrollIntoView) c.scrollIntoView({block: 'start'}); return; }
        if (t && t.dataset.fermer !== undefined) { it.ouvert = false; invSauver(); return majCarte(it); }
        if (t && t.dataset.retirer !== undefined) { INV.items = INV.items.filter(x => x !== it); invSauver(); return dessinerItems(); }
        if (t && t.dataset.sugg !== undefined) { choisirNom(it, t.dataset.sugg, true); invSauver(); return majCarte(it); }
        if (t && t.dataset.pm !== undefined) { it.nb = Math.max(0, Math.round(numP(it.nb) || 0) + Number(t.dataset.pm)); invSauver(); const f = k.querySelector('[data-f="nb"]'); if (f) f.value = it.nb; k.querySelector('.ph-tot').textContent = totalTexte(it); return dessinerRecap(); }
        if (t && t.dataset.pct !== undefined) { it.pct = PCTS[+t.dataset.pct].v; invSauver(); k.querySelectorAll('[data-pct]').forEach(x => x.setAttribute('aria-pressed', String(x === t))); k.querySelector('.ph-tot').textContent = totalTexte(it); return dessinerRecap(); }
      }
      const z0 = e.target.closest('[data-zero]');
      if (z0 && INV) { INV.zero[z0.dataset.zero] = !INV.zero[z0.dataset.zero]; invSauver(); return dessinerRecap(); }
      const rec = e.target.closest('[data-recu]');
      if (rec) { try { await api('recu', {_ecriture: true, commande: rec.dataset.recu}); bandeau('Reçu : stock mis à jour.', 'o'); afficher(); } catch (x) { bandeau(x.message); } return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const msg = el.querySelector('#ph-msg'), a = b.dataset.act;
      if (a === 'decompter') { b.disabled = true; try { const r = await api('decompter', {}); bandeau(r.decompte && r.decompte.attente ? r.decompte.attente : 'Décompte fait : ' + ((r.decompte || {}).sorties || 0) + ' sortie(s).', 'o'); afficher(); } catch (x) { bandeau(x.message); b.disabled = false; } return; }
      if (a === 'photo-med' || a === 'photo-armoire') { MODE_PHOTO = a === 'photo-armoire' ? 'armoire' : 'med'; fichierPhoto().click(); return; }
      if (a === 'inv-vider') { invVider(); return afficher(); }
      if (a === 'v6-synchroniser') {
        b.disabled = true; const z = el.querySelector('#ph-v6-res'); z.innerHTML = '<div class="mut">Mise à jour…</div>';
        try {
          const r = await api('v6_synchroniser', {_ecriture: true});
          z.innerHTML = `<div class="alert o">Liste v6 à jour : ${esc(r.ajoutes)} ajouté${r.ajoutes > 1 ? 's' : ''}, ${esc(r.modifies)} modifié${r.modifies > 1 ? 's' : ''}, ${esc(r.inchanges)} sans changement.
            ${(r.ecarts || []).length ? '<br>À voir : ' + r.ecarts.map(x => esc(x.produit + ' (' + x.champ + ' : gardé ' + x.garde + ', liste v6 ' + x.paquet + ')')).join(' ; ') : ''}
            ${(r.conserves || []).length ? '<br>Corrigés à la main, pas touchés : ' + r.conserves.map(esc).join(', ') : ''}
            ${(r.retires_avec_stock || []).length ? '<br>Retirés mais il en reste : ' + r.retires_avec_stock.map(x => esc(x.produit + ' (' + frP(x.stock) + ' ' + x.unite + ')')).join(', ') : ''}</div>`;
          b.disabled = false; bandeau('Liste v6 mise à jour.', 'o'); await charger();
        } catch (x) { z.innerHTML = `<div class="alert w">${esc(x.message || x)}</div>`; b.disabled = false; }
        return;
      }
      if (a === 'inventaire') return enregistrerInventaire(b, msg);
      if (a === 'copier') { const t = texteCommande(); try { await navigator.clipboard.writeText(t); bandeau('Liste copiée.', 'o'); } catch (x) { msg.innerHTML = `<pre class="ph-pre">${esc(t)}</pre>`; } return; }
      if (a === 'commander') {
        const lignes = [...el.querySelectorAll('[data-cmd]')].filter(c => c.checked).map(c => ({id: c.dataset.cmd, quantite: numP(el.querySelector(`[data-qte="${CSS.escape(c.dataset.cmd)}"]`).value)})).filter(x => x.quantite > 0);
        if (!lignes.length) { msg.innerHTML = '<div class="alert b">Coche au moins un produit.</div>'; return; }
        try { const r = await api('commander', {_ecriture: true, lignes}); bandeau('Commande notée.', 'o'); await afficher(); const m = el.querySelector('#ph-msg'); if (m && r && r.texte) m.innerHTML = `<pre class="ph-pre">${esc(r.texte)}</pre>`; }
        catch (x) { msg.innerHTML = `<div class="alert w">${esc(x.message || x)}</div>`; }
        return;
      }
      if (a === 'couts') return kevin ? voirCouts() : undefined;   // les coûts ne se calculent que pour Kevin
    };
    el.oninput = e => {
      if (!INV) return;
      const f = e.target.closest('[data-f]'), k = f && f.closest('[data-k]'), it = k ? INV.items.find(x => x.k === k.dataset.k) : null;
      if (it) {
        const c = f.dataset.f;
        if (c === 'nom') { it.nom = f.value; it.nomTouche = true; k.querySelector('.ph-nouv').innerHTML = noteProduit(it); }
        else if (c === 'contenance') { it.contenance = f.value; it.contSource = 'toi'; }
        else if (c === 'uniteC') it.uniteC = f.value;
        else if (c === 'nb') it.nb = f.value;
        k.querySelector('.ph-tot').textContent = totalTexte(it); invSauver(); return dessinerRecap();
      }
      const m = e.target.closest('[data-manuel]'); if (m) { INV.manuel[m.dataset.manuel] = m.value; invSauver(); dessinerRecap(); }
    };
    /* nom choisi (liste) ou fini de taper : la carte se redessine (unité, flacon entamé, contenance du produit) */
    el.onchange = e => {
      if (!INV) return;
      const f = e.target.closest('[data-f="nom"]'), k = f && f.closest('[data-k]'), it = k ? INV.items.find(x => x.k === k.dataset.k) : null;
      if (it && f.value !== it._nomVu) { it._nomVu = f.value; choisirNom(it, f.value, true); invSauver(); setTimeout(() => majCarte(it), 0); }
    };
  }
  return {afficher};
}
})();
