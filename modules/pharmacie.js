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
   liste v6 » (valideur).
   Inventaire V1 « Rien de faux » (25/12/2026) : un médicament à la fois, envoyé tout de suite, « J'ai fini » à la fin. L'appli ne choisit
   JAMAIS le nom : 3 ressemblances au plus, prises dans la liste de la ferme seulement ; rien n'est compté sans « Oui, c'est lui » ou un
   choix dans la liste. Elise et Kerian comptent aussi (réglage pharmacie.compteurs). Les COÛTS ne se calculent QUE dans l'onglet « Coûts » (Kevin seul) : aucun prix ailleurs dans l'écran. */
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

/* qui fait l'inventaire : le valideur, Kevin, et les prénoms du réglage (même règle que le serveur : pharmaCompteur_) */
const COMPTEURS = 'Elise ; Kerian';
const clePrenom = p => String(p ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/h/g, '').replace(/(.)\1/g, '$1').trim();
function estCompteur(ctx, u) {
  const v = reglageP(ctx, 'pharmacie.compteurs', COMPTEURS), moi = clePrenom((u || {}).prenom);
  return estValideur(ctx, u) || (!!moi && (Array.isArray(v) ? v : String(v).split(/\s*[;,]\s*/)).map(clePrenom).includes(moi));
}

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
  commandes: [], inventaireMois: false, aRanger: [], refaits: {},
  inconnus: [{date: '2026-12-05', animal: '9903', produit: 'Produit inconnu X', dose: '10 cc', raison: 'produit pas dans la pharmacie'}],
  retires_horizon: [{date: '2026-12-06', animal: '9904', produit: 'ANCIEN FAUX', dose: '10 ml', retire: 'Ancien produit FAUX (démo)', statut: 'remplace', texte: '« Ancien produit FAUX (démo) » est retiré. À la place : Seau FAUX (démo).', raison: 'produit retiré'}]
};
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
    const produits = DEMO.produits.filter(p => !p.retire || (p.stock || 0) > 0).map(p => ({id: p.id, nom: p.nom, unite: p.unite, stock: p.stock, seuil: p.seuil, vise: p.vise, statut: statutDemo(p), contenance: p.contenance, unite_contenance: p.unite_contenance, alias: p.alias, inventorie: p.stock !== null,
      au_besoin: !!p.au_besoin, seuil_a_completer: !!p.seuil_a_completer, retire: !!p.retire, note: noteDemo(p), inventaire: p.stock === null ? null : {date: '2026-12-01', quantite: p.stock}}));
    const retires = DEMO.produits.filter(p => p.retire).map(p => { const r = remplacementDemo(p); return {id: p.id, id6: p.id6, nom: p.nom, alias: p.alias, contenance: p.contenance, unite_contenance: p.unite_contenance, statut: r.statut, par: r.par, texte: r.texte, stock_restant: '', stock: p.stock, unite: p.unite}; });
    if (!estValideur(ctx, (ctx || {}).utilisateur)) {
      const c = estCompteur(ctx, (ctx || {}).utilisateur);
      return Object.assign({produits: produits.map(p => Object.assign({id: p.id, nom: p.nom, unite: p.unite, stock: p.stock, seuil: p.seuil, statut: p.statut, au_besoin: p.au_besoin, retire: p.retire, note: p.note},
        c ? {contenance: p.contenance, unite_contenance: p.unite_contenance, alias: p.alias, inventorie: p.inventorie, inventaire: p.inventaire} : {})), valideur: false},
      c ? {compteur: true, inventaire_format: 2, inventaire_mois: DEMO.inventaireMois, retires: retires.map(r => ({id: r.id, nom: r.nom, alias: r.alias, contenance: r.contenance, unite_contenance: r.unite_contenance, unite: r.unite, texte: r.texte}))} : {});
    }
    const enCours = {}; DEMO.commandes.filter(c => c.statut === 'commandée').forEach(c => { enCours[c.produit_id] = c.commandee; });
    const commande = produits.filter(p => (p.statut === 'rupture' || p.statut === 'sous_seuil') && !enCours[p.id])
      .map(p => ({id: p.id, produit: p.nom, stock: p.stock, seuil: p.seuil, unite: p.unite, statut: p.statut, quantite: Math.max(1, Math.ceil((p.vise || 2 * p.seuil) - Math.max(p.stock || 0, 0)))}));
    return {produits, valideur: true, compteur: true, inventaire_format: 2, a_ranger: DEMO.aRanger, kevin: estKevin((ctx || {}).utilisateur), commande, commandes: DEMO.commandes.filter(c => c.statut === 'commandée'), inconnus: DEMO.inconnus,
      retires_horizon: DEMO.retires_horizon, retires, v6: {actif: true, gardes: DEMO.produits.filter(p => p.id6 && !p.retire).length, retires: retires.length, a_completer: DEMO.produits.filter(p => p.seuil_a_completer).length, synchro: '2026-12-20 05:00:00'},
      inventaire_mois: DEMO.inventaireMois, depuis: '2026-12-01', mouvements: []};
  },
  produit: d => { let p = DEMO.produits.find(x => x.id === d.id); if (!p) { p = {id: 'PH' + String(DEMO.produits.length + 1).padStart(3, '0'), stock: null}; DEMO.produits.push(p); }
    Object.assign(p, {nom: d.nom, unite: d.unite, contenance: d.contenance, unite_contenance: d.unite_contenance, seuil: numP(d.seuil) || 0, vise: numP(d.vise) || 0, alias: d.alias || '', au_besoin: d.au_besoin === 'on' || d.au_besoin === true}); return {enregistre: true, id: p.id}; },
  v6_synchroniser: () => ({ajoutes: 0, modifies: 0, retires: 0, inchanges: DEMO.produits.filter(p => p.id6).length, total_gardes: DEMO.produits.filter(p => p.id6 && !p.retire).length, total_retires: DEMO.produits.filter(p => p.retire).length,
    ecarts: [], conserves: [], retires_avec_stock: [], a_completer: {stock_minimum: DEMO.produits.filter(p => p.seuil_a_completer).map(p => p.nom), conditionnement: []}}),
  /* mêmes règles que le serveur (mod_pharmacie_inventaire_) : jamais de produit créé, rien de compté sans « confirme » */
  inventaire: (d, ctx) => {
    const f2 = numP(d.format) >= 2, moi = ((ctx || {}).utilisateur || {}).prenom || '', out = {enregistre: true, ecarts: [], gros_ecarts: [], prevenus: [], a_ranger: [], photo: !!d.photo, crees: []};
    if (!f2 && !d.photo && !d.raison) throw new Error("Prends la photo de l'armoire, ou dis pourquoi tu ne peux pas.");
    (d.comptes || []).forEach(c => {
      const p = c.id ? DEMO.produits.find(x => x.id === c.id) : null;
      if (!p || (f2 ? c.confirme !== true : /\(photo\)\s*$/.test(c.remarque || ''))) { const nom = (p && p.nom) || c.nom || ''; out.a_ranger.push(nom || 'médicament pas reconnu'); DEMO.aRanger.push({date: isoJour(), prenom: moi, produit: nom, raison: p ? 'nom pas confirmé' : 'médicament pas reconnu'}); return; }
      const cle = String(d.inventaire || '') + ':' + p.id, base = cle in DEMO.refaits ? DEMO.refaits[cle] : p.stock, q = numP(c.quantite); DEMO.refaits[cle] = base;
      if (base !== null && base !== q) out.ecarts.push(p.nom + ' : compté ' + q + ', calculé ' + base);
      if (grosEcart(q, base, p)) { out.gros_ecarts.push({id: p.id, produit: p.nom, compte: q, calcule: base, unite: p.unite}); out.prevenus = valideurs(ctx).filter(x => clePrenom(x) !== clePrenom(moi)); }
      p.stock = q; });
    if (!f2 || d.fini) DEMO.inventaireMois = true;
    return out; },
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
    if (!e.inventaire_mois) out.push({id: 'pharma_inventaire', module: 'pharmacie', niveau: 'jaune', titre: 'Inventaire de la pharmacie du mois', sous: "un médicament à la fois", lien: 'pharmacie?onglet=inventaire'});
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

/* ---------- inventaire V1 « Rien de faux » : un médicament à la fois ----------
   Photo (ou liste) → « Oui, c'est lui » → combien, part du flacon entamé, « périme le », « ouvert le » → Enregistrer : ça part tout de suite.
   La lecture de l'étiquette (ctx.lireTexte) ne sert qu'à montrer 3 ressemblances au plus : elle ne choisit rien et ne remplit rien.
   Compté = (nombre − 1) + part de celui qui est entamé. La contenance vient de la fiche du produit, jamais de la photo.
   Plusieurs comptes du même produit LE MÊME JOUR : « Ajouter » ou « Remplacer » ; un autre jour, on recompte tout ; le téléphone envoie toujours le TOTAL (une ligne = tout le produit).
   Brouillon et suite des comptages gardés sur le téléphone, par personne ; photo entière dans le coffre du module. */
const CLE_INV = 'arvorik_pharmacie_inventaire_v1_';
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
/* candidats = [{nom, noms:[…]}] → les 3 plus proches du texte lu (score 0,6 à 1) : des PROPOSITIONS, jamais un choix */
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
const isoJour = d => { const x = d || new Date(), z = n => String(n).padStart(2, '0'); return x.getFullYear() + '-' + z(x.getMonth() + 1) + '-' + z(x.getDate()); };
const jourFr = d => String(d || '').split('-').reverse().join('/');
const rondP = n => Math.round(n * 1000) / 1000;
/* pluriel à partir de 2 (même règle que le serveur : pharmaPluriel_) ; ml, kg… ne changent pas ; seau → seaux */
const pluriel = (u, n = 2) => !(n >= 2) || /[sxz]$/.test(u) || /^(ml|cl|l|mg|g|kg|ui)$/i.test(u) ? u : u + (/au$/.test(u) ? 'x' : 's');
/* un produit compté en ml, L, g ou kg : en flacons si sa fiche dit la contenance, sinon directement dans son unité (jamais une contenance devinée) */
const enMesure = p => !!p && /^(ml|l|g|kg)$/i.test(p.unite || '');
const direct = p => enMesure(p) && !(numP(p.contenance) > 0);
const uniteNb = p => !p ? 'flacon' : enMesure(p) && !direct(p) ? 'flacon' : p.unite || 'unité';
const avecPct = p => !direct(p) && (!p || uniteNb(p) === 'flacon' || numP(p.contenance) > 1 || /^(ml|l|g|kg)$/i.test(String(p.unite_contenance || '')));
const pctTexte = v => { const x = PCTS.find(y => y.v !== null && Math.abs(y.v - v) < 0.01); return x ? x.t : frP(v, 0) + ' %'; };
const nbTape = v => { const s = String(v ?? '').replace(/\s/g, ''); return /^\d{1,6}([.,]\d{1,3})?$/.test(s) ? Number(s.replace(',', '.')) : null; };
const entame = (it, p) => avecPct(p) && it.pct !== null && it.pct !== undefined && nbTape(it.nb) !== 0 ? it.pct : null;
/* pourquoi ce compte ne peut pas être enregistré ('' = bon) */
function erreurItem(it, p) {
  const n = nbTape(it.nb), auj = isoJour();
  if (String(it.nb ?? '').trim() === '') return 'Combien en as-tu ?';
  if (n === null) return 'Nombre pas compris : tape seulement des chiffres.';
  if (entame(it, p) !== null && n % 1) return 'Un entamé est déjà choisi : tape un nombre entier (avec celui qui est entamé).';
  if (it.perime && !/^20\d{2}-\d{2}-\d{2}$/.test(it.perime)) return '« Périme le » : date pas comprise.';
  if (entame(it, p) !== null && it.ouvert && (!/^20\d{2}-\d{2}-\d{2}$/.test(it.ouvert) || it.ouvert > auj)) return '« Ouvert le » : cette date n\'est pas possible.';
  return '';
}
/* quantité comptée, dans l'unité de stock du produit (null : nombre vide ou pas compris) */
function quantiteItem(it, p) {
  const nb = nbTape(it.nb), pct = entame(it, p); if (nb === null || (pct !== null && nb % 1)) return null;
  const q = pct === null || !nb ? nb : nb - 1 + pct / 100;
  return enMesure(p) && !direct(p) ? Math.round(q * numP(p.contenance) * facteurMesure(p) * 10) / 10 : rondP(q);
}
/* flacon de 1 L d'un produit compté en ml : ×1000 ; unités pas comparables (g et ml) : 1, comme la fiche le dit */
function facteurMesure(p) { const F = {ml: ['v', 1], l: ['v', 1000], g: ['m', 1], kg: ['m', 1000]}, a = F[String(p.unite).toLowerCase()], b = F[String(p.unite_contenance || p.unite).toLowerCase()]; return a && b && a[0] === b[0] ? b[1] / a[1] : 1; }
const estPerime = (d, jour) => !!d && d < (jour || isoJour());
/* « 3 flacons, dont 1 entamé à ½, ouvert le 02/12/2026 » */
function detailItem(it, p) {
  const nb = nbTape(it.nb) || 0, pct = entame(it, p);
  return frP(nb, 3) + ' ' + (direct(p) ? p.unite : pluriel(uniteNb(p), nb)) + (pct !== null ? ', dont 1 entamé à ' + pctTexte(pct) + (it.ouvert ? ', ouvert le ' + jourFr(it.ouvert) : '') : '')
    + (it.perime ? (estPerime(it.perime) ? ', PÉRIMÉ depuis le ' : ', périme le ') + jourFr(it.perime) : '');
}
/* groupes = [{quantite, perime}] → {total (sans les périmés), perimes} */
const totalGroupes = l => ({total: rondP((l || []).filter(g => !g.perime).reduce((s, g) => s + g.quantite, 0)), perimes: rondP((l || []).filter(g => g.perime).reduce((s, g) => s + g.quantite, 0))});
/* gros écart : plus de 20 % ET au moins 1 unité entière (même règle que le serveur : pharmaGrosEcart_) ; pas de calcul = jamais */
function grosEcart(compteQ, calcule, p) {
  if (calcule === null || calcule === undefined) return false;
  const entiere = enMesure(p) && !direct(p) ? numP(p.contenance) * facteurMesure(p) : 1, e = rondP(Math.abs(compteQ - calcule));
  return e >= entiere && e > rondP(Math.abs(calcule) * 0.2);
}
let INV = null, FICHIER = null, SUR_PHOTO = null, REDESSINER = null, ETAT_PRET = null, MSG_INV = '';
const REPONDU = new WeakSet();   // le « + » n'ouvre l'appareil photo qu'une fois
const uidP = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const cleInv = prenom => CLE_INV + normP(prenom);
const invNeuf = prenom => ({prenom, id: 'I' + uidP(), quand: Date.now(), en: null, lignes: [], fini: null, finiEnvoi: ''});
/* même personne : on reprend. Rien touché depuis 3 jours : un nouvel inventaire commence (le compte en cours, lui, reste) */
function invCharger(u) {
  if (!INV || INV.prenom !== u.prenom) { const b = LS.lire(cleInv(u.prenom)); INV = b && b.prenom === u.prenom ? Object.assign(invNeuf(u.prenom), b) : invNeuf(u.prenom); if (INV.en) { INV.en.repris = true; if (INV.en.lecture === 'en cours') INV.en.lecture = 'rien'; } }
  if (Date.now() - (INV.quand || 0) > 3 * 864e5) { const en = INV.en, gardees = INV.lignes.filter(l => l.etat !== 'parti'); INV = Object.assign(invNeuf(u.prenom), {en, avant: gardees}); }
  return INV;
}
function invEcrire(inv) {
  const o = Object.assign({}, inv, {en: inv.en ? Object.assign({}, inv.en) : null}); if (o.en) delete o.en.photo;
  try { localStorage.setItem(cleInv(inv.prenom), JSON.stringify(o)); return true; }
  catch (e) { if (o.en) o.en.mini = ''; try { localStorage.setItem(cleInv(inv.prenom), JSON.stringify(o)); return true; } catch (e2) { return false; } }
}
function invSauver() { if (INV) { INV.quand = Date.now(); return invEcrire(INV); } return true; }
/* la file d'envoi du socle dit ce qui est parti, refusé, réessayé ou abandonné : l'état affiché est toujours le vrai */
const RECUS = new Map();   // réponses arrivées avant que la ligne soit écrite à l'écran (réseau très rapide)
function surFile(id, f) {
  if (!id) return;
  const l = INV ? [INV] : [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(CLE_INV) && !(INV && k === cleInv(INV.prenom))) { const b = LS.lire(k); if (b) l.push(b); } } } catch (e) { /* rien */ }
  l.forEach(inv => { const x = [...(inv.lignes || []), ...(inv.avant || [])].find(y => y.envoi === id); if (x) f(x, inv); else if (inv.finiEnvoi === id) f({}, inv); else return; invEcrire(inv); if (inv === INV && REDESSINER) REDESSINER(); });
}
const marquerParti = (x, r) => { x.etat = 'parti'; x.erreur = ''; if (r && (r.gros_ecarts || []).length) x.prevenus = (r.prevenus || []).join(', '); };
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('arvorik:envoye', e => { const d = e.detail || {}; if (/^ph/.test(d._id || '')) RECUS.set(d._id, d.reponse || {}); surFile(d._id, x => marquerParti(x, d.reponse)); });
  document.addEventListener('arvorik:refuse', e => surFile((e.detail || {})._id, x => { x.etat = 'refus'; x.erreur = e.detail.erreur || ''; }));
  document.addEventListener('arvorik:reessai', e => surFile((e.detail || {})._id, x => { x.etat = 'attente'; x.erreur = ''; }));
  document.addEventListener('arvorik:abandon', e => surFile((e.detail || {})._id, (x, inv) => { ['lignes', 'avant'].forEach(k => { if (inv[k]) inv[k] = inv[k].filter(y => y !== x); }); }));
}
/* un seul champ « photo » pour toute la page (il survit aux changements d'écran : la photo prise arrive toujours) */
function fichierPhoto() {
  if (FICHIER && FICHIER.isConnected) return FICHIER;
  FICHIER = document.createElement('input');
  Object.assign(FICHIER, {type: 'file', accept: 'image/*', id: 'ph-fichier', hidden: true});
  FICHIER.setAttribute('capture', 'environment');
  FICHIER.addEventListener('change', () => { const f = FICHIER; if (f.files && f.files[0] && SUR_PHOTO) Promise.resolve(SUR_PHOTO(f)).catch(e => console.error(e)).finally(() => { f.value = ''; }); });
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

const ONGLETS = [{id: 'stock', titre: 'Stock'}, {id: 'inventaire', titre: 'Inventaire', c: true}, {id: 'commande', titre: 'Commande', v: true}, {id: 'produits', titre: 'Produits', v: true}, {id: 'couts', titre: 'Coûts', k: true}];
let ONGLET = 'stock', ETAT = null;

ARV.modules.pharmacie = {
  titre: 'Pharmacie',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 8v8M8 12h8"/></svg>',
  groupe: 'sante',
  roles: ['salarie', 'kevin'],
  css: true,
  reglages: {
    'pharmacie.compteurs': {defaut: COMPTEURS, titre: 'Pharmacie : qui fait l\'inventaire des médicaments, en plus du valideur et de Kevin (prénoms séparés par ;)'},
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
    const inv = {titre: 'Pharmacie', sous: 'inventaire : une photo par médicament', params: {onglet: 'inventaire'}}, stock = {titre: 'Pharmacie', sous: 'stock des médicaments, produit presque vide'};
    return estValideur(ctx, u) ? [inv] : estCompteur(ctx, u) ? [inv, stock] : [stock];
  },
  rendre(el, ctx) {
    if (ctx.demo) CTX_DEMO = ctx;
    const p = ctx.params || {};
    if (p.onglet && ONGLETS.some(o => o.id === p.onglet)) ONGLET = p.onglet;
    /* venu du « + » : l'appareil photo s'ouvre tout de suite (si le navigateur le permet encore, sinon le gros bouton vert) */
    if (ONGLET === 'inventaire' && p.saisie && !REPONDU.has(p) && estCompteur(ctx, ctx.utilisateur) && typeof navigator !== 'undefined' && navigator.userActivation && navigator.userActivation.isActive) {
      REPONDU.add(p); invCharger(ctx.utilisateur || {});
      if (!INV.en) try { fichierPhoto().click(); } catch (e) { /* le bouton reste là */ }
    }
    vue(el, ctx).afficher();
  },
  /* « À corriger » et saisies en attente (écran « Cette appli ») : dire de quel médicament il s'agit */
  decrireSaisie(action, d) {
    if (action !== 'pharmacie.inventaire') return '';
    const c = (d.comptes || [])[0];
    return c ? 'Inventaire : ' + (c.nom || 'médicament pas reconnu') + (c.confirme ? ' · ' + (c.remarque || c.quantite) : '') : 'Inventaire de la pharmacie : j\'ai fini';
  },
  demo: {},
  _outils: {coutsPharmacie, estValideur, estCompteur, DEMO_API, devinerProduit, quantiteItem, detailItem, pluriel, erreurItem, grosEcart, totalGroupes, estPerime, DEMO}
};
Object.keys(DEMO_API).forEach(k => { const f = (d, c) => DEMO_API[k](d || {}, c || CTX_DEMO); ARV.modules.pharmacie.demo[k] = f; ARV.modules.pharmacie.demo['pharmacie.' + k] = f; });

function vue(el, ctx) {
  const esc = ctx.esc || escP, u = ctx.utilisateur || {}, kevin = estKevin(u), val = estValideur(ctx, u), compte = estCompteur(ctx, u);
  const api = (a, d) => ctx.api('pharmacie.' + a, d || {});
  const bandeau = (m, n) => { if (ctx.bandeau) ctx.bandeau(m, n); };
  if (compte) SUR_PHOTO = input => { invCharger(u); return ajouterPhoto(input); };
  REDESSINER = () => { if (el.isConnected !== false && ONGLET === 'inventaire' && INV && !INV.en) ecranInventaire(); };
  let couts = null;   // coûts de Kevin : en mémoire seulement, effacés quand l'appli passe en arrière-plan
  EFFACER = () => { couts = null; const z = el.querySelector('#ph-couts'); if (z && z.innerHTML) z.innerHTML = '<div class="mut">Chiffres effacés (appli en arrière-plan). Touche « Voir les coûts ».</div>'; };

  function tete(titre) {
    const l = ONGLETS.filter(o => (!o.v || val) && (!o.c || compte) && (!o.k || kevin));
    return `<div class="ph-tete"><div class="mut">Santé · pharmacie</div><h2>${esc(titre)}</h2></div>
      <nav class="ph-onglets">${l.map(o => `<button type="button" class="ph-onglet" data-o="${o.id}" aria-pressed="${ONGLET === o.id}">${esc(o.titre)}</button>`).join('')}</nav>`;
  }
  async function charger() {
    try { ETAT = await api('etat', {}); LS.ecrire(CLE_ETAT, {prenom: u.prenom, quand: Date.now(), 
      produits: (ETAT.produits || []).map(p => Object.assign({id: p.id, nom: p.nom, unite: p.unite, stock: p.stock, seuil: p.seuil, statut: p.statut}, compte ? {contenance: p.contenance, unite_contenance: p.unite_contenance, alias: p.alias, cond_texte: p.cond_texte, inventorie: p.inventorie, inventaire: p.inventaire, retire: p.retire, note: p.note} : {})),
      retires: compte ? (ETAT.retires || []).map(r => ({id: r.id, nom: r.nom, alias: r.alias, contenance: r.contenance, unite_contenance: r.unite_contenance, unite: r.unite, texte: r.texte})) : [], inventaire_format: ETAT.inventaire_format, inventaire_mois: ETAT.inventaire_mois}); }
    catch (e) { const c = LS.lire(CLE_ETAT); ETAT = c && c.prenom === u.prenom ? {produits: c.produits, retires: c.retires || [], inventaire_format: c.inventaire_format, inventaire_mois: c.inventaire_mois, horsReseau: c.quand, valideur: false} : {produits: [], erreur: e.message || String(e)}; }
    try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'pharmacie'}})); } catch (e) { /* rien */ }
  }
  async function afficher() {
    if (!val && ONGLET !== 'stock' && !(compte && ONGLET === 'inventaire')) ONGLET = 'stock';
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
      ${compte ? `<button type="button" class="btn ph-photo-bt" data-o="inventaire">${ICONE_PHOTO}<span>Inventaire</span></button>` : ''}
      ${val && (ETAT.a_ranger || []).length ? `<div class="card ph-prod jaune"><b>Inventaire : médicaments pas reconnus</b>${ETAT.a_ranger.map(x => `<div class="mut">${esc(jourFr(x.date))} · ${esc(x.prenom)}${x.produit ? ' · ' + esc(x.produit) : ''} : ${esc(x.raison)}</div>`).join('')}
          <div class="mut">Rien n'est compté pour eux. Kevin voit les photos dans Administration › Photos (étape « a_ranger »).</div></div>` : ''}
      ${l.length ? l.map(carte).join('') : '<div class="alert i">Aucun produit encore. ' + (val ? 'Ajoute-les dans l\'onglet « Produits ».' : '') + '</div>'}
      ${val ? `<div class="ph-barre"><button type="button" class="btn" data-act="decompter">Relire Horizon et décompter</button>${ETAT.depuis ? `<span class="mut">Décompte depuis le ${esc(String(ETAT.depuis).split('-').reverse().join('/'))}</span>` : '<span class="mut">Le décompte commence au premier inventaire.</span>'}</div>
        ${(ETAT.inconnus || []).length ? `<div class="card ph-prod jaune"><b>Traitements Horizon pas décomptés</b>${ETAT.inconnus.map(x => `<div class="mut">${esc(String(x.date).split('-').reverse().join('/'))} · ${esc(x.animal)} · ${esc(x.produit)} · ${esc(x.dose)} : ${esc(x.raison)}</div>`).join('')}
          <div class="mut">Ajoute le nom Horizon au produit (onglet Produits), ou l'unité de la dose.</div></div>` : ''}
        ${(ETAT.retires_horizon || []).length ? `<div class="card ph-prod gris"><b>Produit retiré saisi dans Horizon</b>${ETAT.retires_horizon.map(x => `<div class="mut">${esc(String(x.date).split('-').reverse().join('/'))} · ${esc(x.animal)} · ${esc(x.produit)} ${esc(x.dose)}</div><div class="ph-remp">${esc(x.texte)}</div>`).join('')}
          <div class="mut">Rien n'est décompté pour ces lignes. Corrige la saisie dans Horizon si besoin.</div></div>` : ''}` : ''}
      <div id="ph-msg"></div></div>`;
    brancher();
  }
  /* ----- inventaire : un médicament à la fois ----- */
  /* la liste de la ferme (base) : actifs ET retirés, chacun sous son nom. Aucun autre nom n'est jamais proposé. */
  function tous() {
    const l = ((ETAT && ETAT.produits) || []).map(p => Object.assign({}, p, {texte: p.retire ? p.note : ''})), vus = new Set(l.map(p => p.id));
    ((ETAT && ETAT.retires) || []).forEach(r => { if (r.id && !vus.has(r.id)) l.push(Object.assign({}, r, {retire: true, sansCalcul: true})); });
    return l;
  }
  const produit = id => tous().find(p => p.id === id) || null;
  const taille = p => numP(p.contenance) > 0 ? uniteNb(p) + ' de ' + frP(numP(p.contenance)) + ' ' + (p.unite_contenance || '') : p.cond_texte || p.unite || '';
  const nomListe = p => `<b>${esc(p.nom)}</b><small>${esc(taille(p))}</small>${p.retire ? `<small class="ph-ret"><em class="ph-nv gris">Retiré</em> ${esc(String(p.texte || '').replace(/^«[^»]*» est retiré\.\s*/, ''))}</small>` : ''}`;
  /* « Ajouter » : seulement à un comptage d'aujourd'hui (entre deux jours, des flacons ont pu servir) */
  const ligneDuJour = id => { const l = ligneDe(id); return l && isoJour(new Date(l.quand)) === isoJour() ? l : null; };
  const texteAutreJour = l => 'Ce comptage date du ' + jourFr(isoJour(new Date(l.quand))).slice(0, 5) + '. Recompte tout ce produit.';
  const ligneDe = id => INV.lignes.find(l => l.id === id) || null;
  const vignette = en => { const m = en.mini || urlDe(en.photo); return m ? `<img class="ph-mini grand" src="${esc(m)}" alt="Photo du médicament">` : ''; };
  const coffre = () => ctx.coffre || {ecrire: async () => {}, lire: async () => null, effacer: async () => {}};
  function ecranInventaire() {
    invCharger(u);
    const en = INV.en;
    if (en && en.etape === 'compte' && !produit(en.id)) en.etape = 'choix';
    const corps = !en ? accueilInv() : en.etape === 'liste' ? listeInv(en) : en.etape === 'compte' ? compteInv(en) : choixInv(en);
    el.innerHTML = `<div class="ph ph-inv">${tete('Inventaire des médicaments')}
      ${ETAT && ETAT.erreur ? `<div class="alert w">${esc(ETAT.erreur)}</div>` : ''}${corps}${en && en.etape === 'compte' ? '' : `<div id="ph-msg">${MSG_INV}</div>`}</div>`;
    MSG_INV = '';
    brancher(); fichierPhoto();
    if (en && en.photoId && !en.photo && !en.photoPerdue) reprendrePhoto(en);
  }
  const dire = (t, n = 'b') => { const z = el.querySelector('#ph-msg'); if (z) { z.innerHTML = `<div class="alert ${n}" role="status">${t}</div>`; if (z.scrollIntoView) z.scrollIntoView({block: 'nearest'}); } };
  const ETATS_LIGNE = {attente: ['ph-attente', 'En attente : gardé sur le téléphone'], parti: ['ph-ok', 'Parti'], refus: ['ph-attn', 'À corriger : pas dans la base'], doute: ['ph-attn', 'Je ne sais pas si c\'est parti : regarde dans « Stock »']};
  const ligneInv = l => `<div class="ph-it-r ${l.etat === 'refus' || l.etat === 'doute' ? 'orange' : ''}"><span><b>${esc(l.nom || 'Médicament pas reconnu')}</b>${l.id ? `<small>${esc(frP(l.total, 3))} ${esc(pluriel(l.unite, l.total))}${l.perimes ? ' · périmé, mis à part : ' + esc(frP(l.perimes, 3)) : ''}</small>` : '<small>Rien n\'est compté. La photo est mise de côté, Kevin la regardera.</small>'}
      <small class="${ETATS_LIGNE[l.etat][0]}">${ETATS_LIGNE[l.etat][1]}${l.etat === 'refus' && l.erreur ? ' (« ' + esc(l.erreur) + ' »)' : ''}</small>${l.gros ? `<small class="ph-attn">Loin du stock calculé${l.prevenus ? ' : ' + esc(l.prevenus) + ' est prévenu' : l.etat === 'attente' && l.avertir ? ' : ' + esc(l.avertir) + ' sera prévenu' : ''}.</small>` : ''}</span>
      ${l.id && !INV.fini ? `<button type="button" class="btn petit" data-inv="recompter" data-id="${esc(l.id)}">Corriger</button>` : ''}</div>`;
  function accueilInv() {
    const l = INV.lignes, comptes = l.filter(x => x.id), actifs = tous().filter(p => !p.retire), pas = actifs.filter(p => !ligneDe(p.id)), refus = [...l, ...(INV.avant || [])].some(x => x.etat === 'refus');
    if (l.some(x => x.etat === 'attente') || (INV.avant || []).length) verifierFile();
    return `${INV.fini ? `<div class="alert o"><b>Inventaire fini : ${comptes.length} médicament${comptes.length > 1 ? 's' : ''}.</b> La prochaine photo commence un nouvel inventaire.</div>`
      : l.length ? '' : `<div class="ph-info">Prends l'étiquette en photo : une seule boîte ou un seul flacon par photo. Tu dis lequel c'est, combien il y en a, et ça part.${ETAT.inventaire_mois ? ' L\'inventaire de ce mois est déjà fait : tu peux recompter.' : ''}</div>`}
      ${ETAT.horsReseau ? `<div class="alert w">Pas de réseau : tu peux compter, tout est gardé sur le téléphone.</div>` : ''}
      ${actifs.length ? '' : '<div class="alert w">La liste des médicaments n\'est pas sur ce téléphone : ouvre cet écran une fois avec du réseau.</div>'}
      <button type="button" class="btn ph-photo-bt" data-inv="photo">${ICONE_PHOTO}<span>${l.length && !INV.fini ? 'Photo du médicament suivant' : 'Photo du médicament'}</span></button>
      <button type="button" class="btn ph-gros" data-inv="sans-photo">Compter sans photo</button>
      ${refus ? '<div class="alert w">Une saisie n\'est pas passée. Elle est gardée : ouvre « Cette appli » pour la renvoyer.</div>' : ''}
      ${l.length || (INV.avant || []).length ? `<div id="ph-lignes">${l.slice().reverse().map(ligneInv).join('')}${(INV.avant || []).map(ligneInv).join('')}</div>` : ''}
      ${comptes.length && !INV.fini ? `<details class="card ph-plus"><summary>Pas encore comptés : ${pas.length}</summary>${pas.map(p => `<button type="button" class="ph-choix" data-inv="recompter" data-id="${esc(p.id)}">${nomListe(p)}</button>`).join('')}</details>
        ${INV.demandeFin ? `<div class="card ph-recap"><b>${pas.length} médicament${pas.length > 1 ? 's' : ''} pas compté${pas.length > 1 ? 's' : ''}.</b><div class="mut">Leur stock ne change pas.</div>
          <button type="button" class="btn p ph-gros" data-inv="fini-oui">Oui, j'ai fini</button><button type="button" class="btn ph-gros" data-inv="fini-non">Non, je continue</button></div>`
          : '<button type="button" class="btn ph-gros" data-inv="fini">J\'ai fini</button>'}` : ''}`;
  }
  /* une ligne « en attente » qui n'est plus dans la file : partie si la base montre ce compte, sinon on dit qu'on ne sait pas */
  let verif = false;
  async function verifierFile() {
    if (verif || typeof ctx.saisiesGardees !== 'function') return; verif = true;
    try {
      const file = await ctx.saisiesGardees(); let change = false;
      [...INV.lignes, ...(INV.avant || [])].forEach(l => {
        if (l.etat === 'parti' || Date.now() - l.quand < 3000) return;
        const f = file.find(x => x._id === l.envoi), p = l.id && ((ETAT.produits || []).concat(ETAT.retires || [])).find(x => x.id === l.id), i = p && p.inventaire;
        const neuf = f ? (f.refus ? 'refus' : 'attente') : i && i.date === isoJour(new Date(l.quand)) && i.quantite === l.total ? 'parti' : 'doute';
        if (neuf !== l.etat) { l.etat = neuf; if (f && f.refus) l.erreur = f.refus; change = true; }
      });
      if (change) { invEcrire(INV); if (REDESSINER) REDESSINER(); }
    } catch (e) { /* l'état reste « en attente » */ } finally { verif = false; }
  }
  function propositions(en) {
    if (en.lecture === 'en cours') return '<div class="mut" role="status">Je lis l\'étiquette…</div>';
    const l = (en.props || []).map(produit).filter(Boolean);
    if (!l.length) return '<div class="mut" role="status">Je n\'ai pas reconnu l\'étiquette : choisis dans la liste.</div>';
    return `<b>Est-ce l'un de ceux-là ? Regarde bien l'étiquette.</b>${l.map(p => `<div class="card ph-prop">${nomListe(p)}<button type="button" class="btn p ph-gros" data-inv="oui" data-id="${esc(p.id)}">Oui, c'est lui</button></div>`).join('')}`;
  }
  const photoPerdue = en => en.photoPerdue ? '<div class="alert w">La photo n\'a pas pu être gardée sur ce téléphone : reprends-la.</div>' : '';
  /* les boutons sont AU-DESSUS des propositions : rien ne bouge sous le doigt quand la lecture finit */
  function choixInv(en) {
    return `<div class="card ph-tenir">${vignette(en)}<div><h3>C'est quel médicament ?</h3>${en.repris ? '<div class="mut">Repris là où tu en étais.</div>' : ''}</div></div>${photoPerdue(en)}
      <div class="ph-deux"><button type="button" class="btn ph-gros" data-inv="liste">Choisir dans la liste</button><button type="button" class="btn ph-gros" data-inv="sais-pas">Je ne sais pas</button></div>
      <div id="ph-props">${propositions(en)}</div>
      <div class="ph-barre"><button type="button" class="btn petit" data-inv="photo">Reprendre la photo</button><button type="button" class="btn petit" data-inv="annuler">Annuler ce médicament</button></div>`;
  }
  function choixListe(en) {
    const q = normP(en.cherche || ''), l = tous().filter(p => !q || [p.nom, ...String(p.alias || '').split(/\s*;\s*/)].some(n => normP(n).includes(q))).sort((a, b) => !!a.retire - !!b.retire || a.nom.localeCompare(b.nom));
    return l.map(p => { const f = ligneDe(p.id); return `<button type="button" class="ph-choix${p.retire ? ' gris' : ''}" data-inv="oui" data-id="${esc(p.id)}">${nomListe(p)}${f ? `<small class="ph-ok">${ligneDuJour(p.id) ? 'déjà compté' : 'compté le ' + jourFr(isoJour(new Date(f.quand))).slice(0, 5)}</small>` : ''}</button>`; }).join('') || '<div class="mut">Aucun médicament de la liste ne porte ce nom.</div>';
  }
  function listeInv(en) {
    return `<div class="card ph-tenir">${vignette(en)}<div><h3>C'est lequel ?</h3></div></div>
      <label class="ph-champ">Chercher<input class="champ" type="search" data-ph="cherche" value="${esc(en.cherche || '')}" autocomplete="off" placeholder="début du nom"></label>
      <div class="ph-deux">${en.photoId ? '<button type="button" class="btn ph-gros" data-inv="sais-pas">Aucun de ceux-là</button>' : '<button type="button" class="btn ph-gros" data-inv="photo">Prendre une photo</button>'}<button type="button" class="btn ph-gros" data-inv="${en.photoId ? 'retour' : 'annuler'}">Retour</button></div>
      <div id="ph-liste">${choixListe(en)}</div>`;
  }
  function totalInv(en, p) {
    const q = quantiteItem(en, p), l = ligneDuJour(p.id);
    if (q === null) return '';
    const per = estPerime(en.perime);
    return (per ? 'Périmé : compté à part, pas dans le stock.' : '= ' + frP(q, 3) + ' ' + pluriel(p.unite, q)) + (l ? ' · déjà compté dans cet inventaire : ' + frP(l.total, 3) + ' ' + pluriel(p.unite, l.total) : '');
  }
  function boutonsInv(en, p) {
    const l = ligneDuJour(p.id), q = quantiteItem(en, p);
    if (!l) return '<button type="button" class="btn p ph-gros" data-inv="enregistrer">Enregistrer</button>';
    const t = q === null ? null : totalGroupes([...l.groupes, {quantite: q, perime: estPerime(en.perime)}]).total;
    return `<button type="button" class="btn p ph-gros" data-inv="enregistrer" data-mode="ajouter">Ajouter${t === null ? '' : ' (en tout : ' + esc(frP(t, 3)) + ')'}</button>
      <button type="button" class="btn ph-gros" data-inv="enregistrer" data-mode="remplacer">Remplacer</button>`;
  }
  function compteInv(en) {
    const p = produit(en.id), un = direct(p) ? p.unite : uniteNb(p), vieux = !ligneDuJour(p.id) && ligneDe(p.id), autre = !ligneDuJour(p.id) && p.inventaire && p.inventaire.date === isoJour() && p.inventaire.prenom && clePrenom(p.inventaire.prenom) !== clePrenom(u.prenom);
    return `<div class="card ph-tenir">${vignette(en)}<div class="ph-lui"><span class="mut">Tu comptes :</span>${nomListe(p)}</div></div>${photoPerdue(en)}
      ${autre ? `<div class="alert w">Déjà compté aujourd'hui par ${esc(p.inventaire.prenom)} : ${esc(frP(p.inventaire.quantite, 3))} ${esc(pluriel(p.unite, p.inventaire.quantite))}. Ton compte le remplacera : compte tout.</div>` : ''}
      ${vieux ? `<div class="alert w" role="status" id="ph-autre-jour"><b>${esc(texteAutreJour(vieux))}</b></div>` : ''}
      ${en.recompte ? '<div class="alert w" role="status"><b>Recompte.</b> C\'est loin du stock calculé. Regarde aussi dans les autres endroits, puis tape le nombre.</div>' : ''}
      <div class="card ph-champ"><label for="ph-nb">Combien de ${esc(direct(p) ? p.unite : pluriel(un))} ?${avecPct(p) ? ' <span class="mut">(avec celui qui est entamé)</span>' : ''}</label>
        <div class="ph-pm"><button type="button" class="btn" data-inv="pm" data-n="-1" aria-label="Un de moins">−</button><input class="champ" id="ph-nb" data-ph="nb" inputmode="decimal" autocomplete="off" value="${esc(en.nb)}"><button type="button" class="btn" data-inv="pm" data-n="1" aria-label="Un de plus">+</button></div></div>
      ${avecPct(p) ? `<div class="card ph-champ"><span>Un déjà entamé ? Il en reste :</span><div class="ph-pcts">${PCTS.map((x, n) => `<button type="button" class="ph-chip" data-inv="pct" data-n="${n}" aria-pressed="${en.pct === null || en.pct === undefined ? x.v === null : x.v !== null && Math.abs(x.v - en.pct) < 0.01}">${x.t}</button>`).join('')}</div>
        <label class="ph-champ" id="ph-ouvert"${en.pct === null || en.pct === undefined ? ' hidden' : ''}>Ouvert le <span class="mut">(si c'est écrit)</span><input class="champ" type="date" data-ph="ouvert" max="${isoJour()}" value="${esc(en.ouvert || '')}"></label></div>` : ''}
      <div class="card ph-champ"><label for="ph-per">Périme le</label><input class="champ" id="ph-per" type="date" data-ph="perime" value="${esc(en.perime || '')}">
        <span class="mut">Seulement le mois sur l'étiquette ? Mets le dernier jour du mois. Dates différentes ? Compte-les en deux fois, puis « Ajouter ».</span></div>
      <div class="ph-barre"><button type="button" class="btn petit" data-inv="pas-lui">Ce n'est pas lui</button><button type="button" class="btn petit" data-inv="annuler">Annuler ce médicament</button></div>
      <div class="ph-pied"><div id="ph-msg">${MSG_INV}</div><div class="ph-tot" id="ph-tot" role="status">${esc(totalInv(en, p))}</div><div id="ph-enr">${boutonsInv(en, p)}</div></div>`;
  }
  const nouveau = plus => {
    if (INV.fini) { const gardees = [...INV.lignes, ...(INV.avant || [])].filter(l => l.etat !== 'parti'); INV = Object.assign(invNeuf(u.prenom), {avant: gardees}); }
    INV.demandeFin = false;
    INV.en = Object.assign({k: uidP(), etape: 'choix', photoId: '', photo: null, mini: '', lecture: 'rien', texte: '', props: [], id: '', nb: '', pct: null, perime: '', ouvert: '', envoi: 'phi_' + uidP(), recompte: false}, plus);
    invSauver();
  };
  async function reprendrePhoto(en) {
    let p = null; try { p = await coffre().lire('photo_' + en.photoId); } catch (e) { p = null; }
    if (p && p.base64) en.photo = p; else if (en.mini) en.photo = {base64: en.mini.split(',')[1], type: 'image/jpeg', petite: true}; else en.photoPerdue = true;
    if (INV.en === en && (en.photoPerdue || !en.mini)) ecranInventaire();
  }
  async function ajouterPhoto(input) {
    let ph = null;
    try { ph = ctx.photo ? await ctx.photo(input, 1600) : null; } catch (e) { dire(esc(e.message || 'Photo illisible.') + ' Reprends la photo.'); return; }
    if (!ph) return;
    const avant = INV.en;
    if (avant && avant.photoId) { try { await envoyerPhoto(avant, 'inventaire_reprise', 'photo refaite', ''); } catch (e) { dire('L\'ancienne photo n\'a pas pu être gardée : ' + esc(e.message || e)); return; } }   // chaque photo prise est gardée
    const mini = await miniature(urlDe(ph)), en = {photoId: 'php_' + uidP(), photo: {base64: ph.base64, type: ph.type || 'image/jpeg', largeur: ph.largeur || 0, hauteur: ph.hauteur || 0}, mini, lecture: 'en cours'};
    try { await coffre().ecrire('photo_' + en.photoId, en.photo); } catch (e) { /* la petite photo reste dans le brouillon */ }
    nouveau(en);
    ONGLET = 'inventaire'; try { await ETAT_PRET; } catch (e) { /* liste vide */ }
    ecranInventaire(); lecture(INV.en);
  }
  /* lecture dans le téléphone : seulement des ressemblances à montrer ; 20 s au plus, une réponse en retard est ignorée */
  async function lecture(en) {
    let r = null;
    try { r = typeof ctx.lireTexte === 'function' ? await Promise.race([ctx.lireTexte(Object.assign({}, en.photo)), new Promise(f => setTimeout(() => f(null), 20000))]) : null; } catch (e) { r = null; }
    en.texte = String((r && r.texte) || '').slice(0, 600);
    en.props = devinerProduit(en.texte, tous().map(p => ({id: p.id, nom: p.nom, noms: [p.nom, ...String(p.alias || '').split(/\s*;\s*/)].filter(Boolean)}))).map(x => x.c.id);
    en.lecture = 'faite';
    if (!INV || INV.en !== en) return;
    invSauver();
    const z = en.etape === 'choix' && el.querySelector('#ph-props'); if (z) z.innerHTML = propositions(en);
  }
  /* la photo part à part (Drive et onglet « Photos ») : le comptage ne l'attend pas. Lève une erreur si le téléphone n'a pas pu la garder. */
  async function envoyerPhoto(en, cle, ref, retenu) {
    if (!en.photoId || en.photoEnvoyee) return;
    if (!en.photo) await reprendrePhoto(en);
    const ph = en.photo, lu = String(en.texte || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    await ctx.api('photos.enregistrer', {_ecriture: true, _file: true, _id: en.photoId, module: 'pharmacie', cle, ref: String(ref).slice(0, 60), photo: ph && ph.base64 ? {base64: ph.base64, type: ph.type || 'image/jpeg', largeur: ph.largeur || 0, hauteur: ph.hauteur || 0} : null,
      raison: ph && ph.base64 ? (ph.petite ? 'photo en petit (appli rechargée)' : '') : 'photo perdue par le téléphone', exemple: '', chiffreLu: lu ? 'lu : ' + lu : '', chiffreRetenu: retenu});
    en.photoEnvoyee = true; invSauver();
    Promise.resolve(coffre().effacer('photo_' + en.photoId)).catch(() => { /* rien */ });
  }
  const envoyerInv = d => api('inventaire', Object.assign({_ecriture: true, _file: true, format: 2, inventaire: INV.id, fini: false, raison: 'inventaire médicament par médicament'}, d));
  let occupe = false;
  async function enregistrer(mode, sansPhoto) {
    const en = INV.en, p = produit(en.id), err = p ? erreurItem(en, p) : 'Choisis d\'abord le médicament.';
    if (err) return dire(esc(err));
    const l = ligneDuJour(p.id), ancienne = ligneDe(p.id), q = quantiteItem(en, p), g = {nb: nbTape(en.nb), entame: entame(en, p), quantite: q, perime_le: en.perime || '', perime: estPerime(en.perime), ouvert_le: entame(en, p) !== null ? en.ouvert || '' : '',
      photo: sansPhoto || en.photoPerdue ? '' : en.photoId || '', source: en.photoId ? 'photo' : 'sans photo', texte: detailItem(en, p)};
    if (mode && !l) { ecranInventaire(); return dire(esc(ancienne ? texteAutreJour(ancienne) : 'Recompte tout ce produit.')); }   // minuit est passé pendant la saisie
    if (l && !mode) return;
    const groupes = mode === 'ajouter' ? [...l.groupes, g] : [g], t = totalGroupes(groupes);
    /* comparé au stock calculé AVANT cet inventaire ; un retiré n'est plus décompté : pas de comparaison ; jamais compté : pas de comparaison */
    const calcule = l ? l.calcule : p.inventorie && !p.sansCalcul && p.stock !== undefined ? p.stock : null, gros = grosEcart(t.total, calcule, p);
    if (gros && !en.recompte) { en.recompte = true; en.nb = ''; invSauver(); ecranInventaire(); const c = el.querySelector('#ph-nb'); if (c && c.focus) c.focus(); return; }
    const remarque = groupes.map(x => x.texte).join(' + ') + (groupes.some(x => x.source === 'photo') ? ' (photo)' : ' (sans photo)');
    if (!sansPhoto) {
      try { await envoyerPhoto(en, 'inventaire_medicament', p.nom + ' · ' + g.texte, q); }
      catch (e) { return dire(`La photo n'a pas pu être gardée : ${esc(e.message || e)} Rien n'est enregistré. <button type="button" class="btn petit" data-inv="enregistrer" data-mode="${esc(mode || '')}">Réessayer</button> <button type="button" class="btn petit" data-inv="enregistrer" data-mode="${esc(mode || '')}" data-sans="1">Enregistrer sans la photo</button>`); }
    }
    const r = await envoyerInv({_id: en.envoi, comptes: [{id: p.id, nom: p.nom, confirme: true, quantite: t.total, perimes: t.perimes, recompte: !!en.recompte, remarque: remarque.slice(0, 500), detail: groupes.map(x => { const o = Object.assign({}, x); delete o.texte; return o; }),
      ...(mode === 'ajouter' ? {ajoute: true, compte_envoi: l.envoi, compte_le: l.quand} : {})}]});
    const ligne = {id: p.id, nom: p.nom, unite: p.unite, total: t.total, perimes: t.perimes, groupes, calcule, gros, avertir: valideurs(ctx).filter(x => clePrenom(x) !== clePrenom(u.prenom)).join(', '), etat: 'attente', envoi: en.envoi, quand: Date.now()};
    if (!r || !r.enAttente || RECUS.has(ligne.envoi)) marquerParti(ligne, RECUS.get(ligne.envoi) || r);
    INV.lignes = INV.lignes.filter(x => x !== ancienne).concat(ligne); INV.en = null;
    if (!invSauver()) MSG_INV = '<div class="alert w">La mémoire du téléphone est pleine : ne ferme pas l\'appli avant « Parti ».</div>';
    ecranInventaire(); scrollHaut();
  }
  const scrollHaut = () => { if (typeof scrollTo === 'function') scrollTo(0, 0); };
  async function saisPas() {
    const en = INV.en; let r = null;
    try { await envoyerPhoto(en, 'a_ranger', 'médicament pas reconnu', ''); } catch (e) { return dire('La photo n\'a pas pu être gardée : ' + esc(e.message || e) + ' Réessaie.'); }
    /* trace pour Xavier, seulement si le serveur sait la ranger (un vieux serveur la refuserait) ; la photo, elle, est déjà gardée */
    const ligne = {id: '', nom: '', total: 0, perimes: 0, groupes: [], etat: 'attente', envoi: ETAT.inventaire_format >= 2 ? en.envoi : en.photoId, quand: Date.now()};
    if (ETAT.inventaire_format >= 2) r = await envoyerInv({_id: en.envoi, comptes: [{id: '', nom: '', confirme: false, remarque: en.texte ? 'lu sur l\'étiquette : ' + en.texte.replace(/\s+/g, ' ').slice(0, 100) : '', detail: [{photo: en.photoId, source: 'photo'}]}]});
    if ((r && !r.enAttente) || RECUS.has(ligne.envoi)) marquerParti(ligne, r);
    INV.lignes.push(ligne); INV.en = null; invSauver(); ecranInventaire(); scrollHaut();
  }
  async function finir() {
    const envoi = 'phf_' + INV.id;
    if (ETAT.horsReseau && !ETAT.inventaire_format) return dire('Tes comptages sont gardés. Touche « J\'ai fini » quand il y aura du réseau.', 'w');
    if (ETAT.inventaire_format >= 2) await envoyerInv({_id: envoi, fini: true, comptes: []});   // un vieux serveur clôt déjà à chaque envoi
    INV.fini = Date.now(); INV.finiEnvoi = envoi; INV.demandeFin = false; invSauver(); ecranInventaire(); scrollHaut();
  }
  const change = en => { en.envoi = 'phi_' + uidP(); };   // un compte modifié est un autre envoi (sinon le serveur le prendrait pour un doublon)
  function majCompte(en) {
    const p = produit(en.id), t = el.querySelector('#ph-tot'), b = el.querySelector('#ph-enr'), z = el.querySelector('#ph-msg'); if (!p) return;
    if (z) z.innerHTML = '';
    if (t) t.textContent = totalInv(en, p); if (b) b.innerHTML = boutonsInv(en, p);
  }
  function gesteInventaire(cible) {
    const b = cible.closest('[data-inv]'); if (!b) return false;
    const a = b.dataset.inv, en = INV.en, dessiner = () => { invSauver(); ecranInventaire(); scrollHaut(); };
    if (a === 'photo') { fichierPhoto().click(); return true; }
    if (a === 'pm') { en.nb = String(Math.max(0, Math.floor(nbTape(en.nb) || 0) + Number(b.dataset.n))); change(en); invSauver(); el.querySelector('#ph-nb').value = en.nb; majCompte(en); return true; }
    if (a === 'pct') { en.pct = PCTS[+b.dataset.n].v; if (en.pct === null) en.ouvert = ''; change(en); invSauver(); el.querySelectorAll('[data-inv="pct"]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); const o = el.querySelector('#ph-ouvert'); if (o) { o.hidden = en.pct === null; if (o.hidden) o.querySelector('input').value = ''; } majCompte(en); return true; }
    if (a === 'sans-photo') { nouveau({etape: 'liste'}); dessiner(); return true; }
    if (a === 'recompter') { nouveau({etape: 'compte', id: b.dataset.id}); dessiner(); return true; }
    if (a === 'liste') { en.etape = 'liste'; en.cherche = ''; dessiner(); return true; }
    if (a === 'retour') { en.etape = 'choix'; dessiner(); return true; }
    if (a === 'oui') { Object.assign(en, {id: b.dataset.id, etape: 'compte', nb: '', pct: null, perime: '', ouvert: '', recompte: false}); change(en); dessiner(); return true; }
    if (a === 'pas-lui') { Object.assign(en, {id: '', etape: en.photoId ? 'choix' : 'liste', nb: '', pct: null, perime: '', ouvert: '', recompte: false}); dessiner(); return true; }
    if (a === 'fini' || a === 'fini-non') { const reste = tous().some(p => !p.retire && !ligneDe(p.id)); if (a === 'fini' && !reste) { seul(finir); return true; } INV.demandeFin = a === 'fini'; invSauver(); ecranInventaire(); return true; }
    if (a === 'fini-oui') { seul(finir); return true; }
    if (a === 'enregistrer') { seul(() => enregistrer(b.dataset.mode || '', b.dataset.sans === '1')); return true; }
    if (a === 'sais-pas') { seul(saisPas); return true; }
    if (a === 'annuler') { seul(async () => { await envoyerPhoto(en, 'inventaire_reprise', 'médicament annulé', ''); INV.en = null; dessiner(); }); return true; }
    return false;
  }
  /* un seul envoi à la fois (double toucher) ; une erreur laisse le compte à l'écran, rien n'est effacé */
  function seul(f) { if (occupe) return; occupe = true; Promise.resolve().then(f).catch(e => dire(esc(e.message || e) + ' Rien n\'est perdu : ton compte est encore là, réessaie.')).finally(() => { occupe = false; }); }
  function saisieInventaire(cible) {
    const f = cible.closest('[data-ph]'), en = INV.en; if (!f || !en) return;
    const c = f.dataset.ph; en[c] = f.value;
    if (c === 'cherche') { invSauver(); el.querySelector('#ph-liste').innerHTML = choixListe(en); return; }
    change(en); invSauver(); majCompte(en);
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
        ${ETAT.retires.map(r => `<div class="ph-rl ph-remp-l"><span><b>${esc(r.nom)}</b><small>${r.statut === 'remplace' ? 'À la place : ' + esc(r.par.map(x => x.nom).join(' ou ')) : r.statut === 'a_confirmer' ? '<span class="ph-attn">Remplaçant à confirmer par Kevin</span>' : 'Pas de remplaçant écrit'}${r.stock > 0 ? ' · il en reste ' + esc(frP(r.stock)) + ' ' + esc(r.unite) + (r.inventaire ? ' (compté le ' + esc(jourFr(r.inventaire.date)) + ')' : '') : ''}</small>
          ${r.stock_restant && r.stock_restant !== '—' ? `<small class="mut">Écrit dans l'encyclopédie : ${esc(r.stock_restant)} (règle pour finir les stocks : en attente de Kevin)</small>` : ''}</span></div>`).join('')}</details>` : ''}
      <form class="card ph-form" id="ph-form"><h3 id="ph-form-t">Ajouter un produit</h3><input type="hidden" name="id">
        <label>Produit<input class="champ" name="nom" required></label>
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
      if (INV && ONGLET === 'inventaire' && gesteInventaire(e.target)) return;
      const rec = e.target.closest('[data-recu]');
      if (rec) { try { await api('recu', {_ecriture: true, commande: rec.dataset.recu}); bandeau('Reçu : stock mis à jour.', 'o'); afficher(); } catch (x) { bandeau(x.message); } return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const msg = el.querySelector('#ph-msg'), a = b.dataset.act;
      if (a === 'decompter') { b.disabled = true; try { const r = await api('decompter', {}); bandeau(r.decompte && r.decompte.attente ? r.decompte.attente : 'Décompte fait : ' + ((r.decompte || {}).sorties || 0) + ' sortie(s).', 'o'); afficher(); } catch (x) { bandeau(x.message); b.disabled = false; } return; }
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
    el.oninput = e => { if (INV && ONGLET === 'inventaire') saisieInventaire(e.target); };
    el.onchange = null;
  }
  return {afficher};
}
})();
