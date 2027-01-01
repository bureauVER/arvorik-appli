/* L'ÉCRAN « PRÉPARER » (refonte rations, vague 2) – Ferme d'Arvorik. Kevin et responsables.
   Un seul écran : effectifs, mode, reste à l'auge, plafond, part du box 3, puis le résultat.
   - AUCUN calcul de ration ici : tout vient du moteur (calculs/moteur.js). Ici : des saisies, des conversions heures ↔ kg et de l'affichage.
   - Sans réseau : le calcul se fait sur la dernière lecture de preparer.etat ; la commande est gardée et part une seule fois (même _id).
   - Rien ne part sans un toucher sur « Envoyer au chauffeur » (Kevin seul).
   - L'état affiché est l'état vrai : en route, partie, gardée, refusée (comme commande.js).
   - Aussi : A.preparer.entree (carte de l'accueil) et A.preparer.effectifs (lignes des lots, reprises par « Je charge »). */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
const CLE = 'arvorik_preparer_v1', CLE_ETAT = 'arvorik_preparer_etat_v1', CLE_EFF = 'arvorik_effectifs_v1';
const M = () => window.ARV_MOTEUR || {};
const ROLE_KEVIN = /^(kevin|admin)$/;
const ROUTE = /^(envoi|parti|garde|vieux)$/;
const LOTS_TABS = [['VL', 'Vaches'], ['PREMIX', 'Prémix'], ['GEN_PLEMY', 'Plémy']];
const LOTS = {VL_BREHAND: ['Vaches laitières', 'vaches'], BOX2: ['Box 2', 'vaches'], BOX3: ['Box 3', 'vaches'], BOX_VELAGE: ['Box vêlage', 'vaches'],
  TAR_MAGUELO: ['Maguelo', 'taries'], GEN_HANGAR: ['Génisses du hangar', 'génisses'], GEN_PLEMY: ['Plémy', 'génisses'], PORCHERIE: ['Porcherie', 'porcs']};

let CTX = null, EL = null, S = null, ETAT = null, ETAT_ERR = '', PLAN = null, MEM = null, T_OUVERT = null, occupe = false;

/* ---------- petits outils ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const nombre = s => { if (typeof s === 'number') return isFinite(s) && s >= 0 ? s : null; const t = String(s ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const kg = n => (Math.abs(Number(n)) >= 100 ? Math.round(Number(n)) : Math.round(Number(n) * 10) / 10).toLocaleString('fr-FR');
const jourIso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const auj = () => jourIso(new Date());
const plusJours = n => { const d = new Date(); d.setDate(d.getDate() + n); return jourIso(d); };
const hNow = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const isoNow = () => auj() + 'T' + hNow();
const hFr = s => { const m = /(\d{1,2}):(\d\d)\s*$/.exec(String(s || '')); return m ? Number(m[1]) + ' h ' + m[2] : '—'; };
const jjmm = d => String(d).slice(8, 10) + '/' + String(d).slice(5, 7);
const quand = iso => { if (!iso) return ''; const d = String(iso).slice(0, 10); return (d === auj() ? "aujourd'hui" : d === plusJours(1) ? 'demain' : 'le ' + jjmm(d)) + ' à ' + hFr(iso); };
const jusqua = iso => quand(iso).startsWith('le ') ? 'au ' + quand(iso).slice(3) : 'à ' + quand(iso);
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
/* « 10:00 » ou « 2027-03-10T10:00 » → date et heure complètes d'aujourd'hui ; autre jour ou illisible : '' */
const isoDuJour = t => { const s = String(t || '').trim(); let m = /^(\d{1,2}):(\d\d)/.exec(s); if (m) return auj() + 'T' + pad(m[1]) + ':' + m[2]; m = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d)/.exec(s); return m && m[1] === auj() ? m[1] + 'T' + m[2] : ''; };
const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle) || 'null') || defaut; } catch (e) { return defaut; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) {} };
const role = c => ((c && c.utilisateur) || {}).role || '';
const estKevin = c => ROLE_KEVIN.test(role(c));
const qui = c => ((c && c.utilisateur) || {}).prenom || '';
const enLigne = c => !c || !c.enLigne || c.enLigne();
const note = (n, t, attr) => `<p class="pp-n ${n}" role="status"${attr || ''}>${esc(t)}</p>`;
const b = (f, t, o = {}) => `<button type="button" class="pp-b${o.p ? ' p' : ''}${o.c ? ' ' + o.c : ''}" data-f="${f}"${o.v !== undefined ? ` data-v="${esc(o.v)}"` : ''}${o.on !== undefined ? ` aria-pressed="${!!o.on}"` : ''}${o.off ? ' disabled' : ''}>${t}</button>`;

/* ---------- envoyer : tout de suite, sinon gardé sur le téléphone (même _id : jamais compté deux fois) ---------- */
const ENCOURS = new Set();
async function envoyer(ctx, action, d, x, retenir) {
  const corps = Object.assign({}, d, {_ecriture: true, _id: x._id});
  let rep = null;
  x.etat = 'envoi'; x.repart = {action, d}; ENCOURS.add(x._id); retenir();
  try {
    const r = await ctx.api(action, corps);
    x.etat = r && r.enAttente ? 'garde' : 'parti';
    if (x.etat === 'parti') rep = r;
  } catch (e) {
    x.etat = 'echec'; x.erreur = e.message || String(e);
    if (ctx.actionAbsente && ctx.actionAbsente(e)) {
      try { await ctx.api(action, Object.assign({}, corps, {_file: true})); x.etat = 'vieux'; x.erreur = ''; } catch (y) { x.erreur = y.message || String(y); }
    }
  }
  ENCOURS.delete(x._id); delete x.repart; x.heure = hNow(); retenir();
  return rep;
}

/* =====================================================================
   EFFECTIFS DES LOTS
   ===================================================================== */
/* ce que ce téléphone a changé et que le serveur n'a pas encore rendu */
function effMem() { const m = lire(CLE_EFF, null); return m && m.date === auj() ? m : {date: auj(), v: {}}; }
function effMaj(id, etat, erreur) {
  const m = effMem(); let touche = false;
  Object.keys(m.v).forEach(c => { if (m.v[c]._id !== id) return; touche = true; if (etat === 'parti' || etat === 'laisse') delete m.v[c]; else Object.assign(m.v[c], {etat, erreur: erreur || ''}); });
  if (touche) ecrire(CLE_EFF, m);
  return touche;
}
/* la réponse de preparer.etat ou effectifs.jour, quelle que soit sa forme → [{code, nom, effectif, source, le, par, ancien}] */
function lotsDe(x) {
  if (!x) return [];
  const l = Array.isArray(x) ? x : Array.isArray(x.lots) ? x.lots : Object.keys(x).filter(k => x[k] && typeof x[k] === 'object').map(k => Object.assign({code: k}, x[k]));
  return l.filter(y => y && y.code);
}
function lotsAvecSaisies(donnees, codes) {
  const lus = lotsDe(donnees), m = effMem().v;
  const liste = codes && codes.length ? codes.map(c => lus.find(x => x.code === c) || {code: c, effectif: null}) : lus;
  return liste.map(x => {
    const s = m[x.code], n = x.effectif === null || x.effectif === undefined || x.effectif === '' ? null : Number(x.effectif);
    return s && s.etat !== 'refus' ? Object.assign({}, x, {effectif: s.n, source: 'main', ancien: false, attend: s.etat}) : Object.assign({}, x, {effectif: n, refus: s ? s.erreur : ''});
  });
}
const effectifDe = (donnees, code) => (lotsAvecSaisies(donnees, [code])[0] || {}).effectif ?? null;
function origine(x) {
  if (x.refus) return ['rouge', 'refusé : ' + x.refus];
  if (x.attend) return ['orange', x.attend === 'envoi' ? "j'envoie…" : 'à la main, pas encore parti'];
  if (x.effectif === null) return ['orange', 'nombre pas connu : à remplir'];
  if (x.ancien && x.le) return ['orange', 'ancien, du ' + jjmm(x.le)];
  if (x.source === 'horizon') return ['', 'Horizon ce matin'];
  if (x.source === 'main') return ['', 'à la main' + (x.par ? ' (' + x.par + ')' : '')];
  return ['orange', x.source ? 'source : ' + x.source : 'source inconnue'];
}
/* A.preparer.effectifs(el, ctx, codes, {donnees, change}) : lignes « 150 vaches · Horizon ce matin · Modifier » */
async function effectifs(el, ctx, codes, o = {}) {
  let donnees = o.donnees, ouvert = '', msg = '';
  const zone = document.createElement('div'); zone.className = 'pp-eff'; el.replaceChildren(zone);
  const dessiner = () => {
    const l = lotsAvecSaisies(donnees, codes);
    zone.innerHTML = l.map(x => {
      const nom = x.nom || (LOTS[x.code] || [x.code])[0], unite = (LOTS[x.code] || ['', 'animaux'])[1], [n, t] = origine(x);
      return `<div class="pp-lot" data-lot="${esc(x.code)}"><div><b>${x.effectif === null ? '— ' : esc(x.effectif) + ' '}${esc(unite)}</b> <span>${esc(nom)}</span><small class="${n}">${esc(t)}</small></div>`
        + (ouvert === x.code ? `<div class="pp-lot-saisie"><input type="text" inputmode="numeric" autocomplete="off" aria-label="Nombre : ${esc(nom)}" value="${x.effectif === null ? '' : esc(x.effectif)}">${b('effok', 'OK', {p: true, v: x.code})}</div>` : b('effmod', 'Modifier', {v: x.code})) + '</div>';
    }).join('') + (msg ? note('orange', msg) : '') + (l.length ? '' : note('orange', 'Effectifs pas encore lus : ouvre avec du réseau.'));
    zone.dataset.pret = '1';
  };
  const valider = async code => {
    const i = zone.querySelector(`[data-lot="${code}"] input`), v = nombre(i && i.value);
    if (v === null || !Number.isInteger(v) || v > 1000) { msg = 'Écris un nombre entier, de 0 à 1 000.'; dessiner(); return; }
    msg = ''; ouvert = '';
    if (v === effectifDe(donnees, code)) { dessiner(); return; }
    const x = {_id: 'E' + nid()}, m = effMem();
    m.v[code] = {n: v, _id: x._id, etat: 'envoi'}; ecrire(CLE_EFF, m); dessiner(); if (o.change) o.change(code, v);
    const r = await envoyer(ctx, 'effectifs.ecrire', {id: x._id, date: auj(), lots: [{code, effectif: v}]}, x, () => {});
    if (x.etat === 'echec') { const n = effMem(); delete n.v[code]; ecrire(CLE_EFF, n); msg = 'Pas changé : ' + x.erreur; }
    else if (r) { effMaj(x._id, 'parti'); if (lotsDe(r).length) donnees = r; }
    else effMaj(x._id, x.etat);
    dessiner(); if (o.change) o.change(code, effectifDe(donnees, code), !!r);
  };
  zone.addEventListener('click', e => {
    const x = e.target.closest('[data-f]'); if (!x) return; e.stopPropagation();
    if (x.dataset.f === 'effmod') { ouvert = x.dataset.v; msg = ''; dessiner(); const i = zone.querySelector('.pp-lot-saisie input'); if (i) { i.focus(); i.select(); } }
    else valider(x.dataset.v);
  });
  zone.addEventListener('keydown', e => { if (e.key === 'Enter' && ouvert) valider(ouvert); });
  if (o.donnees) dessiner();
  if (!o.donnees) { zone.innerHTML = '<p>Je cherche les effectifs…</p>'; try { donnees = await ctx.api('effectifs.jour', {}); } catch (e) { msg = 'Effectifs pas lus : ' + (e.message || e); } }
  await verifierEff(ctx);
  dessiner();
}
/* un nombre tapé dans une ligne « Modifier » mais pas validé par OK, ou changé dans « Prépa box 3 » et pas enregistré : rien ne part avec l'ancien */
function aEnregistrer() {
  const i = [...document.querySelectorAll('.pp-lot-saisie input')].find(x => x.value.trim() !== x.defaultValue.trim());
  if (i) return `${i.getAttribute('aria-label')} : touche d'abord OK (ou remets ${i.defaultValue || 'la case vide'}).`;
  return A.prepaBox && A.prepaBox.aEnregistrer ? A.prepaBox.aEnregistrer() : '';
}
async function verifierEff(ctx) {
  if (!ctx.saisiesGardees) return;
  try {
    const g = new Map((await ctx.saisiesGardees()).map(x => [x._id, x])), m = effMem();
    for (const [code, s] of Object.entries(m.v)) {
      const y = g.get(s._id);
      if (y) effMaj(s._id, y.refus ? 'refus' : 'garde', y.refus);
      else if (s.etat === 'garde' || s.etat === 'vieux') effMaj(s._id, 'parti');
      else if (s.etat === 'envoi' && !ENCOURS.has(s._id)) {   // appli fermée pendant l'envoi : le même _id repart
        const x = {_id: s._id};
        await envoyer(ctx, 'effectifs.ecrire', {id: s._id, date: m.date, lots: [{code, effectif: s.n}]}, x, () => {});
        effMaj(s._id, x.etat === 'echec' ? 'refus' : x.etat, x.erreur);
      }
    }
  } catch (e) {}
}

/* =====================================================================
   COMPRENDRE LA DEMANDE
   ===================================================================== */
const alimentsDe = e => rationBrute(e).map(l => ({code: l.code, nom: l.nom || l.aliment, alias: Array.isArray(l.alias) ? l.alias : String(l.alias || '').split(';').map(x => x.trim()).filter(Boolean)}));
const sur = r => !!r && r.ok !== false && r.type && r.type !== 'inconnu' && !(r.incertains || []).length;
/* sur le téléphone d'abord ; pas sûr : le serveur (preparer.comprendre). Un poids chargé dicté ne part jamais plus loin. */
async function comprendre(ctx, texte) {
  let local = null;
  if (typeof M().comprendre === 'function') {
    try { local = M().comprendre(texte, {maintenant: isoNow(), aliments: alimentsDe(etatGarde(ctx))}); } catch (e) { console.warn(e); }
  }
  if (local && local.ok !== false && local.type === 'poids_refuse') return local;
  if (sur(local)) return local;
  try { const r = await ctx.api('preparer.comprendre', {texte}); if (r && r.type) return r; } catch (e) {}
  return local && local.ok !== false && local.type ? local : {type: 'inconnu'};
}

/* =====================================================================
   CARTE DE L'ACCUEIL
   ===================================================================== */
function entree(el, ctx) {
  if (!el || !(estKevin(ctx) || ((ctx.utilisateur || {}).responsable))) { if (el) el.replaceChildren(); return; }
  if (el.querySelector('.pp-entree')) { CARTE.set(el, ctx); return; }          // déjà là : ce qu'on est en train d'écrire reste
  CARTE.set(el, ctx);
  const c = document.createElement('div'); c.className = 'pp pp-entree card';
  c.innerHTML = `<h3>Préparer une mélangeuse</h3>
    <label class="pp-champ">Dis ou écris<input type="text" class="pp-dire" autocomplete="off" enterkeyhint="go" placeholder="une mélangeuse de 9 tonnes"></label>
    ${b('calculer', 'Calculer', {p: true})}
    <div class="pp-3">${b('court', '9 000', {v: '9000'})}${b('court', '10 000', {v: '10000'})}${b('court', 'Jusqu\'à demain 8 h', {v: 'demain'})}</div>
    <div class="pp-dit" aria-live="polite"></div>`;
  el.replaceChildren(c);
  const champ = c.querySelector('.pp-dire'), dit = c.querySelector('.pp-dit');
  let lit = false;
  const ouvrir = (demande, texte) => { const x = CARTE.get(el); champ.value = ''; dit.innerHTML = ''; x.aller('preparer', {demande, texte, t: Date.now()}); };
  const calculer = async () => {
    const texte = champ.value.trim(), x = CARTE.get(el);
    if (lit) return;
    if (!texte) { ouvrir(null); return; }
    lit = true; dit.innerHTML = note('bleu', 'Je lis…');
    let r; try { r = await comprendre(x, texte); } finally { lit = false; }
    if (r.type === 'poids_refuse') dit.innerHTML = note('orange', 'Un poids de la mélangeuse se prend en photo.') + b('jecharge', 'Je charge', {c: 'lien'});
    else if (r.type === 'historique') {
      if (x.voit && x.voit('historique')) { dit.innerHTML = ''; champ.value = ''; x.aller('historique', {lot: r.lot, du: r.du, au: r.au, t: Date.now()}); }
      else dit.innerHTML = note('orange', 'L\'historique n\'est pas encore dans l\'appli.');
    } else ouvrir(r, texte);
  };
  c.addEventListener('click', e => {
    const x = e.target.closest('[data-f]'); if (!x) return;
    if (x.dataset.f === 'calculer') calculer();
    else if (x.dataset.f === 'jecharge') CARTE.get(el).aller('melangeuse', {page: 'charger', t: Date.now()});
    else ouvrir(x.dataset.v === 'demain' ? {type: 'preparer', mode: 'jusqua', cible: plusJours(1) + 'T08:00'} : {type: 'preparer', mode: 'taille', totalKg: Number(x.dataset.v)});
  });
  champ.addEventListener('keydown', e => { if (e.key === 'Enter') calculer(); });
}
const CARTE = new WeakMap();

/* =====================================================================
   L'ÉCRAN
   ===================================================================== */
const VIDE = () => ({date: auj(), onglet: 'VL', demande: null, texte: '', mode: 'taille', total: '', jour: '', heure: '', unite: 'h', nord: '', sud: '', resteSaisi: false, resteTouche: false, resteLe: '', juste: null, poids: '',
  plafond: '', prepa: null, stocks: [], stockOuvert: false, choix: '', nordFixe: null, sudFixe: null, pour: null, orange: new Set(), avis: '', montrer: false, msg: null});

function depuisDemande(r, texte) {
  const s = VIDE(); if (!r) return s;
  s.demande = r; s.texte = texte || '';
  const doute = new Set(r.incertains || []);
  if (r.lot === 'PREMIX' || r.lot === 'GEN_PLEMY') s.onglet = r.lot;
  if (r.type === 'inconnu') { s.orange.add('total'); s.avis = 'Je n\'ai pas compris « ' + (texte || '') + ' ». Remplis ce qui est en orange.'; return s; }
  s.mode = r.mode === 'jusqua' ? 'jusqua' : r.mode === 'inverse' ? 'inverse' : 'taille';
  if (r.totalKg !== null && r.totalKg !== undefined && !doute.has('totalKg')) s.total = String(r.totalKg);
  else if (s.mode !== 'jusqua') s.orange.add('total');
  if (r.cible && !doute.has('cible')) { s.jour = String(r.cible).slice(0, 10); s.heure = String(r.cible).slice(11, 16); }
  else if (s.mode === 'jusqua') { if (r.cible) s.jour = String(r.cible).slice(0, 10); s.orange.add('heure'); }
  const enKg = [r.resteNordKg, r.resteSudKg], enH = [r.nordH, r.sudH], donne = v => v !== null && v !== undefined;
  const reste = enKg.some(donne) ? ['kg', enKg, ['resteNordKg', 'resteSudKg']] : enH.some(donne) || doute.has('nordH') || doute.has('sudH') ? ['h', enH, ['nordH', 'sudH']] : null;
  if (reste) {
    s.unite = reste[0]; s.resteSaisi = s.resteTouche = true;
    ['nord', 'sud'].forEach((c, i) => { if (donne(reste[1][i]) && !doute.has(reste[2][i])) s[c] = String(reste[1][i]).replace('.', ','); else s.orange.add(c); });
  }
  (r.stocks || []).forEach(x => { s.stocks.push({code: x.code, kg: x.kg === null || x.kg === undefined ? '' : String(x.kg)}); s.stockOuvert = true; });
  if (doute.has('stocks')) { if (!s.stocks.length) s.stocks.push({code: '', kg: ''}); s.stockOuvert = true; s.orange.add('stocks'); }
  s.montrer = true;
  return s;
}

/* ---------- ce que le serveur a donné ---------- */
function etatGarde(ctx) { const x = lire(CLE_ETAT, null); return x && x.qui === qui(ctx) ? x.r : null; }
async function chargerEtat() {
  ETAT_ERR = '';
  try {
    const r = await CTX.api('preparer.etat', {});
    if (r && r.ration) { ETAT = r; if (!CTX.demo) ecrire(CLE_ETAT, {qui: qui(CTX), r}); return; }
    ETAT_ERR = 'Le serveur n\'a pas donné la ration.';
  } catch (e) { ETAT_ERR = CTX.actionAbsente && CTX.actionAbsente(e) ? 'Le serveur n\'est pas encore à jour : cet écran attend la mise à jour.' : 'Pas de lecture du serveur : ' + (e.message || e); }
  ETAT = etatGarde(CTX);
}
const rationBrute = e => { const r = e && e.ration; return Array.isArray(r) ? r : (r && Array.isArray(r.lignes) ? r.lignes : []); };
const perime = () => !!(ETAT && ETAT.date && String(ETAT.date).slice(0, 10) !== auj());
const vaches = () => { const n = effectifDe(ETAT && ETAT.effectifs, 'VL_BREHAND'); return n > 0 ? n : null; };
const plafonds = () => (ETAT && ETAT.plafonds) || {};
const plafondDefaut = () => nombre(plafonds().prevu) || 10000;
const partNord = () => nombre(ETAT && ETAT.partNordPct) ?? 35;
const distribution = () => { const d = isoDuJour(ETAT && ETAT.distribution), n = isoNow(); return d > n ? d : n; };
/* la part du box 3 : ce que dit le serveur, sauf si Kevin l'a écrite */
const prepaServeur = () => { const p = (ETAT && ETAT.prepa) || {}; return perime() ? 0 : nombre(p.kg) || 0; };
const prepaTexte = () => S.prepa === null ? String(prepaServeur()) : S.prepa;
/* le reste relevé ce jour, prérempli : ce n'est pas une nouvelle saisie */
function resteDuServeur() {
  const r = ETAT && ETAT.reste; if (!r || S.resteTouche || perime()) return;
  const le = isoDuJour(r.le); if (r.le && !le) return;
  const h = [nombre(r.nordH), nombre(r.sudH)]; if (h[0] === null || h[1] === null) return;
  S.unite = 'h'; S.nord = String(h[0]).replace('.', ','); S.sud = String(h[1]).replace('.', ','); S.resteLe = le;
  S.poids = nombre(r.kg) !== null && (h[0] || h[1]) ? String(Math.round(nombre(r.kg))) : '';
}

/* ---------- le reste à l'auge : chaque couloir = la moitié du troupeau ---------- */
function reste(R) {
  const n = nombre(S.nord), s = nombre(S.sud);
  if (S.nord.trim() === '' && S.sud.trim() === '') return {connu: false, vide: true};
  if (n === null || s === null) return {connu: false, message: 'Dis ce qui reste au nord ET au sud (0 s\'il ne reste rien).'};
  const v = vaches(), parHeure = R && v ? M().kgHeure(R, v) : null;
  if (!parHeure && (S.unite === 'h' ? n || s : false)) return {connu: false, message: 'Il faut le nombre de vaches pour changer les heures en kilos.'};
  const nordKg = S.unite === 'h' ? n * (parHeure || 0) / 2 : n, sudKg = S.unite === 'h' ? s * (parHeure || 0) / 2 : s, estime = nordKg + sudKg, affiche = M().arrondi(estime);
  const tape = nombre(S.poids), confirme = S.poids.trim() !== '' ? tape : estime === 0 ? 0 : S.juste === affiche ? affiche : null;
  return {connu: true, parHeure, nordKg, sudKg, estime, affiche, confirme, nordH: S.unite === 'h' ? n : parHeure ? n * 2 / parHeure : 0, sudH: S.unite === 'h' ? s : parHeure ? s * 2 / parHeure : 0};
}
/* ce qu'il en restera à l'heure de la distribution, par couloir */
function resteALaDistribution(r, dist) {
  if (!r.connu) return {total: 0, nord: 0, sud: 0};
  const releve = S.resteLe || isoNow(), poids = r.confirme ?? r.estime, passees = Math.max(0, M().minutes(dist) - M().minutes(releve)) / 60;
  const total = Math.max(0, poids - (r.parHeure || 0) * passees), part = r.estime > 0 ? r.nordKg / r.estime : 0.5;
  return {total, nord: total * part, sud: total * (1 - part), releve};
}

/* ---------- le plan : tout vient du moteur ---------- */
function calculer() {
  const m = M();
  if (typeof m.rationDuJour !== 'function' || typeof m.taille !== 'function') return {ok: false, message: 'Le calcul n\'est pas chargé : ferme l\'appli et rouvre-la.'};
  if (!ETAT) return {ok: false, message: 'La ration n\'est pas arrivée. Ouvre l\'écran avec du réseau une fois.'};
  const entrees = rationBrute(ETAT), R = m.rationDuJour(entrees);
  if (!R.ok) return {ok: false, message: R.message};
  const v = vaches(), dist = distribution(), r = reste(R), aDist = resteALaDistribution(r, dist), margePct = nombre(ETAT.margePct) ?? 3;
  const prevu = S.plafond.trim() === '' ? plafondDefaut() : nombre(S.plafond), max = Math.max(prevu || 0, nombre(plafonds().max) || 11000), pl = {prevu, max};
  const prepa = prepaTexte().trim() === '' ? 0 : nombre(prepaTexte());
  if (!(prevu > 0)) return {ok: false, message: 'Écris le maximum de la mélangeuse, en kg.', r, R};
  if (prepa === null) return {ok: false, message: 'Part du box 3 : écris des chiffres.', r, R};
  const conso = v ? {vaches: v, margePct, distribution: dist, resteKg: aDist.total} : null;
  let p, propositions = [], total = nombre(S.total);
  if (S.mode === 'jusqua') {
    if (!v) return {ok: false, message: 'Combien de vaches ? Écris-le en haut.', r, R};
    if (r.vide || !r.connu) return {ok: false, message: r.message || 'Dis ce qui reste au nord et au sud (0 s\'il ne reste rien).', r, R};
    if (!S.jour || !S.heure) return {ok: false, message: 'Jusqu\'à quelle heure ?', r, R};
    p = m.jusqua(R, {vaches: v, nordH: r.nordH, sudH: r.sudH, releve: aDist.releve, distribution: dist, cible: S.jour + 'T' + S.heure, resteConfirmeKg: r.confirme ?? undefined, prepaKg: prepa, margePct, plafonds: pl});
    if (p.ok) {
      propositions = p.propositions || [];
      const x = propositions.find(y => y.type === 'plusieurs');
      if (x && S.choix === 'plusieurs') { const q = m.taille(R, {totalKg: x.kgChacune, prepaKg: prepa, conso, plafonds: pl}); if (!q.ok) return {ok: false, message: q.message, r, R}; p = Object.assign(q, {nb: x.nb, alertes: (p.alertes || []).filter(a => a.code !== 'TROP_POUR_UNE').concat(q.alertes)}); }
    }
  } else {
    if (total === null) return {ok: false, message: S.total.trim() ? 'Écris seulement des chiffres.' : 'Combien de kilos ?', r, R};
    p = m.taille(R, {totalKg: total, prepaKg: prepa, conso, plafonds: pl});
    if (p.ok && S.mode === 'inverse' && v && typeof m.inverse === 'function') {
      const q = m.inverse(R, {kg: p.total, vaches: v, prepaKg: prepa, resteKg: aDist.total, distribution: dist, margePct});
      if (q.ok) { p.fin = q.fin; p.manqueMin = q.manqueMin; }
    }
  }
  if (!p.ok) return {ok: false, message: p.message, r, R};
  const ms = {}, cles = {};
  R.lignes.forEach(l => { ms[l.code] = l.ms; }); entrees.forEach(l => { cles[l.code] = l.cle || l.code; });
  const alertes = (p.alertes || []).filter(a => a.code !== 'RESTE_A_CONFIRMER');
  let lignes = p.lignes, tot = p.total;
  /* « minéral : pas plus de » : sur la cible du départ, avant tout recalcul */
  const cat = ETAT.categories || {}, cibleMin = p.lignes.filter(l => cat[l.code] === 'mineral').reduce((a, l) => a + l.kg, 0);
  /* même limite que dans l'écran de chargement (réglage de Kevin) ; moteur sans mineralPlus : ancien calcul */
  const minMax = !(cibleMin > 0) ? null
    : typeof m.mineralPlus === 'function' && typeof m.reglesChargement === 'function' ? m.mineralPlus(cibleMin, m.reglesChargement(CTX.reglage ? CTX.reglage('melangeuse.consignes_chargement', '') : ''))
    : typeof m.mineralMax === 'function' ? m.mineralMax(cibleMin, nombre(CTX.reglage ? CTX.reglage('melangeuse.mineral_alerte_pct', 5) : 5) ?? 5) : null;
  const stocks = {}; S.stocks.forEach(x => { const n = nombre(x.kg); if (x.code && n !== null) stocks[x.code] = n; });
  if (Object.keys(stocks).length) {
    if (typeof m.compromis !== 'function') return {ok: false, message: 'Le recalcul « il ne me reste que » n\'est pas encore dans l\'appli.', r, R};
    const cibles = {}; p.lignes.forEach(l => { cibles[l.code] = l.kg; });
    const absent = Object.keys(stocks).find(c => !(c in cibles));
    if (!absent) {
      const q = m.compromis(R, {cibles, pesees: [], stocks, categories: cat, plafondMax: Math.max(prevu, p.total)});
      if (!q.ok) return {ok: false, message: q.message, r, R};
      lignes = q.lignes.map(l => ({code: l.code, nom: l.nom, kg: l.aCharger, texte: l.texte, etat: l.etat}));
      tot = q.total; alertes.push(...(q.alertes || []));
    }
  }
  let cumul = 0;
  lignes = lignes.filter(l => l.kg > 0).map(l => ({cle: String(cles[l.code] || l.code), code: l.code, nom: l.nom, kg: l.kg, ms: ms[l.code], etat: l.etat, cumul: cumul += l.kg}));
  tot = Math.round((tot || cumul) * 10) / 10;
  const plan = {ok: true, R, r, total: tot, lignes, prepaKg: prepa, prepaMin: p.prepaMin, fin: p.fin, manqueMin: p.manqueMin, nb: p.nb, alertes, mineralMax: minMax,
    vaches24: v && typeof m.consoHeure === 'function' ? Math.max(0, tot - prepa) / (m.consoHeure(R, {vaches: 1, margePct}) * 24) : null,
    aChoisir: propositions.length && !S.choix ? propositions : null, propositions, plafondPrevu: prevu};
  /* nord et sud : la ration des vaches seulement (part du box 3 enlevée d'abord) */
  if (typeof m.nordSud === 'function') {
    const vl = Math.max(0, tot - prepa);
    if (S.pour !== vl) { S.pour = vl; S.nordFixe = S.sudFixe = null; }
    const q = m.nordSud({totalKg: vl, resteNordKg: aDist.nord, resteSudKg: aDist.sud, partNordPct: partNord(), pasKg: 50});
    if (q.ok) {
      let nord = q.nordKg, sud = q.sudKg;
      if (S.nordFixe !== null) { const n = nombre(S.nordFixe); nord = n === null || n > vl ? null : n; sud = nord === null ? null : Math.round((vl - nord) * 10) / 10; }
      else if (S.sudFixe !== null) { const n = nombre(S.sudFixe); sud = n === null || n > vl ? null : n; nord = sud === null ? null : Math.round((vl - sud) * 10) / 10; }
      plan.nord = nord; plan.sud = sud; plan.vl = vl; plan.alertesNS = q.alertes || [];
    }
  }
  return plan;
}
/* pourquoi « Envoyer » est bloqué ; '' = prêt */
function bloque(p) {
  if (!p || !p.ok) return 'rien';
  if (p.aChoisir) return 'Touche d\'abord une des 2 propositions.';
  if (!p.r.connu && !p.r.vide) return p.r.message;
  if (p.r.connu && p.r.confirme === null) return 'Confirme d\'abord le reste à l\'auge : « C\'est juste », ou écris le bon poids.';
  if (p.vl !== undefined && p.nord === null) return 'Nord et sud : écris un nombre pas plus grand que la ration des vaches.';
  if (!p.lignes.length) return 'Aucun aliment à charger.';
  return '';
}

/* ---------- ce que CE téléphone retient de sa commande, pour aujourd'hui ---------- */
function mem() {
  if (!MEM) MEM = lire(CLE, null);
  if (!MEM || MEM.date !== auj() || MEM.qui !== qui(CTX)) MEM = {date: auj(), qui: qui(CTX), cmd: null, auge: [], resteSig: ''};
  return MEM;
}
const retenir = () => ecrire(CLE, MEM);
const suivis = () => { const m = mem(); return [m.cmd].concat(m.auge).filter(Boolean); };
function suivre(d, etat) {
  if (!d || !d._id) return;
  if (effMaj(d._id, etat, d.erreur)) {
    if (CTX && EL && EL.isConnected) {
      if (etat === 'parti' && ETAT && lotsDe(d.reponse).length) ETAT.effectifs = d.reponse;
      if (etat === 'parti') chargerEtat().then(redessiner); else redessiner();   // parti : la part du box 3 a pu changer
    }
    return;
  }
  if (!CTX) return;
  const x = suivis().find(y => y._id === d._id); if (!x) return;
  x.etat = etat; x.erreur = etat === 'refus' ? String(d.erreur || '') : ''; x.heure = hNow(); retenir(); majResultat();
}
if (typeof document !== 'undefined' && document.addEventListener)
  [['envoye', 'parti'], ['refuse', 'refus'], ['reessai', 'garde'], ['abandon', 'laisse']].forEach(([ev, etat]) => document.addEventListener('arvorik:' + ev, e => suivre(e.detail, etat)));
async function verifier() {
  if (!CTX.saisiesGardees) return;
  try {
    const g = new Map((await CTX.saisiesGardees()).map(x => [x._id, x]));
    suivis().forEach(x => { if (!/^(garde|vieux|refus)$/.test(x.etat)) return; const y = g.get(x._id); if (!y) x.etat = x.etat === 'refus' ? 'laisse' : 'parti'; else { x.etat = y.refus ? 'refus' : x.etat === 'vieux' ? 'vieux' : 'garde'; x.erreur = y.refus || ''; } });
    /* appli fermée pendant l'envoi : le même _id repart, le serveur ne le compte qu'une fois */
    for (const x of suivis()) if (x.etat === 'envoi' && x.repart && !ENCOURS.has(x._id)) { if (g.has(x._id)) x.etat = 'garde'; else await envoyer(CTX, x.repart.action, x.repart.d, x, retenir); }
    retenir();
  } catch (e) {}
}
function etatTxt(x) {
  if (x.etat === 'envoi') return ['bleu', 'J\'envoie…'];
  if (x.etat === 'parti') return ['vert', 'Partie à ' + hFr(x.heure) + '. Le chauffeur la trouve dans l\'appli.'];
  if (x.etat === 'vieux') return ['orange', 'Pas encore partie : le serveur n\'est pas à jour. Rien n\'est perdu, elle attend sur ce téléphone.'];
  if (x.etat === 'garde') return ['orange', 'Gardée, pas encore partie. Elle attend sur ce téléphone' + (enLigne(CTX) ? ', envoi en cours.' : ' et partira au retour du réseau.')];
  if (x.etat === 'refus') return ['rouge', 'Le serveur l\'a refusée : « ' + x.erreur + ' »'];
  if (x.etat === 'laisse') return ['orange', 'Pas envoyée : tu l\'as laissée tomber.'];
  return ['rouge', 'Pas envoyée : ' + (x.erreur || 'erreur') + ' Les kilos restent à l\'écran, réessaie.'];
}
const signature = p => p.lignes.map(l => l.code + ':' + l.kg).join('|') + '/' + (p.nord ?? '') + '/' + (p.sud ?? '');

/* ---------- envoyer au chauffeur ---------- */
/* le reste saisi ou corrigé ici : une ligne par couloir */
async function noterReste(p) {
  const r = p.r; if (!r.connu || r.confirme === null || !(S.resteSaisi || S.resteTouche)) return;
  const sig = [S.unite, S.nord, S.sud, r.confirme].join('|'), m = mem(); if (m.resteSig === sig) return;
  m.resteSig = sig;
  const part = r.estime > 0 ? r.nordKg / r.estime : 0.5, nordKg = Math.round(r.confirme * part), base = 'R' + nid();
  for (const [couloir, texte, k, suf] of [['nord', S.nord, nordKg, '-n'], ['sud', S.sud, Math.round(r.confirme) - nordKg, '-s']]) {
    const x = {_id: base + suf, etat: 'envoi'}; m.auge.push(x);
    await envoyer(CTX, 'auge.evenement', {id: x._id, type: 'reste', couloir, valeur: nombre(texte), unite: S.unite === 'h' ? 'heure' : 'kg', kgConfirme: Math.max(0, k), vaches: vaches() || ''}, x, retenir);
    if (x.etat === 'echec') { m.resteSig = ''; }
  }
  retenir();
}
async function commander() {
  const p = PLAN; if (occupe || !estKevin(CTX) || bloque(p)) return;
  const reste = aEnregistrer(), ze = EL && EL.querySelector('#pp-envoi');
  if (ze) ze.querySelectorAll('[data-pasgarde]').forEach(x => x.remove());
  if (reste) { if (ze) ze.insertAdjacentHTML('afterbegin', note('orange', reste, ' data-pasgarde')); return; }
  const m = mem(), id = 'K' + nid(), sig = signature(p);
  const lignes = p.lignes.map(l => ({cle: l.cle, code: l.code, aliment: l.nom, kg: l.kg, ms: l.ms}));
  const d = {id, date: auj(), depart: {type: 'preparer', mode: S.mode}, lignes, total: Math.round(lignes.reduce((a, l) => a + l.kg, 0) * 10) / 10, prepaKg: p.prepaKg, equilibre: null, plafondMax: p.plafondPrevu,
    demande: {texte: S.texte.slice(0, 300), mode: S.mode, totalKg: nombre(S.total), cible: S.mode === 'jusqua' ? S.jour + 'T' + S.heure : null, unite: S.unite, nord: nombre(S.nord), sud: nombre(S.sud), resteKg: p.r.connu ? p.r.confirme : null, stocks: S.stocks.filter(x => x.code)}};
  if (p.nord !== undefined && p.nord !== null) { d.nordKg = p.nord; d.sudKg = p.sud; }
  const message = {titre: 'Mélangeuse des vaches', total: d.total, lignes: p.lignes.map(l => ({nom: l.nom, kg: l.kg})), lien: location.origin + location.pathname + '#m/melangeuse'};
  if (p.mineralMax !== null) message.mineral = {max: p.mineralMax};
  if (d.nordKg !== undefined) { message.nordKg = d.nordKg; message.sudKg = d.sudKg; }
  const x = m.cmd = {_id: id, etat: 'envoi', total: d.total, sig, message};
  occupe = true; retenir(); majResultat();
  try {
    const rep = await envoyer(CTX, 'melangeuse.commander', d, x, retenir);
    majResultat();
    await noterReste(p);
    if (rep && A.melPont && A.melPont.poserPlan) A.melPont.poserPlan(rep);
  } finally { occupe = false; }
  majResultat();
}
async function renvoyer() {
  const x = mem().cmd; if (!x || occupe) return;
  /* jamais arrivée, ou refusée : on repart de ce qui est à l'écran */
  mem().cmd = null; retenir(); await commander();
}

/* ---------- dessin ---------- */
const orange = k => S.orange.has(k) ? ' pp-doute' : '';
const champ = (k, titre, val, o = {}) => `<label class="pp-champ">${titre}<input type="${o.type || 'text'}"${o.type ? '' : ` inputmode="${o.mode || 'decimal'}"`} autocomplete="off" data-k="${k}" class="${orange(o.o || k)}" value="${esc(val)}"></label>`;
function htmlTete() {
  const out = [];
  if (S.texte) out.push(note('bleu', 'Tu as demandé : « ' + S.texte + ' »'));
  if (S.avis) out.push(note('orange', S.avis));
  if (ETAT_ERR) out.push(note('orange', ETAT_ERR + (ETAT ? ' Calcul sur la dernière lecture.' : '')));
  if (perime()) out.push(note('orange', 'Ration de la dernière lecture, du ' + jjmm(ETAT.date) + '.'));
  const dite = ((ETAT && ETAT.alertes) || []).some(a => a && a.code === 'SOURCE_FEUILLE');
  if (ETAT && ETAT.source === 'feuille' && !dite) out.push(note('orange', 'Ration de l\'ancienne feuille, pas celle de l\'appli.', ' data-source="feuille"'));
  ((ETAT && ETAT.alertes) || []).forEach(a => out.push(note('orange', typeof a === 'string' ? a : a.texte || a.message || '', a && a.code === 'SOURCE_FEUILLE' ? ' data-source="feuille"' : '')));
  const c = ETAT && ETAT.commande, x = mem().cmd;
  if (c && Number(c.total) > 0 && !(x && x._id === c.id) && !perime()) out.push(note('bleu', 'Déjà envoyée au chauffeur : ' + kg(c.total) + ' kg' + (c.heure ? ' à ' + hFr(c.heure) : '') + '. Envoyer à nouveau la remplace.'));
  return out.join('');
}
function htmlMode() {
  const jours = [[plusJours(0), 'Aujourd\'hui'], [plusJours(1), 'Demain'], [plusJours(2), 'Après-dem.']];
  return `<div class="pp-carte"><div class="pp-3">${[['taille', 'Taille'], ['jusqua', 'Tranquille jusqu\'à'], ['inverse', 'Avec ça, jusqu\'à quand']].map(x => b('mode', x[1], {v: x[0], on: S.mode === x[0]})).join('')}</div>`
    + (S.mode === 'jusqua' ? `<div class="pp-3">${jours.map(x => b('jour', x[1], {v: x[0], on: S.jour === x[0]})).join('')}</div>${S.jour && !jours.some(x => x[0] === S.jour) ? '<p>Le ' + jjmm(S.jour) + '</p>' : ''}${champ('heure', 'À quelle heure ?', S.heure, {type: 'time'})}`
      : champ('total', S.mode === 'inverse' ? 'J\'ai ces kilos (kg)' : 'Taille de la mélangeuse (kg)', S.total)) + '</div>';
}
function htmlReste() {
  return `<div class="pp-carte"><h3>Ce qui reste à l'auge</h3><div class="pp-2">${b('unite', 'En heures', {v: 'h', on: S.unite === 'h'})}${b('unite', 'En kg', {v: 'kg', on: S.unite === 'kg'})}</div>
    <div class="pp-2">${champ('nord', 'Nord (' + S.unite + ')', S.nord)}${champ('sud', 'Sud (' + S.unite + ')', S.sud)}</div><div id="pp-reste"></div></div>`;
}
/* poids total du reste : redessiné sans toucher aux champs nord et sud */
function majPoids(p) {
  const z = EL && EL.querySelector('#pp-reste'); if (!z) return;
  const r = (p && p.r) || {};
  if (!r.connu) { z.innerHTML = r.message ? note('orange', r.message) : S.mode === 'jusqua' ? '' : '<p class="pp-pt">Rien d\'écrit : le reste n\'est pas compté.</p>'; return; }
  if (!r.estime && S.poids === '') { z.innerHTML = '<p class="pp-pt">Auges vides.</p>'; return; }
  if (!z.querySelector('#pp-poids')) z.innerHTML = `<p class="pp-env"></p>${b('juste', 'C\'est juste')}<label class="pp-champ">Ou écris le bon poids (kg)<input type="text" inputmode="decimal" autocomplete="off" id="pp-poids" data-k="poids" value="${esc(S.poids)}"></label><p class="pp-ok"></p>`;
  z.querySelector('.pp-env').innerHTML = 'Il reste environ <b>' + kg(r.affiche) + ' kg</b> en tout';
  z.querySelector('[data-f="juste"]').setAttribute('aria-pressed', String(r.confirme !== null && S.poids === ''));
  const ok = z.querySelector('.pp-ok'); ok.textContent = r.confirme === null ? 'À confirmer.' : 'Poids noté : ' + kg(r.confirme) + ' kg.'; ok.classList.toggle('manque', r.confirme === null);
}
function htmlPlafond() {
  const p = (ETAT && ETAT.prepa) || {}, box = effectifDe(ETAT && ETAT.effectifs, 'BOX3'), change = S.prepa === null && prepaServeur() > 0 && p.vaches !== undefined && box !== null && Number(p.vaches) !== box;
  return `<div class="pp-carte"><div class="pp-2">${champ('plafond', 'La mélangeuse prend au plus (kg)', S.plafond === '' ? String(plafondDefaut()) : S.plafond)}${champ('prepa', 'Part du box 3 (kg)', prepaTexte())}</div>
    ${change ? note('orange', 'Part du box 3 calculée pour ' + p.vaches + ' vaches, pas ' + box + '. Vérifie-la.') : ''}</div>`;
}
function htmlResultat(p) {
  if (!p.ok) return note('orange', p.message);
  const tete = p.nb ? `1re mélangeuse sur ${p.nb}` : 'Mélangeuse';
  let h = '';
  if (p.propositions.length) {
    const x = p.propositions.find(y => y.type === 'plusieurs'), y = p.propositions.find(z => z.type === 'plafond');
    h += `<div class="pp-carte pp-trop"><b>Trop pour une seule mélangeuse. Tu choisis :</b>${x ? b('choix', x.nb + ' mélangeuses de ' + kg(x.kgChacune) + ' kg', {v: 'plusieurs', on: S.choix === 'plusieurs'}) : ''}${y ? b('choix', '1 seule de ' + kg(y.kg) + ' kg : jusqu\'' + esc(jusqua(y.fin)), {v: 'plafond', on: S.choix === 'plafond'}) : ''}</div>`;
  }
  if (p.aChoisir) return h;
  h += `<div class="pp-carte pp-res"><div class="pp-tot"><h3>${tete}</h3><b class="pp-gros" data-total="${p.total}">${kg(p.total)} kg</b></div>
    <table><thead><tr><th>Dans cet ordre</th><th>kg</th><th>Cumul</th></tr></thead><tbody>${p.lignes.map(l => `<tr data-cle="${esc(l.cle)}"${l.etat && l.etat !== 'a_charger' ? ' class="change"' : ''}><td>${esc(l.nom)}</td><td data-kg="${l.kg}">${kg(l.kg)}</td><td data-cumul="${l.cumul}">${kg(l.cumul)}</td></tr>`).join('')}</tbody></table>
    ${p.fin ? `<p class="pp-pt">Tient jusqu'<b>${esc(jusqua(p.fin))}</b>.</p>` : ''}
    ${p.vaches24 ? `<p class="pp-pt">Nourrit ${Math.round(p.vaches24)} vaches pendant 24 h.</p>` : ''}
    ${p.prepaKg ? `<p class="pp-pt">Dont ${kg(p.prepaKg)} kg pour le box 3${p.prepaMin > 0 ? ` : −${Math.round(p.prepaMin)} min pour les vaches` : ''}.</p>` : ''}
    ${p.manqueMin > 0 ? `<p class="pp-pt">Il manque environ ${Math.round(p.manqueMin / 60 * 10) / 10} h pour faire 24 h.</p>` : ''}</div>`;
  h += p.alertes.map(a => note(a.niveau === 'rouge' ? 'rouge' : 'orange', a.texte)).join('');
  if (p.mineralMax !== null) h += `<p class="pp-n rouge-bord">Minéral : pas plus de ${kg(p.mineralMax)} kg.</p>`;
  if (p.vl !== undefined) h += `<div class="pp-carte"><h3>Distribution</h3><div class="pp-2"><label class="pp-champ">Nord (kg)<input type="text" inputmode="decimal" autocomplete="off" data-k="nordKg" value="${p.nord ?? esc(S.nordFixe ?? '')}"></label><label class="pp-champ">Sud (kg)<input type="text" inputmode="decimal" autocomplete="off" data-k="sudKg" value="${p.sud ?? esc(S.sudFixe ?? '')}"></label></div>
    ${p.alertesNS.map(a => note('orange', a.texte || (a.code === 'NORD_ASSEZ' ? 'Il y a déjà assez au nord.' : a.code === 'SUD_ASSEZ' ? 'Il y a déjà assez au sud.' : a.code))).join('')}</div>`;
  return h;
}
function htmlStock(p) {
  if (typeof M().compromis !== 'function') return '';
  if (!S.stockOuvert) return b('stock', 'Il ne me reste que…', {c: 'lien'});
  const l = rationBrute(ETAT);
  return `<div class="pp-carte pp-stock"><h3>Il ne me reste que…</h3>${S.stocks.map((x, i) => `<div class="pp-2"><label class="pp-champ">Aliment<select data-stock="${i}" class="${orange('stocks')}"><option value="">Choisis</option>${l.map(a => `<option value="${esc(a.code)}"${a.code === x.code ? ' selected' : ''}>${esc(a.nom || a.aliment)}</option>`).join('')}</select></label><label class="pp-champ">Il reste (kg)<input type="text" inputmode="decimal" autocomplete="off" data-stockkg="${i}" class="${orange('stocks')}" value="${esc(x.kg)}"></label></div>`).join('')}
    <div class="pp-2">${b('stockplus', 'Un autre aliment')}${b('stocknon', 'Enlever')}</div></div>`;
}
function htmlEnvoi(p) {
  const x = mem().cmd, pourquoi = bloque(p), ch = lire('arvorik_mel_v03', null);
  let h = '';
  if (x) {
    const [n, t] = etatTxt(x);
    h += `<p class="pp-n ${n}" role="status" data-etat="${esc(x.etat)}"><b>${kg(x.total)} kg.</b> ${esc(t)}${ch && ch.date === auj() && !ch.fini ? ' Un chargement est en cours : elle vaut pour la suivante.' : ''}</p>`;
  }
  const perdu = mem().auge.filter(y => /^(refus|echec)$/.test(y.etat));
  if (perdu.length) h += note('rouge', 'Le reste à l\'auge n\'est pas enregistré : ' + (perdu[perdu.length - 1].erreur || 'erreur'));
  if (!estKevin(CTX)) return h + note('bleu', 'Seul Kevin envoie la mélangeuse au chauffeur.');
  if (!p.ok || p.aChoisir) return h;
  const rate = x && /^(echec|refus|laisse)$/.test(x.etat), meme = x && !rate && x.sig === signature(p);
  if (!meme) {
    h += (pourquoi ? note('orange', pourquoi, ' data-bloque="1"') : '')
      + (rate ? b('renvoyer', 'Réessayer', {p: true, off: !!pourquoi || occupe}) : b('envoyer', x ? 'Envoyer la nouvelle au chauffeur' : 'Envoyer au chauffeur', {p: true, off: !!pourquoi || occupe}));
  }
  return h;
}
/* « Partager » : le message de la commande envoyée (partie ou gardée) */
function poserPartage() {
  const z = EL && EL.querySelector('#pp-partage'); if (!z) return;
  const x = mem().cmd, ok = x && ROUTE.test(x.etat) && estKevin(CTX) && A.partager && typeof A.partager.bouton === 'function';
  const cle = ok ? x._id : '';
  if (z.dataset.pour === cle) return;
  z.dataset.pour = cle; z.replaceChildren();
  if (ok) A.partager.bouton(z, CTX, x.message);
}
function majResultat() {
  if (!EL || !EL.isConnected || !S || S.onglet !== 'VL') return;
  const zr = EL.querySelector('#pp-res'), ze = EL.querySelector('#pp-envoi'); if (!zr) return;
  const p = PLAN = calculer();
  majPoids(p);
  /* le champ nord ou sud en cours de frappe garde sa place */
  const f = document.activeElement, k = f && zr.contains(f) && f.dataset.k, pos = k ? f.selectionStart : null;
  zr.innerHTML = htmlResultat(p);
  if (k) { const n = zr.querySelector(`[data-k="${k}"]`); if (n) { n.value = k === 'nordKg' ? S.nordFixe ?? '' : S.sudFixe ?? ''; n.focus({preventScroll: true}); try { n.setSelectionRange(pos, pos); } catch (e) {} } }
  ze.innerHTML = htmlEnvoi(p);
  poserPartage();
}
function redessiner() {
  if (!EL || !EL.isConnected || !S) return;
  const lots = !!(A.preparerLots && typeof A.preparerLots.rendre === 'function');
  const onglets = lots ? `<div class="pp-3 pp-onglets" role="tablist">${LOTS_TABS.map(x => b('onglet', x[1], {v: x[0], on: S.onglet === x[0]})).join('')}</div>` : '';
  if (S.onglet !== 'VL') {
    if (lots) { EL.innerHTML = onglets + '<div id="pp-lots"></div>'; A.preparerLots.rendre(EL.querySelector('#pp-lots'), CTX, {lot: S.onglet, demande: S.demande}); return; }
    EL.innerHTML = note('orange', 'L\'écran du prémix et de Plémy n\'est pas encore dans l\'appli.') + b('onglet', 'Préparer pour les vaches', {v: 'VL'}); return;
  }
  EL.innerHTML = onglets + htmlTete() + `<div class="pp-carte"><h3>Effectifs</h3><div id="pp-eff"></div></div>` + htmlMode() + htmlReste() + htmlPlafond()
    + `<div id="pp-stockz">${htmlStock()}</div><div id="pp-res" aria-live="polite"></div><div id="pp-envoi"></div><div id="pp-partage" data-pour=""></div>`;
  effectifs(EL.querySelector('#pp-eff'), CTX, ['VL_BREHAND', 'BOX3'], {donnees: (ETAT && ETAT.effectifs) || [], change: effChange});
  majResultat();
}
/* un nombre changé : tout suit tout de suite ; le serveur a répondu : sa part du box 3 aussi */
async function effChange(code, n, parti) {
  if (parti) { const e = EL; await chargerEtat(); if (EL === e) redessiner(); return; }
  S.choix = ''; const z = EL.querySelector('#pp-stockz'); if (z) z.innerHTML = htmlStock();
  majResultat();
}

/* ---------- gestes ---------- */
const GESTES = {
  onglet: v => { S.onglet = v; redessiner(); },
  mode: v => { S.mode = v; S.choix = ''; redessiner(); },
  jour: v => { S.jour = v; S.choix = ''; redessiner(); },
  unite: v => { if (v === S.unite) return; S.unite = v; S.nord = S.sud = S.poids = ''; S.juste = null; S.resteTouche = true; S.resteSaisi = false; S.resteLe = ''; redessiner(); },
  juste: () => { const r = PLAN && PLAN.r; if (!r || !r.connu) return; S.juste = r.affiche; S.poids = ''; const i = EL.querySelector('#pp-poids'); if (i) i.value = ''; majResultat(); },
  choix: v => { S.choix = v; majResultat(); },
  stock: () => { S.stockOuvert = true; if (!S.stocks.length) S.stocks.push({code: '', kg: ''}); redessiner(); },
  stockplus: () => { S.stocks.push({code: '', kg: ''}); redessiner(); },
  stocknon: () => { S.stocks = []; S.stockOuvert = false; S.orange.delete('stocks'); redessiner(); },
  envoyer: () => commander(), renvoyer: () => renvoyer()
};
function saisie(e) {
  const x = e.target;
  if (x.dataset.stock !== undefined) { S.stocks[x.dataset.stock].code = x.value; S.orange.delete('stocks'); x.classList.remove('pp-doute'); }
  else if (x.dataset.stockkg !== undefined) { S.stocks[x.dataset.stockkg].kg = x.value; x.classList.remove('pp-doute'); }
  else if (x.dataset.k) {
    const k = x.dataset.k; S.orange.delete(k); x.classList.remove('pp-doute');
    if (k === 'nordKg') { S.nordFixe = x.value; S.sudFixe = null; majNordSud('sudKg'); return; }
    if (k === 'sudKg') { S.sudFixe = x.value; S.nordFixe = null; majNordSud('nordKg'); return; }
    S[k] = x.value;
    if (k === 'nord' || k === 'sud') { S.resteTouche = S.resteSaisi = true; S.resteLe = ''; S.poids = ''; const i = EL.querySelector('#pp-poids'); if (i) i.value = ''; }
    if (k === 'poids') S.resteSaisi = true;
    if (k !== 'poids') S.choix = '';
  } else return;
  majResultat();
}
/* un chiffre corrigé : l'autre suit, sans redessiner le champ qu'on tape */
function majNordSud(autre) {
  const p = PLAN = calculer(); if (!p.ok) return majResultat();
  const n = EL.querySelector(`[data-k="${autre}"]`); if (n) n.value = (autre === 'nordKg' ? p.nord : p.sud) ?? '';
  EL.querySelector('#pp-envoi').innerHTML = htmlEnvoi(p); poserPartage();
}
function brancher(el) {
  el.addEventListener('click', e => { const x = e.target.closest('[data-f]'); if (!x || x.disabled || !el.contains(x) || x.closest('#pp-lots') || x.closest('#pp-partage')) return; const f = GESTES[x.dataset.f]; if (f) Promise.resolve().then(() => f(x.dataset.v)).catch(panne); });
  const s = e => { if (e.target.closest('#pp-lots') || e.target.closest('.pp-eff') || e.target.closest('#pp-partage')) return; try { saisie(e); } catch (x) { panne(x); } };
  el.addEventListener('input', s); el.addEventListener('change', e => { if (e.target.tagName === 'SELECT' || e.target.type === 'time') s(e); });
}
function panne(e) { console.error('Écran Préparer :', e); if (EL && EL.isConnected) EL.innerHTML = note('rouge', 'Cet écran a un problème : ' + (e && e.message || e)); }

/* rendre(zone, ctx) : ctx.params = {demande, texte, t} quand on vient de la carte de l'accueil */
async function rendre(zone, ctx) {
  CTX = ctx;
  if (!(estKevin(ctx) || (ctx.utilisateur || {}).responsable)) { zone.innerHTML = '<div class="card">Cet écran est pour Kevin et les responsables.</div>'; return; }
  const q = ctx.params || {}, neuf = q.t !== undefined && q.t !== T_OUVERT;
  if (neuf) { T_OUVERT = q.t; S = depuisDemande(q.demande, q.texte); }
  else if (!S || S.date !== auj()) S = VIDE();
  const el = document.createElement('div'); el.className = 'pp'; zone.replaceChildren(el); EL = el;
  try {
    brancher(el);
    el.innerHTML = '<p>Je cherche la ration et les effectifs…</p>';
    ETAT = etatGarde(ctx);
    await chargerEtat(); if (EL !== el) return;
    await verifierEff(ctx);
    resteDuServeur();
    redessiner();
    /* venu d'une phrase ou d'un raccourci : les kilos sont sous les yeux */
    if (S.montrer) { S.montrer = false; const t = el.querySelector('.pp-res, .pp-trop'); if (t && !S.orange.size && t.scrollIntoView) t.scrollIntoView({block: 'start'}); }
    await verifier(); if (EL === el) majResultat();
  } catch (e) { panne(e); }
}

A.preparer = {titre: 'Préparer', groupe: 'alim', responsables: true, rendre, entree, effectifs, aEnregistrer, _test: {depuisDemande, lotsDe}};
(A.modules = A.modules || {}).preparer = A.preparer;
})();
