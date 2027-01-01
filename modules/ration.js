/* Module « Ration » (refonte, lot 1) – Ferme d'Arvorik. Une seule page, trois blocs : 1. la ration (Kevin), 2. ce qui a été distribué
   (modules/historique.js), 3. le bilan de la semaine (modules/bilan.js, Kevin et responsables). Un bloc interdit n'est pas dessiné.
   Bloc 1, pour Kevin : la ration des vaches en kg de matière sèche (MS) par vache,
   les kg bruts du jour, la MS retenue de chaque fourrage, la liste des aliments. Actions : rationref.* et aliments.* (contrat du lot 1).
   - Les kg bruts viennent du moteur commun (ARVORIK.calculs.moteur.rationDuJour) : aucun calcul de ration ici.
   - Rien n'est enregistré sans un écran « avant / après ». Hors réseau : la saisie est gardée sur le téléphone, et l'écran le dit.
   - L'ancien écran « Ration » (modules/melangeuse.js : ration du jour de la feuille mélangeuse, propositions des nutritionnistes) porte le
     même nom : ce fichier, chargé après, le garde et l'ouvre par un volet. Les nutritionnistes le voient comme avant.
   Aucune ration de la ferme ici : la démo est inventée. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const ANCIEN = A.modules.ration && A.modules.ration.rendre ? A.modules.ration : null;   // l'ancien écran, chargé avant ce fichier

const BRANCHEE = () => !!(E && E.ref && E.ref.mel_source === 'appli');   // le serveur dit que la mélangeuse lit la ration de l'appli
const LOT = 'VL_BREHAND', PAS = 0.5, CORR_MAX = 15;
const CATEGORIES = {fourrage: 'Fourrage', concentre: 'Concentré', mineral: 'Minéral', additif: 'Additif', eau: 'Eau'};
const MIENNES = /^(rationref\.enregistrer|aliments\.(ms|ecrire))$/;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const auj = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const dateFr = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || ''); };
const fr = n => (n === null || n === undefined || n === '' || isNaN(n)) ? '—' : Number(n).toLocaleString('fr-FR', {maximumFractionDigits: 2}).replace('-', '−');
const signe = n => (n > 0 ? '+' : '') + fr(n || 0);
/* « 0,5 » ou « 0.5 » ou « −2 » ; tout le reste : null (jamais un chiffre deviné) */
function nombre(s) {
  const t = String(s ?? '').replace(/\s/g, '').replace('−', '-').replace(',', '.');
  return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : null;
}
const prendre = (o, ...cles) => { for (const k of cles) if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; return ''; };
const nouvelId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

let CTX = null, EL = null, E = null;     // E = {qui, ref: rationref.etat, al: aliments.etat}
let VOLET = '';                           // le seul volet ouvert du bloc 1 : '', ms, aliments, versions ou ancien
let VIEUX = null;                         // l'ancien écran déjà dessiné (gardé : rien de tapé n'y est perdu)
let SANS_SERVEUR = false;                 // serveur pas à jour : le bloc 1 est l'ancien écran
let ZONES = {}, PAGE = 0, T_BLOC, QUI = '';
let VUS = {};                             // blocs 2 et 3 déjà lus : relus tout de suite si l'écran se redessine
let MSAL = null;                          // {qui, a} : « ms_alerte » de ration.etat (analyses de matière sèche pas lues)
let CHANGE = null;                       // formulaire « Changer un aliment »
let APERCU = null;                       // écran avant / après : {type: 'ration'|'ms'|'aliment', …}
let MSF = {};                            // saisies en cours du volet Matière sèche : {code: {correction, jour}} (texte)
let MSG = null, ATTENTE = 0, ERREUR = '';
let VU = null;                           // la ration telle que la personne la voit : pour dire si elle a changé ailleurs
let TOUR = 0;                            // un toucher pendant une relecture : l'aperçu attendu est abandonné
const CHANGEE = 'La ration a changé depuis que tu as ouvert l\'écran. Voici la nouvelle.';

const qui = () => ((CTX || {}).utilisateur || {}).prenom || '';
const estKevin = ctx => /^(kevin|admin)$/.test(((ctx || {}).utilisateur || {}).role || '');
const ancienneFeuille = () => !BRANCHEE() || !!(E && E.ref && E.ref.source === 'feuille');
const moteur = () => A.calculs && A.calculs.moteur && A.calculs.moteur.rationDuJour;
const aliments = () => (E && E.al && E.al.aliments) || [];
const fiche = code => aliments().find(a => a.code === code) || null;
const nomDe = l => (fiche(l.code) || {}).nom || l.aliment || l.code;

/* ---------- lecture des lignes (colonnes de la base, ou noms du moteur) ---------- */
function ligne(o, i) {
  const max = prendre(o, 'max_brut_kg', 'maxBrutKg', 'maxBrut'), v = prendre(o, 'valeur', 'kgMS');
  return {ordre: Number(prendre(o, 'ordre')) || i + 1, code: String(prendre(o, 'code')), aliment: String(prendre(o, 'aliment', 'nom')),
    type_valeur: String(prendre(o, 'type_valeur', 'typeValeur') || 'kg_ms_vache'), valeur: Number(v) || 0,
    max_brut_kg: max === '' ? '' : Number(max), compense_par: String(prendre(o, 'compense_par', 'compensePar')),
    ou: String(prendre(o, 'ou') || 'melangeuse'), role: String(prendre(o, 'role')), ms: Number(prendre(o, 'ms')) || 0};
}
const trier = l => l.sort((a, b) => a.ordre - b.ordre);
/* la liste des versions : « historique » (« versions » est déjà pris par le serveur pour les numéros de version de l'appli) */
const historique = () => { const r = (E && E.ref) || {}; return Array.isArray(r.historique) ? r.historique : Array.isArray(r.versions) ? r.versions : []; };
const activeDe = () => (E && E.ref && E.ref.active) || null;
/* la ration affichée : la version en service de l'appli, sinon celle de l'ancienne feuille (marquée « feuille ») */
function lignesBase() {
  const a = activeDe();
  if (a) return trier((a.lignes || []).map(ligne));
  return trier(((E && E.ref && E.ref.feuille) || []).filter(x => Number(prendre(x, 'kgMS', 'valeur', 'kgBrut'))).map(ligne))
    .map(l => Object.assign(l, {feuille: true}));
}
/* MS d'une ligne. Ancienne feuille : la MS de la FEUILLE (ses kg). Sinon la MS retenue du jour : celle des aliments,
   ou, pour une version en service, celle du calcul du serveur. Jamais celle de la feuille. */
function msDe(l) {
  if (l.feuille) return l.ms || 0;
  const f = fiche(l.code), m = f && f.ms && Number(f.ms.ms);
  if (m > 0) return m;
  const c = activeDe() && E.ref.calcul && (E.ref.calcul.lignes || []).find(x => x.code === l.code);
  return (c && Number(c.ms)) || 0;
}
const enAppli = L => L.map(l => Object.assign({}, l, {feuille: false}));
const numero = () => (activeDe() || {}).version || 0;
/* la version de départ d'un changement « à partir du » (même règle que le serveur) ; aucune à cette date : numéro 0 */
function baseAu(date) {
  const a = activeDe(), v = historique().concat(a ? [a] : []).filter(x => x.lignes && String(x.du).slice(0, 10) <= date)
    .sort((x, y) => String(x.du).localeCompare(String(y.du)) || x.version - y.version).pop();
  return v ? {num: v.version, lignes: trier(v.lignes.map(ligne))} : {num: 0, lignes: lignesBase()};
}
const auMoteur = l => l.ou === 'melangeuse' && l.type_valeur === 'kg_ms_vache';
/* calcul du jour par le moteur ; « libre » = le même sans aucun maximum, pour dire combien est reporté sur le remplaçant */
function calculer(lignes, msNeuf) {
  const f = moteur();
  if (!f) return {ok: false, message: 'Le calcul de la ration n\'est pas encore installé sur ce téléphone.'};
  const e = lignes.filter(auMoteur).map(l => {
    const x = {code: l.code, nom: nomDe(l), ordre: l.ordre, kgMS: l.valeur, ms: msNeuf && l.code in msNeuf ? msNeuf[l.code] : msDe(l)};
    if (l.max_brut_kg !== '') x.maxBrut = l.max_brut_kg;
    if (l.compense_par) x.compensePar = l.compense_par;
    return x;
  });
  if (!e.length) return {ok: false, message: 'Pas de ration à calculer.'};
  const sansMS = e.filter(x => !(x.ms > 0));
  if (sansMS.length && lignes.some(l => l.feuille)) return {ok: false, message: 'MS absente de l\'ancienne feuille pour ' + sansMS.map(x => x.nom).join(', ') + ' : le calcul attend.'};
  if (sansMS.length) return {ok: false, message: 'MS inconnue pour ' + sansMS.map(x => x.nom).join(', ') + ' : le calcul attend. Écris sa MS par défaut dans « Aliments ».'};
  const R = f(e);
  if (!R || !R.ok) return R || {ok: false, message: 'Le calcul n\'a pas marché.'};
  R.libre = f(e.map(x => Object.assign({}, x, {maxBrut: undefined, compensePar: undefined})));
  return R;
}
const brutDe = (R, code) => { const l = R && R.ok && (R.lignes || []).find(x => x.code === code); return l ? l.brut : null; };
function blocage(R, l) {
  if (!R || !R.ok || l.max_brut_kg === '' || !R.libre || !R.libre.ok) return '';
  const voulu = brutDe(R.libre, l.code), mis = brutDe(R, l.code);
  if (voulu === null || mis === null || voulu <= mis + 0.005) return '';
  const comp = l.compense_par && (R.lignes || []).find(x => x.code === l.compense_par);
  if (!comp) return `Bloqué à ${fr(mis)} kg. Pas de remplaçant : il manque de la matière sèche.`;
  return `Bloqué à ${fr(mis)} kg. ${fr(comp.brut - brutDe(R.libre, comp.code))} kg de ${comp.nom || comp.code} en plus.`;
}

/* ---------- serveur ---------- */
async function charger(ctx) {
  brancherDemo(ctx);
  const moiIci = (ctx.utilisateur || {}).prenom || '';
  try {
    const [ref, al] = await Promise.all([ctx.api('rationref.etat', {lot: LOT}), ctx.api('aliments.etat', {})]);
    E = {qui: moiIci, ref, al}; ERREUR = '';
  } catch (e) {
    if (ctx.actionAbsente && ctx.actionAbsente(e)) throw e;
    if (!E || E.qui !== moiIci) { E = null; ERREUR = e.message; }
    else ERREUR = e.message + ' : ce sont les derniers chiffres lus.';
  }
  await compterAttente(ctx);
}
/* relecture avant un aperçu : jamais la copie gardée. Sans réseau : faux, et on continue sur la copie. */
async function relire() {
  const t = Date.now(), moiIci = qui();
  try {
    const [ref, al] = await Promise.all([CTX.api('rationref.etat', {lot: LOT, _frais: t}), CTX.api('aliments.etat', {_frais: t})]);
    E = {qui: moiIci, ref, al, luA: Date.now()}; ERREUR = '';
    return true;
  } catch (e) {
    if (e.reponse) throw e;
    return false;
  }
}
function lectureDite() {
  if (E.luA) { const d = new Date(E.luA); return 'le ' + d.toLocaleDateString('fr-FR') + ' à ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  const d = (E.ref && E.ref.date) || (E.al && E.al.date);
  return d ? 'le ' + dateFr(d) : 'plus tôt';
}
const vue = () => ({num: numero(), lignes: lignesBase(), versions: historique().map(v => v.version)});
const signature = v => JSON.stringify([v.num, v.versions, v.lignes.map(l => [l.code, l.valeur, l.max_brut_kg, l.compense_par])]);
/* ce qui a changé ailleurs depuis « avant » : null, ou des lignes [nom, avant → après] */
function ailleurs(avant) {
  const n = vue();
  if (!avant || signature(avant) === signature(n)) return null;
  VU = n;
  const dose = l => l ? fr(l.valeur) + (l.max_brut_kg === '' ? '' : ' (maximum ' + fr(l.max_brut_kg) + ' kg brut)') : 'absent';
  const out = [];
  n.lignes.forEach(l => {
    const x = avant.lignes.find(y => y.code === l.code);
    if (!x || dose(x) !== dose(l)) out.push([nomDe(l), `${dose(x)} → ${dose(l)} kg MS`]);
    else if (x.compense_par !== l.compense_par) out.push([nomDe(l), 'complément changé']);
  });
  avant.lignes.filter(x => !n.lignes.some(l => l.code === x.code)).forEach(x => out.push([nomDe(x), `${dose(x)} → retiré`]));
  historique().filter(v => !avant.versions.includes(v.version)).forEach(v => out.push(['Version ' + v.version, 'à partir du ' + dateFr(v.du)]));
  return out;
}
const htmlAilleurs = d => d ? `<div class="alert w" role="status">${esc(CHANGEE)}</div>${d.map(x => `<div class="rt-kv"><span>${esc(x[0])}</span><b>${esc(x[1])}</b></div>`).join('')}` : '';
async function compterAttente(ctx) {
  try { ATTENTE = (await ctx.saisiesGardees()).filter(x => MIENNES.test(x.action) && !x.refus).length; } catch (e) { ATTENTE = 0; }
}
/* écrit : 'attente' (gardé sur le téléphone), 'parti', ou une erreur levée (refus du serveur) */
async function ecrire(action, donnees) {
  const r = await CTX.api(action, Object.assign({_ecriture: true, _id: donnees.id}, donnees));
  if (r && r.enAttente) { await compterAttente(CTX); return 'attente'; }
  if (E && r) {
    if (action.startsWith('aliments.') && r.aliments) E.al = r;
    if (action === 'rationref.enregistrer' && (r.historique || r.active)) E.ref = r;
  }
  await charger(CTX);
  return 'parti';
}
/* Tant que l'ancienne feuille sert, l'écran dit aussi, comme elle, que des analyses de matière sèche ne sont pas lues. La phrase est
   celle de modules/melangeuse.js. Lue à côté : l'écran n'attend pas, et une lecture en échec ne montre rien. */
const msAlerte = () => ancienneFeuille() && MSAL && MSAL.qui === qui() && typeof A.msAlerteHtml === 'function' ? A.msAlerteHtml(MSAL.a, true) : '';
async function lireMsAlerte(ctx) {
  if (!ancienneFeuille()) return;
  const moiIci = (ctx.utilisateur || {}).prenom || '';
  let r;
  try { r = await ctx.api('ration.etat', {}); } catch (e) { return; }
  if (CTX !== ctx) return;                     // un autre écran ou une autre personne depuis
  MSAL = {qui: moiIci, a: (r || {}).ms_alerte || null};
  const z = EL && EL.querySelector('#rt-msal');
  if (z) z.innerHTML = msAlerte();             // seul ce bloc change : une saisie en cours n'est pas touchée
}
const GARDE = 'Gardé sur le téléphone, pas encore parti. Ça partira tout seul au retour du réseau.';

/* ---------- écran ---------- */
const estResponsable = ctx => !!((ctx.utilisateur || {}).responsable || (ctx.utilisateur || {}).role === 'responsable');
const estNutri = ctx => (ctx.utilisateur || {}).role === 'nutritionniste';
/* qui voit quoi (le serveur le vérifie aussi) ; un écran fermé par Kevin (Droits) n'a pas son bloc */
function blocsDe(ctx) {
  const ouvert = n => !!(A.modules[n] && A.modules[n].rendre) && (!ctx.voit || ctx.voit(n));
  return {jour: estKevin(ctx), distribue: ouvert('historique'), bilan: (estKevin(ctx) || estResponsable(ctx)) && ouvert('bilan')};
}
const PANNE = '<div class="card"><p>Cette partie ne marche pas pour l\'instant. Le reste de l\'écran marche.</p></div>';
/* lit et dessine le bloc 2 ou 3 ; une panne reste dans le bloc */
async function lireBloc(nom, zone, ctx, params) {
  const module = A.modules[nom === 'distribue' ? 'historique' : 'bilan'], redessin = !!ctx.redessin && !!VUS[nom];
  VUS[nom] = true;
  try { await module.rendre(zone, Object.assign({}, ctx, {params, redessin})); }
  catch (e) { console.error('Ration, bloc ' + nom + ' :', e); zone.innerHTML = PANNE; }
}
/* lu quand il arrive à l'écran (200 px avant) ; sans IntersectionObserver : un bouton « Voir » */
function quandVisible(zone, lire) {
  let fait = null;
  const aller = () => fait || (fait = lire());
  if (typeof IntersectionObserver === 'function') {
    const o = new IntersectionObserver(l => { if (l.some(x => x.isIntersecting)) { o.disconnect(); aller(); } }, {rootMargin: '200px'});
    o.observe(zone);
  } else {
    zone.innerHTML = '<button type="button" class="btn rt-voir">Voir</button>';
    zone.firstChild.onclick = aller;
  }
  return aller;
}
async function rendre(el, ctx) {
  if (estNutri(ctx)) { CTX = null; return ANCIEN ? ANCIEN.rendre(el, ctx) : void (el.innerHTML = '<div class="card"><p>Rien à voir ici pour toi.</p></div>'); }
  const p = ctx.params || {}, page = ++PAGE, moiIci = (ctx.utilisateur || {}).prenom || '';
  const garde = !!ctx.redessin && QUI === moiIci;   // redessin : même endroit, même jour, rien de tapé n'est perdu
  const peut = blocsDe(ctx);
  QUI = moiIci;
  if (!garde) {
    CHANGE = null; APERCU = null; NOUVEL = null; MSF = {}; MSG = null; VU = null; TOUR++; VOLET = ''; VIEUX = null; VUS = {};
  }
  /* l'ancien écran est relu avec les chiffres frais, sauf si quelque chose y est tapé */
  else if (VIEUX && [...VIEUX.querySelectorAll('input,textarea')].every(i => i.value === i.defaultValue)) VIEUX = null;
  if (E && E.qui !== moiIci) E = null;
  /* un lien vers un bloc n'est suivi qu'une fois */
  const suivre = !ctx.redessin && (p.t === undefined || p.t !== T_BLOC);
  if (suivre) T_BLOC = p.t;
  const cible = !suivre ? '' : p.bloc === 'historique' ? 'distribue' : p.bloc === 'bilan' ? 'bilan' : '';
  if (suivre && p.onglet) VOLET = ['ms', 'aliments'].includes(p.onglet) ? p.onglet : ANCIEN && ['jour', 'propositions', 'nouvelle'].includes(p.onglet) ? 'ancien' : '';

  const noms = [['jour', 'rt-jour'], ['distribue', 'rt-distribue'], ['bilan', 'rt-bilan']].filter(x => peut[x[0]]);
  el.innerHTML = `<div class="rt-page">${noms.map(x => `<div id="${x[1]}"></div>`).join('') || '<div class="card"><p>Rien à voir ici pour toi.</p></div>'}</div>`;
  ZONES = {};
  noms.forEach(x => { ZONES[x[0]] = el.querySelector('#' + x[1]); });

  if (peut.jour) {
    CTX = ctx; EL = ZONES.jour;
    try { await lireJour(ctx); }
    catch (e) { console.error('Ration, bloc 1 :', e); EL.onclick = EL.oninput = EL.onchange = null; EL.innerHTML = PANNE; }
    if (page !== PAGE) return;
  } else { CTX = null; EL = null; }

  const q = {}, h = {};
  if (cible === 'distribue') {
    ['lot', 'du', 'au', 'rattrapage'].forEach(k => { if (p[k] !== undefined) h[k] = p[k]; });
    if (h.du || h.au || h.lot) h.t = p.t;
  } else if (ctx.redessin && p.bloc === 'historique') Object.assign(h, {t: p.du || p.au || p.lot ? p.t : undefined, rattrapage: p.rattrapage});
  if (p.bloc === 'bilan' && (cible || ctx.redessin)) q.lundi = p.lundi;
  /* le bloc 3 n'est surveillé qu'une fois le bloc 2 rempli : sinon il serait « visible » alors que la page est encore courte */
  let trois = null;
  const suite = () => { if (!trois && page === PAGE && ZONES.bilan) trois = quandVisible(ZONES.bilan, () => lireBloc('bilan', ZONES.bilan, ctx, q)); return trois; };
  let deux = null;
  if (ZONES.distribue) {
    deux = quandVisible(ZONES.distribue, () => {
      const r = lireBloc('distribue', ZONES.distribue, ctx, h);
      Promise.race([r, new Promise(ok => setTimeout(ok, 4000))]).then(suite);
      return r;
    });
  } else suite();
  /* lien vers un bloc, ou redessin d'un bloc déjà lu : tout de suite */
  if (deux && (cible || VUS.distribue)) await deux();
  if (ZONES.bilan && (cible === 'bilan' || VUS.bilan)) { const t = suite(); if (t) await t(); }
  if (page === PAGE && cible && ZONES[cible]) ZONES[cible].scrollIntoView();
}
/* le bloc 1 : la ration, pour Kevin */
async function lireJour(ctx) {
  SANS_SERVEUR = false;
  dessiner();
  try { await charger(ctx); }
  catch (e) {
    /* serveur pas encore à jour : l'ancien écran continue de marcher, dans ce bloc */
    if (ANCIEN && ctx.actionAbsente && ctx.actionAbsente(e)) {
      SANS_SERVEUR = true; EL.onclick = EL.oninput = EL.onchange = null;
      return ANCIEN.rendre(EL, ctx);
    }
    throw e;
  }
  dessiner();
  lireMsAlerte(ctx);
}
function dessiner() {
  if (!EL || !EL.isConnected || SANS_SERVEUR) return;
  if (E && !CHANGE && !APERCU) VU = vue();
  ['distribue', 'bilan'].forEach(k => { if (ZONES[k]) ZONES[k].hidden = !!APERCU; });
  const feuille = ancienneFeuille();
  let corps;
  if (!E) corps = `<div class="card">${ERREUR ? `<div class="alert b">${esc(ERREUR)}</div><button type="button" class="btn" data-a="relire">Réessayer</button>` : '<p class="mut">Lecture de la ration…</p>'}</div>`;
  else if (APERCU) corps = htmlApercu();
  else corps = htmlRation();
  EL.innerHTML = `<div class="rt">
    <div id="rt-msal">${msAlerte()}</div>
    ${feuille ? '<div class="alert w rt-feuille">La mélangeuse des vaches lit encore l\'ancienne feuille.</div>' : ''}
    ${ATTENTE ? `<div class="alert w" role="status">${ATTENTE} saisie${ATTENTE > 1 ? 's gardées' : ' gardée'} sur le téléphone, pas encore partie${ATTENTE > 1 ? 's' : ''}. Les chiffres ci-dessous ne ${ATTENTE > 1 ? 'les' : 'la'} comptent pas encore.</div>` : ''}
    ${E && ERREUR ? `<div class="alert w">${esc(ERREUR)}</div>` : ''}
    ${MSG ? `<div class="alert ${MSG.n}" role="status">${esc(MSG.t)}</div>` : ''}
    ${corps}
    ${APERCU ? '' : htmlVolets()}</div>`;
  if (!APERCU && VOLET === 'ancien' && ANCIEN) montrerAncien();
  EL.onclick = clic; EL.oninput = saisie; EL.onchange = saisie;
}
/* les volets, repliés : un seul ouvert à la fois */
function htmlVolets() {
  const volets = (E ? [['ms', 'Matière sèche', htmlMS], ['aliments', 'Aliments', htmlAliments], ['versions', 'Versions', htmlVersions]] : [])
    .concat(ANCIEN ? [['ancien', 'Ancien écran : ration du jour de la feuille, propositions', null]] : []);
  return volets.filter(v => v[0] !== 'versions' || historique().length).map(([k, t, html]) =>
    `<button type="button" class="btn rt-volet" data-o="${k}" aria-expanded="${VOLET === k}">${t}</button>${VOLET === k && html ? `<div class="rt-contenu">${html()}</div>` : ''}`).join('');
}
/* l'ancien écran reste hors de « .rt » (ses styles) et garde ses touches pour lui */
function montrerAncien() {
  if (!VIEUX) {
    VIEUX = document.createElement('div'); VIEUX.className = 'rt-vieux';
    EL.appendChild(VIEUX);
    const rate = () => { if (VIEUX) VIEUX.innerHTML = PANNE; };
    try { Promise.resolve(ANCIEN.rendre(VIEUX, CTX)).catch(rate); } catch (e) { rate(); }
  } else EL.appendChild(VIEUX);
}
function dire(t, n) { MSG = t ? {t, n: n || 'b'} : null; dessiner(); if (t) scrollTo(0, 0); }

/* --- la ration --- */
function htmlLigne(l, R) {
  const c = R && R.ok && (R.lignes || []).find(x => x.code === l.code), ms = msDe(l), b = blocage(R, l);
  const brut = c ? fr(c.brut) : l.type_valeur === 'kg_brut_vache' ? fr(l.valeur) : '—';
  const dose = l.type_valeur === 'kg_ms_vache' ? `${fr(l.valeur)} kg MS par vache` : l.type_valeur === 'pct_ms' ? `${fr(l.valeur)} % de la MS` : 'kg brut fixes';
  const kgMS = c && c.kgMS !== undefined ? fr(c.kgMS) : l.type_valeur === 'kg_ms_vache' ? fr(l.valeur) : '—';
  const retenue = `MS retenue ${ms ? fr(ms) + ' %' : 'inconnue'}`;
  const corriger = (fiche(l.code) || {}).categorie === 'fourrage'
    ? `<button type="button" class="btn petit rt-corriger" data-a="corriger-ms" data-code="${esc(l.code)}">${retenue} · Corriger</button>` : `<span class="mut">${retenue}</span>`;
  return `<div class="rt-ligne" data-code="${esc(l.code)}"><div><b>${esc(nomDe(l))}</b><span class="mut">${l.type_valeur === 'kg_ms_vache' ? kgMS + ' kg MS par vache' : dose + ' · ' + kgMS + ' kg MS'}</span></div>
    <div class="rt-brut"><b>${brut} kg</b><span class="mut">brut</span></div>${corriger}${b ? `<div class="alert w rt-bloque">${esc(b)}</div>` : ''}</div>`;
}
function htmlRation() {
  const L = lignesBase();
  if (!L.length) return '<div class="card"><p>Aucune ration : ni dans l\'appli, ni lue dans la feuille.</p></div>' + (CHANGE ? htmlChange() : '<button type="button" class="btn p" data-a="changer">Changer un aliment</button>');
  const R = calculer(L), a = activeDe(), hors = L.filter(l => l.ou !== 'melangeuse');
  const titre = a ? `Version ${esc(a.version)}, à partir du ${dateFr(a.du)}` : 'Ration de l\'ancienne feuille';
  return `<div class="card"><h3>Ration du jour, par vache</h3><p class="mut">${titre}. Dans l'ordre de chargement.</p>
      ${!R.ok ? `<div class="alert b">${esc(R.message)}</div>` : ''}
      ${L.filter(l => l.ou === 'melangeuse').map(l => htmlLigne(l, R)).join('')}
      ${R.ok ? `<div class="rt-total"><span>Total brut<b>${fr(R.brutVache)} kg</b></span><span>Total MS<b>${fr(R.kgMSVache)} kg</b></span></div>
        ${(R.alertes || []).filter(x => x.code !== 'PLAFOND_ALIMENT').map(x => `<div class="alert w">${esc(x.texte)}</div>`).join('')}` : ''}
      ${hors.length ? `<h3>Hors mélangeuse</h3>${hors.map(l => htmlLigne(l, null)).join('')}` : ''}</div>
    ${CHANGE ? htmlChange() : `<div class="rt-actions"><button type="button" class="btn p" data-a="changer">Changer un aliment</button>${
      !a ? '<button type="button" class="btn" data-a="reprendre">Reprendre cette ration dans l\'appli</button>' : ''}</div>`}`;
}
function htmlVersions() {
  let v = historique();
  if (v.length && !v[0].lignes && v[0].code !== undefined) {       // lignes à plat : regroupées par version
    const m = new Map();
    v.forEach(x => { if (!m.has(x.version)) m.set(x.version, {version: x.version, du: x.du, motif: x.motif, auteur: x.auteur, lignes: []}); m.get(x.version).lignes.push(x); });
    v = [...m.values()];
  }
  if (!v.length) return '';
  const a = activeDe();
  return `<div class="card"><h3>Versions</h3>${v.slice().sort((x, y) => String(y.du).localeCompare(String(x.du)) || y.version - x.version).map(x => {
    const etat = a && String(a.version) === String(x.version) ? 'en service' : String(x.du).slice(0, 10) > auj() ? 'à venir' : 'ancienne';
    return `<details class="rt-version"><summary>Version ${esc(x.version)} · du ${dateFr(x.du)} · ${etat}</summary>
      <p class="mut">${esc([x.auteur, x.motif].filter(Boolean).join(' : '))}</p>
      ${trier((x.lignes || []).map(ligne)).map(l => `<div class="rt-kv"><span>${esc(nomDe(l))}</span><b>${fr(l.valeur)} ${l.type_valeur === 'pct_ms' ? '%' : l.type_valeur === 'kg_brut_vache' ? 'kg brut' : 'kg MS'}</b></div>`).join('')}</details>`;
  }).join('')}</div>`;
}

/* --- changer un aliment --- */
const rangee = (code, L) => {
  const l = (L || lignesBase()).find(x => x.code === code);
  return {code: code || '', valeur: l ? fr(l.valeur) : '', max: l && l.max_brut_kg !== '' ? fr(l.max_brut_kg) : '', comp: l ? l.compense_par : '', touche: {}};
};
/* la base a changé : les cases que la personne n'a pas touchées suivent la nouvelle */
const suivreBase = base => CHANGE.rangees.forEach(r => {
  if (!r.code) return;
  const n = rangee(r.code, base);
  ['valeur', 'max', 'comp'].forEach(k => { if (!r.touche[k]) r[k] = n[k]; });
});
function htmlChange() {
  const L = lignesBase(), autres = aliments().filter(a => !L.some(l => l.code === a.code));
  const options = (sel, avecAutres, vide) => `<option value="">${vide}</option>${L.map(l => `<option value="${esc(l.code)}"${l.code === sel ? ' selected' : ''}>${esc(nomDe(l))}</option>`).join('')}${
    avecAutres && autres.length ? `<optgroup label="Ajouter à la ration">${autres.map(a => `<option value="${esc(a.code)}"${a.code === sel ? ' selected' : ''}>${esc(a.nom)}</option>`).join('')}</optgroup>` : ''}`;
  return `<div class="card rt-form"><h3>Changer un aliment</h3>
    ${CHANGE.rangees.map((r, i) => `<fieldset data-i="${i}">
      <label>Aliment<select class="champ" data-r="code">${options(r.code, true, 'Choisis…')}</select></label>
      <label>Nouvelle valeur (kg MS par vache)<input class="champ" inputmode="decimal" autocomplete="off" data-r="valeur" value="${esc(r.valeur)}"></label>
      <details${r.max || r.comp ? ' open' : ''}><summary>Maximum en kg brut</summary>
        <label>Jamais plus de (kg brut par vache)<input class="champ" inputmode="decimal" autocomplete="off" data-r="max" value="${esc(r.max)}" placeholder="pas de maximum"></label>
        <label>Si bloqué, compléter avec<select class="champ" data-r="comp">${options(r.comp, true, 'rien')}</select></label></details></fieldset>`).join('')}
    <button type="button" class="btn petit" data-a="autre">Changer aussi un autre aliment</button>
    <label>À partir du<input type="date" data-f="du" value="${esc(CHANGE.du)}"></label>
    <label>Motif<input class="champ" data-f="motif" maxlength="200" autocomplete="off" value="${esc(CHANGE.motif)}"></label>
    <div class="btns deux"><button type="button" class="btn" data-a="abandon">Annuler</button><button type="button" class="btn p" data-a="voir">Voir ce que ça change</button></div></div>`;
}
/* la ration après les changements du formulaire, ou une phrase qui dit ce qui manque */
function ligneNouvelle(base) {
  const L = enAppli(base), vus = [];
  for (const r of CHANGE.rangees) {
    if (!r.code && !r.valeur) continue;
    if (!r.code) return 'Choisis l\'aliment.';
    const nom = (fiche(r.code) || L.find(l => l.code === r.code) || {}).nom || r.code;
    if (vus.includes(r.code)) return nom + ' est choisi deux fois.';
    vus.push(r.code);
    const v = nombre(r.valeur), max = r.max.trim() === '' ? '' : nombre(r.max);
    if (v === null || v < 0 || v > 40) return nom + ' : écris les kg de MS par vache (de 0 à 40).';
    if (max === null || (max !== '' && !(max > 0))) return nom + ' : le maximum doit être un nombre de kg.';
    let l = L.find(x => x.code === r.code);
    if (!l) { const f = fiche(r.code); l = ligne({code: r.code, aliment: f ? f.nom : r.code, ordre: L.reduce((m, x) => Math.max(m, x.ordre), 0) + 1}, L.length); L.push(l); }
    Object.assign(l, {type_valeur: 'kg_ms_vache', valeur: v, max_brut_kg: max, compense_par: r.comp});
  }
  if (!vus.length) return 'Choisis l\'aliment et écris la nouvelle valeur.';
  const manque = L.find(l => l.compense_par && !L.some(x => x.code === l.compense_par));
  if (manque) return nomDe(manque) + ' : le complément doit être un aliment de la ration (écris sa valeur).';
  return L;
}
const changes = (L, avant) => L.filter(l => {
  const x = avant.find(y => y.code === l.code);
  return !x || x.valeur !== l.valeur || x.max_brut_kg !== l.max_brut_kg || x.compense_par !== l.compense_par;
}).map(l => l.code);
const aEnvoyer = L => L.map(l => ({ordre: l.ordre, code: l.code, aliment: l.aliment || nomDe(l), type_valeur: l.type_valeur, valeur: l.valeur, max_brut_kg: l.max_brut_kg, compense_par: l.compense_par, ou: l.ou, role: l.role}));
/* « Voir ce que ça change » (et « Reprendre ») : relire, refaire les lignes sur cette base, montrer. N'écrit rien.
   refus = la phrase du serveur quand la version a changé au moment d'enregistrer. */
async function voir(reprise, du, motif, refus) {
  const tour = ++TOUR, avantVu = VU;
  let horsReseau = !await relire();
  if (tour !== TOUR) return;
  let diff = ailleurs(avantVu);
  if (refus && !diff) diff = [];
  const dit = t => dire((diff ? CHANGEE + ' ' : '') + t, diff ? 'w' : 'b');
  if (reprise && activeDe()) return dit('');
  const base = reprise ? {num: 0, lignes: lignesBase()} : baseAu(du);
  if (!reprise) suivreBase(base.lignes);
  const lignes = reprise ? enAppli(base.lignes) : ligneNouvelle(base.lignes);
  if (typeof lignes === 'string') return dit(lignes);
  const codes = changes(lignes, base.lignes);
  if (!reprise && !codes.length) return dit('Rien ne change avec ta saisie.');
  const envoi = aEnvoyer(lignes);
  let apres = calculer(lignes);
  try {
    const r = await CTX.api('rationref.essayer', {lot: LOT, du, lignes: envoi}), c = r && r.calcul;
    /* le serveur peut bloquer ; les kg affichés restent ceux du moteur, sauf s'il ne peut pas tourner ici */
    if (c && c.ok === false && c.code !== 'MOTEUR' && apres.ok) apres = c;
    else if (c && c.ok && !moteur()) apres = c;
  } catch (e) {
    if (e.reponse) return dit(e.message);
    horsReseau = true;
  }
  if (tour !== TOUR) return;
  const recentes = historique().map(v => String(v.du).slice(0, 10)).filter(d => d > du);
  APERCU = {type: 'ration', id: nouvelId('R'), reprise, lignes, envoi, du, motif, base: base.lignes, versionLue: base.num,
    avant: calculer(base.lignes), apres, horsReseau, diff, aVoir: !!diff, refus: refus || '',
    plusieurs: base.num && codes.length > 1 ? codes.map(c => nomDe(lignes.find(l => l.code === c))) : null,
    ancienne: recentes.length ? recentes.sort().pop() : '', codes};
  MSG = null; dessiner(); scrollTo(0, 0);
}

/* --- volet Matière sèche --- */
const msInfo = f => {
  const m = f.ms || {}, num = v => v === '' || v === undefined || v === null || isNaN(Number(v)) ? null : Number(v);
  return {ms: num(m.ms), analyse: num(m.analyse), date: m.dateAnalyse || '', correction: num(m.correction) || 0, jour: num(m.correctionJour) || 0, source: m.source || ''};
};
const msBase = f => { const i = msInfo(f); return i.analyse !== null ? i.analyse : num0(f.msDefaut !== undefined ? f.msDefaut : f.ms_defaut_pct); };
const num0 = v => v === '' || v === undefined || v === null || isNaN(Number(v)) ? null : Number(v);
function htmlPas(code, champ, valeur, titre) {
  return `<div class="rt-pas" role="group" aria-label="${esc(titre)}"><span>${esc(titre)}</span>
    <button type="button" class="btn petit" data-a="moins" data-code="${esc(code)}" data-champ="${champ}" aria-label="${esc(titre)} : moins 0,5">−</button>
    <input class="champ" inputmode="text" autocomplete="off" data-ms="${champ}" data-code="${esc(code)}" value="${esc(valeur)}" aria-label="${esc(titre)}">
    <button type="button" class="btn petit" data-a="plus" data-code="${esc(code)}" data-champ="${champ}" aria-label="${esc(titre)} : plus 0,5">+</button></div>`;
}
function htmlMS() {
  const dansRation = lignesBase().map(l => l.code);
  const l = aliments().filter(a => a.categorie === 'fourrage').sort((a, b) => String(a.nom).localeCompare(String(b.nom)));
  const averti = E.al.avertissement ? `<div class="alert w">${esc(E.al.avertissement)}</div>` : '';
  if (!l.length) return averti + '<div class="card"><p>Aucun fourrage dans la liste des aliments.</p></div>';
  const carte = f => {
    const i = msInfo(f), saisi = MSF[f.code] || {};
    return `<div class="card rt-ms" data-code="${esc(f.code)}"><div class="rt-tete"><h3>${esc(f.nom)}</h3><div class="rt-brut"><b>${i.ms !== null ? fr(i.ms) + ' %' : '—'}</b><span class="mut">MS retenue</span></div></div>
      <p class="mut">${i.analyse !== null && i.source !== 'defaut' ? `Analyse : ${fr(i.analyse)} %${i.date ? ' le ' + dateFr(i.date) : ''}` : msBase(f) !== null ? `Pas d'analyse : MS par défaut ${fr(msBase(f))} %` : 'Pas d\'analyse.'}</p>
      ${i.source === 'nouvelle_analyse' && i.analyse !== null ? `<div class="alert i">Nouvelle analyse : ${fr(i.analyse)} %. Ta correction de ${signe(i.correction)} est gardée : ${fr(i.analyse + i.correction)} %.</div>` : ''}
      ${htmlPas(f.code, 'correction', saisi.correction !== undefined ? saisi.correction : signe(i.correction), 'Ta correction (points)')}
      <button type="button" class="btn petit" data-a="voir-ms" data-code="${esc(f.code)}" data-type="retenue">Voir ce que ça change (correction)</button>
      ${htmlPas(f.code, 'jour', saisi.jour !== undefined ? saisi.jour : signe(i.jour), 'Mouillé aujourd\'hui (points)')}
      <p class="mut">Ce jour seulement. Plus mouillé : touche « − ».</p>
      <button type="button" class="btn petit" data-a="voir-ms" data-code="${esc(f.code)}" data-type="jour">Voir ce que ça change (aujourd'hui)</button></div>`;
  };
  const ration = l.filter(f => dansRation.includes(f.code)), autres = l.filter(f => !dansRation.includes(f.code));
  if (!ration.length) return averti + autres.map(carte).join('');
  return averti + ration.map(carte).join('') + (autres.length ? `<details class="rt-autres"${autres.some(f => MSF[f.code]) ? ' open' : ''}><summary>Autres fourrages (${autres.length})</summary><div class="rt">${autres.map(carte).join('')}</div></details>` : '');
}
async function voirMS(code, type) {
  const tour = ++TOUR, avantVu = VU, horsReseau = !await relire();
  if (tour !== TOUR) return;
  const diff = ailleurs(avantVu);
  const dit = (t, n) => dire((diff ? CHANGEE + ' ' : '') + t, n);
  const f = fiche(code), champ = type === 'jour' ? 'jour' : 'correction';
  if (!f) return dit('Cet aliment n\'est plus dans la liste.');
  const i = msInfo(f), texte = (MSF[code] || {})[champ], v = texte === undefined ? i[champ] : nombre(texte);
  if (v === null || Math.abs(v) > CORR_MAX) return dit(`${f.nom} : écris des points, entre −${CORR_MAX} et +${CORR_MAX}.`);
  if (v === i[champ]) return dit(`${f.nom} : rien ne change.`, 'i');
  const base = msBase(f);
  if (base === null) return dit(`${f.nom} : pas d'analyse ni de MS par défaut.`);
  const ms = Math.round((base + (type === 'jour' ? i.correction + v : v + i.jour)) * 100) / 100;
  if (ms < 5 || ms > 95) return dit(`${f.nom} : la MS retenue doit rester entre 5 et 95 %.`);
  const L = enAppli(lignesBase());     // l'effet d'une correction se voit avec les MS retenues, avant comme après
  APERCU = {type: 'ms', id: nouvelId('M'), code, sorte: type, valeur: v, ancienne: i[champ], msAvant: i.ms, msApres: ms, avant: calculer(L), apres: calculer(L, {[code]: ms}),
    lignes: L, motif: '', horsReseau, diff, feuille: !activeDe()};
  MSG = null; dessiner(); scrollTo(0, 0);
}

/* --- volet Aliments --- */
let NOUVEL = null;   // formulaire « Ajouter un aliment »
function htmlAliments() {
  const l = aliments().slice().sort((a, b) => String(a.categorie).localeCompare(String(b.categorie)) || String(a.nom).localeCompare(String(b.nom)));
  const champ = (k, t, extra) => `<label>${t}<input class="champ" data-n="${k}" autocomplete="off" value="${esc(NOUVEL[k] || '')}" ${extra || ''}></label>`;
  const form = NOUVEL ? `<div class="card rt-form"><h3>${NOUVEL.modif ? 'Modifier un aliment' : 'Ajouter un aliment'}</h3>
      ${champ('code', 'Code (A et 3 chiffres, ou P et 2 chiffres)', 'autocapitalize="characters" maxlength="4"')}${champ('nom', 'Nom')}${champ('nomCourt', 'Nom court')}
      <label>Catégorie<select class="champ" data-n="categorie"><option value="">Choisis…</option>${Object.entries(CATEGORIES).map(([k, t]) => `<option value="${k}"${NOUVEL.categorie === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      ${champ('emplacement', 'Emplacement (silo, vis)')}${champ('msDefaut', 'MS par défaut (%)', 'inputmode="decimal"')}
      <label>En service depuis le<input type="date" data-n="du" value="${esc(NOUVEL.du)}"></label><label>Jusqu'au (vide : toujours)<input type="date" data-n="au" value="${esc(NOUVEL.au || '')}"></label>
      ${champ('alias', 'Autres noms, séparés par « ; »')}
      <div class="btns deux"><button type="button" class="btn" data-a="abandon">Annuler</button><button type="button" class="btn p" data-a="voir-aliment">Vérifier</button></div></div>`
    : '<button type="button" class="btn p" data-a="ajouter">Ajouter un aliment</button>';
  return `${form}<div class="card"><h3>Aliments</h3>${l.map(a => `<div class="rt-ligne"><div><b>${esc(a.nom)}</b><span class="mut">${esc(a.code)} · ${esc(CATEGORIES[a.categorie] || a.categorie || '—')} · ${esc(a.emplacement || 'sans emplacement')}${
    a.du ? ' · depuis le ' + dateFr(a.du) : ''}${a.au ? ' · jusqu\'au ' + dateFr(a.au) : ''}</span></div>
    <button type="button" class="btn petit" data-a="modifier" data-code="${esc(a.code)}" aria-label="Modifier ${esc(a.nom)}">Modifier</button></div>`).join('') || '<p class="mut">Aucun aliment.</p>'}</div>`;
}
function voirAliment() {
  const n = {}; Object.keys(NOUVEL).forEach(k => { n[k] = String(NOUVEL[k] || '').trim(); });
  n.code = n.code.toUpperCase();
  if (!/^(A\d{3}|P\d{2})$/.test(n.code || '')) return dire('Code : A et 3 chiffres, ou P et 2 chiffres.');
  if (!n.nom) return dire('Écris le nom de l\'aliment.');
  if (!n.categorie) return dire('Choisis la catégorie.');
  const ms = !n.msDefaut ? '' : nombre(n.msDefaut);
  if (ms === null || (ms !== '' && (ms < 5 || ms > 95))) return dire('MS par défaut : entre 5 et 95 %.');
  if (n.au && n.du && n.au < n.du) return dire('La date de fin est avant la date de début.');
  const ancien = fiche(n.code), donnees = {code: n.code, nom: n.nom, categorie: n.categorie};
  /* fiche existante : une case jamais touchée n'est pas envoyée ; vidée exprès (fiche ouverte par « Modifier »), elle part vide.
     Nouvel aliment : les cases remplies. */
  const vue = !!ancien && NOUVEL.modif === ancien.code, touche = NOUVEL.touche || {};
  [['nomCourt', n.nomCourt], ['emplacement', n.emplacement], ['msDefaut', ms], ['du', n.du], ['au', n.au], ['alias', n.alias]]
    .forEach(([k, v]) => { if (ancien ? touche[k] && (v !== '' || vue) : v !== '') donnees[k] = v; });
  APERCU = {type: 'aliment', id: nouvelId('F'), ancien, donnees};
  MSG = null; dessiner(); scrollTo(0, 0);
}

/* ---------- avant / après ---------- */
function htmlCompare(P, lignes) {
  const a = P.avant, b = P.apres;
  if (!b.ok) return `<div class="alert b">${esc(b.message)}</div>`;
  const av = c => fr(brutDe(a, c)) + ' kg';
  const corps = lignes.filter(l => l.ou === 'melangeuse').map(l => {
    const x = brutDe(a, l.code), y = brutDe(b, l.code), bl = blocage(b, l);
    return `<tr data-code="${esc(l.code)}" class="${x !== y || (P.codes || []).includes(l.code) ? 'rt-change' : ''}"><th>${esc(nomDe(l))}</th><td>${av(l.code)}</td><td><b>${fr(y)} kg</b></td></tr>${
      bl ? `<tr><td colspan="3"><div class="alert w">${esc(bl)}</div></td></tr>` : ''}`;
  }).join('');
  return `<table class="rt-table"><thead><tr><th>Brut par vache</th><th>Avant</th><th>Après</th></tr></thead><tbody>${corps}
    <tr class="rt-tot"><th>Total brut</th><td>${fr(a.ok ? a.brutVache : null)} kg</td><td><b>${fr(b.brutVache)} kg</b></td></tr>
    <tr class="rt-tot"><th>Total MS</th><td>${fr(a.ok ? a.kgMSVache : null)} kg</td><td><b>${fr(b.kgMSVache)} kg</b></td></tr></tbody></table>
    ${(b.alertes || []).filter(x => x.code !== 'PLAFOND_ALIMENT').map(x => `<div class="alert w">${esc(x.texte)}</div>`).join('')}`;
}
function htmlApercu() {
  const P = APERCU;
  let h, ok = 'Enregistrer';
  const lu = P.horsReseau ? `<div class="alert w">Pas de réseau : calculé sur ce téléphone avec les chiffres lus ${esc(lectureDite())}. Le serveur vérifiera à l'envoi.</div>` : '';
  if (P.type === 'ration') {
    const avant = P.base;
    const doses = P.codes.map(c => { const n = P.lignes.find(l => l.code === c), x = avant.find(l => l.code === c);
      return `<div class="rt-kv"><span>${esc(nomDe(n))}</span><b>${x ? fr(x.valeur) : '—'} → ${fr(n.valeur)} kg MS${n.max_brut_kg !== '' ? ` (maximum ${fr(n.max_brut_kg)} kg brut)` : ''}</b></div>`; }).join('');
    h = `<h3>Avant / après</h3>${P.refus ? `<div class="alert b">${esc(P.refus)}</div>` : ''}${htmlAilleurs(P.diff)}
      <p class="mut">À partir du ${dateFr(P.du)}${P.motif ? ' · ' + esc(P.motif) : ''}</p>${doses || (P.reprise ? '<p>Les kg de MS de la feuille sont repris.</p>' : '<p>Aucune valeur ne change.</p>')}${htmlCompare(P, P.lignes)}
      ${P.reprise ? '<div class="alert i">L\'ancienne feuille n\'a pas de maximum par vache. Ajoute-le avec « Changer un aliment ».</div>' : ''}
      ${lu}
      ${P.plusieurs ? `<div class="alert b">Tu changes ${P.plusieurs.length} aliments d'un coup (${esc(P.plusieurs.join(', '))}). Ta règle : un seul à la fois.</div>` : ''}
      ${P.ancienne ? `<div class="alert b">Une version plus récente existe (du ${dateFr(P.ancienne)}). Confirme si tu veux quand même enregistrer à cette date.</div>` : ''}`;
    if (P.aConfirmer) h += `<div class="alert b">${esc(P.aConfirmer)}</div>`;
    if (P.plusieurs || P.ancienne || P.aConfirmer || P.diff) ok = 'Confirmer et enregistrer';
  } else if (P.type === 'ms') {
    const f = fiche(P.code);
    h = `<h3>Avant / après : ${esc(f.nom)}</h3>${htmlAilleurs(P.diff)}${lu}${P.feuille ? '<p class="mut">Calculé avec les matières sèches de l\'appli, pas celles de l\'ancienne feuille.</p>' : ''}<p>${P.sorte === 'jour' ? 'Mouillé aujourd\'hui seulement' : 'Ta correction, à partir d\'aujourd\'hui'} : ${signe(P.ancienne)} → <b>${signe(P.valeur)}</b> point(s).</p>
      <div class="rt-kv"><span>MS retenue</span><b>${fr(P.msAvant)} % → ${fr(P.msApres)} %</b></div>
      ${P.lignes.some(l => l.code === P.code) ? htmlCompare(P, P.lignes) : '<p class="mut">Cet aliment n\'est pas dans la ration des vaches.</p>'}
      <label>Motif (si tu veux)<input class="champ" data-f="motif-ms" maxlength="200" autocomplete="off" value="${esc(P.motif)}"></label>`;
  } else {
    const d = P.donnees, kv = (t, v) => `<div class="rt-kv"><span>${t}</span><b>${esc(v === '' ? 'enlevé' : v || '—')}</b></div>`;
    h = `<h3>Avant / après</h3>${P.ancien ? `<div class="alert w">Le code ${esc(d.code)} existe déjà : « ${esc(P.ancien.nom)} » (${esc(CATEGORIES[P.ancien.categorie] || '')}) sera changé. « — » : pas de changement.</div>` : '<p>Nouvel aliment.</p>'}
      ${kv('Code', d.code)}${kv('Nom', d.nom)}${kv('Nom court', d.nomCourt)}${kv('Catégorie', CATEGORIES[d.categorie])}${kv('Emplacement', d.emplacement)}${kv('MS par défaut', d.msDefaut === undefined || d.msDefaut === '' ? d.msDefaut : fr(d.msDefaut) + ' %')}
      ${kv('Depuis le', d.du && dateFr(d.du))}${kv('Jusqu\'au', d.au && dateFr(d.au))}${kv('Autres noms', d.alias)}`;
  }
  const bloque = P.type === 'ration' && !P.apres.ok;
  /* la ration a changé ailleurs : un toucher pour dire « j'ai vu », avant de pouvoir enregistrer */
  const bouton = P.aVoir && !bloque ? '<button type="button" class="btn ok" data-a="vu">Confirmer : j\'ai vu la nouvelle ration</button>'
    : `<button type="button" class="btn ok" data-a="enregistrer"${bloque || P.enCours ? ' disabled' : ''}>${ok}</button>`;
  return `<div class="card rt-apercu">${h}<div class="btns deux"><button type="button" class="btn" data-a="corriger">Corriger</button>${bouton}</div></div>`;
}
async function enregistrer() {
  const P = APERCU; if (!P || P.enCours) return;
  P.enCours = true; MSG = null; dessiner();
  try {
    let etat;
    if (P.type === 'ration') etat = await ecrire('rationref.enregistrer', Object.assign({id: P.id, lot: LOT, du: P.du, lignes: P.envoi, motif: P.motif, versionLue: P.versionLue}, P.plusieurs || P.ancienne || P.aConfirmer ? {confirme: true} : {}));
    else if (P.type === 'ms') etat = await ecrire('aliments.ms', Object.assign({id: P.id, code: P.code, du: auj(), type: P.sorte, motif: P.motif}, P.sorte === 'jour' ? {correctionJour: P.valeur} : {correction: P.valeur}));
    else etat = await ecrire('aliments.ecrire', Object.assign({id: P.id}, P.donnees));
    if (APERCU !== P) return;
    if (P.type === 'ration') CHANGE = null; else if (P.type === 'ms') delete MSF[P.code]; else NOUVEL = null;
    APERCU = null;
    dire(etat === 'attente' ? GARDE : 'Enregistré.', etat === 'attente' ? 'w' : 'o');
  } catch (e) {
    P.enCours = false;
    if (P.type === 'ration' && e.reponse && e.reponse.donnees && e.reponse.donnees.perime) {
      /* la version a changé : relire et refaire l'aperçu, sans rien renvoyer tout seul */
      APERCU = null;
      return voir(P.reprise, P.du, P.motif, e.message).catch(x => dire(x.message));
    }
    if (P.type === 'ration' && e.reponse && /Confirme pour/i.test(e.message)) { P.aConfirmer = e.message; dire(''); return; }
    dire(e.message);
  }
}

/* ---------- gestes ---------- */
function saisie(ev) {
  const t = ev.target, d = t.dataset;
  if (t.closest('.rt-vieux')) return;
  if (d.r && CHANGE) {
    const r = CHANGE.rangees[+t.closest('fieldset').dataset.i];
    if (d.r === 'code') { if (r.code !== t.value) { Object.assign(r, rangee(t.value)); dessiner(); } }
    else if (r[d.r] !== t.value) { r[d.r] = t.value; r.touche[d.r] = true; }
  } else if (d.f === 'motif-ms' && APERCU) APERCU.motif = t.value;
  else if (d.f && CHANGE) CHANGE[d.f] = t.value;
  else if (d.ms) (MSF[d.code] = MSF[d.code] || {})[d.ms] = t.value;
  else if (d.n && NOUVEL && NOUVEL[d.n] !== t.value) { NOUVEL[d.n] = t.value; (NOUVEL.touche = NOUVEL.touche || {})[d.n] = true; }
}
function clic(ev) {
  const b = ev.target.closest('button'); if (!b || b.disabled || b.closest('.rt-vieux')) return;
  const d = b.dataset;
  if (d.a !== 'moins' && d.a !== 'plus') TOUR++;
  if (d.o) {                                   // ouvrir un volet ferme l'autre ; la page ne saute pas en haut
    VOLET = VOLET === d.o ? '' : d.o; MSG = null; dessiner();
    return;
  }
  switch (d.a) {
    case 'relire': ERREUR = ''; dessiner(); charger(CTX).then(() => { dessiner(); lireMsAlerte(CTX); }, e => dire(e.message)); return;
    case 'corriger-ms': {
      VOLET = 'ms'; MSG = null; dessiner();
      const z = [...EL.querySelectorAll('.rt-ms')].find(x => x.dataset.code === d.code);
      if (z) z.scrollIntoView();
      return;
    }
    case 'changer': CHANGE = {rangees: [rangee('')], du: auj(), motif: ''}; dire(''); return;
    case 'autre': CHANGE.rangees.push(rangee('')); dessiner(); return;
    case 'abandon': CHANGE = null; NOUVEL = null; dire(''); return;
    case 'corriger': APERCU = null; dire(''); return;
    case 'voir': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(CHANGE.du)) return dire('Choisis la date.');
      if (!CHANGE.motif.trim()) return dire('Écris le motif.');
      b.disabled = true; voir(false, CHANGE.du, CHANGE.motif.trim()).catch(e => dire(e.message)); return;
    }
    case 'reprendre': b.disabled = true; voir(true, auj(), 'Reprise de l\'ancienne feuille').catch(e => dire(e.message)); return;
    case 'vu': APERCU.aVoir = false; dessiner(); return;
    case 'moins': case 'plus': {
      const f = fiche(d.code), s = MSF[d.code] = MSF[d.code] || {};
      const v = s[d.champ] === undefined ? msInfo(f)[d.champ] : nombre(s[d.champ]);
      const n = Math.max(-CORR_MAX, Math.min(CORR_MAX, (v || 0) + (d.a === 'plus' ? PAS : -PAS)));
      s[d.champ] = signe(n);
      const z = b.parentNode.querySelector('input'); z.value = s[d.champ]; return;
    }
    case 'voir-ms': b.disabled = true; voirMS(d.code, d.type).catch(e => dire(e.message)); return;
    case 'ajouter': NOUVEL = {code: '', nom: '', nomCourt: '', categorie: '', emplacement: '', msDefaut: '', du: auj(), au: '', alias: ''}; dire(''); return;
    case 'modifier': {
      const f = fiche(d.code), ms = num0(f.msDefaut !== undefined ? f.msDefaut : f.ms_defaut_pct);
      NOUVEL = {modif: f.code, code: f.code, nom: f.nom || '', nomCourt: f.nomCourt || '', categorie: f.categorie || '', emplacement: f.emplacement || '',
        msDefaut: ms === null ? '' : fr(ms), du: f.du || '', au: f.au || '', alias: f.alias || ''};
      dire(''); scrollTo(0, 0); return;
    }
    case 'voir-aliment': voirAliment(); return;
    case 'enregistrer': enregistrer(); return;
  }
}
/* la file du socle a envoyé, ou le serveur a refusé : on relit */
function suivreFile(ev) {
  const x = ev.detail || {}; if (!MIENNES.test(x.action || '') || !CTX) return;
  const refus = ev.type === 'arvorik:refuse';
  charger(CTX).then(() => {
    if (refus) MSG = {t: 'Refusé par le serveur : ' + x.erreur + ' La saisie reste sur le téléphone (« Cette appli »).', n: 'b'};
    else if (ev.type === 'arvorik:envoye') MSG = {t: 'La saisie gardée est partie.', n: 'o'};
    if (!APERCU && !CHANGE && !NOUVEL) dessiner();
  }).catch(() => {});
}
if (typeof document !== 'undefined' && document.addEventListener) ['arvorik:envoye', 'arvorik:refuse', 'arvorik:abandon'].forEach(n => document.addEventListener(n, suivreFile));

/* ---------- démo : ration inventée, rien n'est enregistré ---------- */
const DEMO = (() => {
  const F = [['A901', 'Foin inventé', 'fourrage', 'Hangar', 80, 2], ['A902', 'Orge inventée', 'concentre', 'Silo 1', 90, 1.8], ['A903', 'Minéral inventé', 'mineral', 'Silo 2', 90, 0.9],
    ['A904', 'Herbe inventée', 'fourrage', 'Silo herbe', 25, 5], ['A905', 'Soja inventé', 'concentre', 'Silo 3', 90, 1.8],
    ['A906', 'Maïs du bas inventé', 'fourrage', 'Silo du bas', 35, 5.6], ['A907', 'Maïs du haut inventé', 'fourrage', 'Silo du haut', 40, 2.6]];
  let fiches, versions, corr;
  const init = () => {
    if (fiches) return;
    fiches = F.map(f => ({code: f[0], nom: f[1], categorie: f[2], emplacement: f[3], msDefaut: f[4], du: auj(), au: ''}));
    corr = {};
    versions = [{version: 1, du: auj(), motif: 'démo', auteur: 'Kevin', lignes: F.map((f, i) => ({ordre: i + 1, code: f[0], aliment: f[1], type_valeur: 'kg_ms_vache', valeur: f[5],
      max_brut_kg: f[0] === 'A906' ? 16 : '', compense_par: f[0] === 'A906' ? 'A907' : '', ou: 'melangeuse', role: ''}))}];
  };
  const al = () => { init(); return JSON.parse(JSON.stringify({date: auj(), aliments: fiches.map(f => {
    const c = corr[f.code] || {}, ms = f.msDefaut === '' || f.msDefaut === undefined ? null : f.msDefaut + (c.correction || 0) + (c.correctionJour || 0);
    return Object.assign({}, f, {ms: {ms, source: 'analyse', analyse: f.msDefaut, dateAnalyse: auj(), correction: c.correction || 0, correctionJour: c.correctionJour || 0}});
  })})); };
  const ref = () => {
    init();
    const active = versions.filter(v => v.du <= auj()).sort((a, b) => a.du.localeCompare(b.du) || a.version - b.version).pop() || null;
    return JSON.parse(JSON.stringify({active, historique: versions.slice().reverse(), source: 'appli', feuille: [], calcul: null}));
  };
  return {
    aliments: {
      etat: () => al(),
      ms: d => { init(); const c = corr[d.code] = corr[d.code] || {}; if (d.type === 'jour') c.correctionJour = d.correctionJour; else c.correction = d.correction; return al(); },
      ecrire: d => { init(); const f = {code: d.code, nom: d.nom, categorie: d.categorie, emplacement: d.emplacement, msDefaut: d.msDefaut, du: d.du, au: d.au};
        const i = fiches.findIndex(x => x.code === d.code); if (i < 0) fiches.push(Object.assign({msDefaut: ''}, JSON.parse(JSON.stringify(f)))); else Object.assign(fiches[i], JSON.parse(JSON.stringify(f))); return al(); }
    },
    rationref: {
      etat: () => ref(),
      essayer: () => ({}),
      enregistrer: d => { init(); versions.push({version: versions.length + 1, du: d.du, motif: d.motif, auteur: 'Kevin', lignes: d.lignes}); return ref(); }
    }
  };
})();
/* le socle cherche la démo d'une action sous le nom avant le point : « aliments » et « rationref » */
function brancherDemo(ctx) {
  if (!ctx.demo) return;
  Object.keys(DEMO).forEach(n => { const m = A.modules[n] = A.modules[n] || {}; if (!m.demo) m.demo = DEMO[n]; });
}

A.modules.ration = {
  titre: 'Ration',
  icone: (ANCIEN && ANCIEN.icone) || '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16"/><path d="M6 16l3-8 4 5 3-6 2 9"/></svg>',
  groupe: 'alim',
  roles: ['kevin', 'salarie', 'chauffeur'],
  enAttendant: 'la ration reste celle de la feuille mélangeuse.',
  tuile(ctx) { return estNutri(ctx) && ANCIEN ? ANCIEN.tuile(ctx) : {titre: 'Ration', sous: estKevin(ctx) ? 'ration, matière sèche, aliments' : 'ce qui a été distribué', etat: 'ok'}; },
  rendre,
  demo: (ANCIEN && ANCIEN.demo) || {},
  _test: Object.assign({}, ANCIEN && ANCIEN._test, {nombre})
};
})();
