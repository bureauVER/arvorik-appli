/* Appli Arvorik v0.5 – SOCLE.
   Charge les modules (config.js › modules), donne à chacun un « ctx » (contrat : docs/socle.md),
   gère les comptes et les rôles, les droits cochés par Kevin, les réglages, les messages,
   la file d'attente hors réseau (IndexedDB), les photos (ctx.photo, ctx.photoEtape), les images de comparaison,
   la lecture des chiffres (Tesseract.js chargé à la demande) et le mode démo.
   v0.4 : connexion par code reçu par mail (jeton d'appareil gardé sur ce téléphone, révocable par Kevin ; l'ancien lien
   personnel reste en secours), historique complet côté base (chaque écran ouvert est signalé : « qui a regardé quoi »).
   v0.5 : « Style A » (barre rouge en bas : Menu · Ma journée · gros « + » rond (nouvelle saisie) · Messages · Assistant (micro) ;
   tiroir à gauche, fixe sur ordinateur) ; accueil = « Ma journée » (module journee) ; ctx.alertesModules() (alertes(ctx) des modules),
   ctx.dicter() (dictée, Web Speech API), ctx.utilisateur.responsable (réglage equipe.responsables) ; semaine de test (acces.semaine_test).
   0.7.4 (Kevin, 02/01/2027, « beaucoup plus simple ») : barre du bas : Menu · Refus · « + » · Bovins · Assistant (sans le droit : l'ancien
   bouton, Ma journée ou Messages) ; pastille des messages non lus sur « Menu » ; Mélangeuse sans onglets ; La semaine rangée dans Ration ;
   « + » : cinq gros boutons, le reste derrière « Autres ».
   v0.5.8 (rapidité, demande de Kevin du 12/12/2026) : les derniers chiffres reçus s'affichent tout de suite (« chiffres d'il y a
   X min ») puis sont remplacés tout seuls par les chiffres frais ; écrans préparés d'avance ; écrans ouverts envoyés par paquets ;
   démarrage avec le profil déjà connu ; chrono dans « Cette appli ».
   v0.6.0 (santé v6, 20/12/2026) : propriété de module « ouvertPour(c) » (c = {utilisateur, prenom, role, reglage}) lue par voit()
   AVANT « Kevin voit tout » : un module qui la déclare est caché quand elle rend faux, pour Kevin aussi (mise en ligne en deux
   temps et retour arrière par le réglage sante.v6.ouvert_pour) ; lectures gardées : sante.v6_en_cours, troupeau.etat,
   sante_direction.etat (jamais sante.v6_paquet : il a son propre stockage, IndexedDB). Chaque écriture porte _cree (heure du geste)
   et _envoi (heure d'envoi), en millisecondes du téléphone : le serveur voit si elle a attendu dans la file (hors réseau).
   Règle : aucun prix dans le code. Chiffres gardés sur le téléphone (localStorage) : seulement les lectures de la liste LECTURES_GARDEES.
   Partie Kevin, ration et stocks (marges, coûts, prix) : gardés sur le téléphone de Kevin seulement (choix de Kevin du 12/12/2026),
   jamais sur ceux des salariés ni du nutritionniste (pour eux : en mémoire tant que l'appli est ouverte). */
(() => {
'use strict';
const CFG = self.ARVORIK_CONFIG || {};
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
A.integres = A.integres || {};

/* ---------- outils ---------- */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fr = (n, d = 0) => (n === null || n === undefined || n === '' || isNaN(Number(n))) ? '—' : Number(n).toLocaleString('fr-FR', {minimumFractionDigits: d, maximumFractionDigits: d});
const num = s => { if (typeof s === 'number') return isFinite(s) ? s : null; const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace('%', '').replace(',', '.')); return isNaN(v) ? null : v; };
const heure = (d = new Date()) => d.toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
const aujourdhui = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const uid = () => (self.crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g, '') : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
const attendre = ms => new Promise(r => setTimeout(r, ms));
const store = {get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} }};
const ROLES = {salarie: 'Salarié', responsable: 'Responsable d\'équipe', chauffeur: 'Chauffeur', kevin: 'Kevin (administrateur)', nutritionniste: 'Nutritionniste'};
const ROLES_DEFAUT = ['salarie', 'chauffeur', 'kevin'];   // un module sans « roles » : tout le monde sauf les nutritionnistes
const GROUPES = {alim: 'Alimentation', veaux: 'Veaux', sante: 'Santé', plus: 'Plus', kevin: 'Partie Kevin', journee: 'Ma journée'};
/* v0.5 : niveaux des listes à bord coloré (rouge urgent, orange en retard, jaune à faire, vert fait, bleu en cours) */
const NIVEAUX = {rouge: 'rouge', b: 'rouge', urgent: 'rouge', alerte: 'rouge', red: 'rouge', orange: 'orange', w: 'orange', retard: 'orange', en_retard: 'orange', attention: 'orange',
  jaune: 'jaune', a_faire: 'jaune', bleu: 'bleu', i: 'bleu', info: 'bleu', en_cours: 'bleu', vert: 'vert', o: 'vert', ok: 'vert', fait: 'vert'};
const niveauNorm = n => NIVEAUX[String(n || '').toLowerCase()] || 'jaune';
/* v0.5 : saisies proposées par le bouton « + » pour les modules qui ne déclarent pas « saisies » */
const SAISIES_DEFAUT = {
  refus: [{titre: 'Refus du matin', sous: 'tous les lots, avant la mélangeuse'}],
  melangeuse: [{titre: 'Mélangeuse', sous: 'chargements et pesées du jour'}],
  sante: [{titre: 'Vache ou veau malade', sous: 'Qu\'est-ce qui ne va pas ?', params: {nouveau: 1}}],
  veaux: [{titre: 'Veaux', sous: 'buvées, colostrum, veau malade'}],
  stocks: [{titre: 'Inventaire des aliments', sous: 'à la main, photo si tu veux', params: {onglet: 'inventaire'}}, {titre: 'Bon de livraison', sous: 'photo du bon', params: {onglet: 'bons'}}],
  gnr: [{titre: 'Plein de GNR', sous: 'carnet des pleins', params: {onglet: 'plein'}}],
  pharmacie: [{titre: 'Pharmacie', sous: 'stock des médicaments'}]
};
const LEGACY = ['jour', 'pesee', 'temps', 'question6h', 'validation', 'refus', 'tache'];   // actions v0.2, sans préfixe
const SOCLE_PREFIXES = ['socle', 'messages', 'photos', 'images', 'auth'];
const ICONES = {
  messages: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
  appli: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/></svg>',
  module: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/></svg>',
  photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6l2-3h4l2 3"/></svg>',
  journee: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="17" rx="2"/><path d="M8 2v4M16 2v4M8 12l2.5 2.5L16 9"/></svg>',
  /* v0.6.1 : « Nouvelle saisie » et « Assistant » en haut du menu fixe du PC */
  saisie: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  micro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'
};

/* ---------- mode démo, clé personnelle ---------- */
const url = new URL(location.href);
const demoParam = url.searchParams.get('demo');
const DEMO = !CFG.apiUrl || !!demoParam;
if (url.searchParams.get('cle')) { store.set('arvorik_cle', url.searchParams.get('cle')); url.searchParams.delete('cle'); history.replaceState(null, '', url.pathname + url.search + url.hash); }
/* v0.4 : jeton d'appareil (connexion par code mail) d'abord ; l'ancien lien personnel (?cle=) en secours */
const CLE = DEMO ? 'demo' : (store.get('arvorik_jeton') || store.get('arvorik_cle') || '');
const MODE_CONNEXION = DEMO ? 'démo' : store.get('arvorik_jeton') ? (store.get('arvorik_entree') || 'code mail') : store.get('arvorik_cle') ? 'ancien lien personnel' : '';
const BASE_APPLI = location.origin + location.pathname.replace(/index\.html$/, '');

/* ---------- état ---------- */
let U = {prenom: '', role: '', responsable: false};   // utilisateur (responsable : réglage equipe.responsables, v0.5)
let DROITS = {};                          // {module: true|false} cochés par Kevin pour cet utilisateur
let REGLAGES = {};                        // {cle: valeur (texte)}
let PERSONNES = [];                       // [{prenom, role}]
let MSG = {liste: [], nonLus: 0};
let API_VERSION = '';
let ROLES_JOUR = null;                    // rôles du jour lus dans le planning de Kevin (socle.demarrer › rolesDuJour), ou null
const REGISTRE = {};                      // réglages connus : {cle: {defaut, titre, module}}
const STATUT = {};                        // statut de chargement des modules
let MODS = {};                            // modules utilisables (vrais modules + écrans intégrés non remplacés)
let ORDRE = [];
let nAttente = 0;                         // saisies qui attendent de partir
let AUTRES = [];                          // v0.6.5 : saisies d'autres personnes gardées sur ce téléphone : [{qui, n}] ; elles ne partent pas
let nRefus = 0;                           // v0.6.3 : saisies refusées par le serveur, gardées ici (« À corriger »)
const PARAMS = {};
const DERNIER = {};                       // dernier module ouvert par groupe

/* ---------- erreurs ---------- */
class ErreurReseau extends Error {}
class ErreurMemoire extends Error { constructor(m) { super(m); this.memoire = true; } }   // v0.6.3 : le téléphone ne peut plus rien garder
class ErreurApi extends Error { constructor(m, r) { super(m); this.reponse = r; } }
const occupee = e => /op[ée]ration est en cours|en cours, r[ée]essa/i.test(String(e && e.message));
/* v0.5 : l'appli peut être en ligne AVANT que Kevin recopie les nouveaux fichiers .gs (API encore v0.4).
   Une action que la base ne connaît pas (« Action inconnue ») n'est pas une panne : l'écran montre une carte
   « Cette partie attend la mise à jour du serveur (v0.5) » (jamais « Cet écran a un problème », pas d'erreur console),
   et l'action n'est plus redemandée jusqu'au prochain démarrage de l'appli. */
const ACTIONS_ABSENTES = new Set();
const actionAbsente = e => !!e && (!!(e.reponse && e.reponse.actionAbsente) || /Action inconnue/i.test(String(e.message || '')));
/* version lue dans config.js (jamais écrite en dur) */
const versionServeur = () => 'v' + (CFG.version || '');
const carteMajServeur = enAttendant => `<div class="card maj-serveur"><h3>Cette partie attend la mise à jour du serveur (${esc(versionServeur())})</h3>
  <p>En attendant : ${esc(enAttendant || 'utilise les autres écrans, ils marchent.')}</p>
  <p class="mut">Kevin recopie les nouveaux fichiers dans l'Apps Script de la base : ensuite, cet écran marchera tout seul.</p></div>`;

/* ---------- IndexedDB (file d'attente, images de comparaison) ---------- */
const IDB = (() => {
  let dbp = null;
  const ouvrir = () => dbp || (dbp = new Promise((res, rej) => {
    if (!self.indexedDB) return rej(new Error('IndexedDB absent'));
    const r = indexedDB.open('arvorik', 1);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('file')) db.createObjectStore('file', {keyPath: '_id'}); if (!db.objectStoreNames.contains('images')) db.createObjectStore('images'); };
    r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error); };
  }));
  /* v0.6.3 : mémoire qui ne répond plus : après le délai, on passe au secours au lieu d'attendre sans fin. « muet » retombe si elle se réveille. */
  let muet = false;
  const tx = (nom, mode, fn) => {
    if (muet) return Promise.reject(new Error('mémoire du téléphone muette'));
    const p = tx0(nom, mode, fn);
    p.then(() => { muet = false; }, () => {});
    return new Promise((res, rej) => {
      const t = setTimeout(() => { muet = true; rej(new Error('mémoire du téléphone muette')); }, mode === 'readonly' ? 8000 : 3000);
      p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
    });
  };
  const tx0 = async (nom, mode, fn) => { const db = await ouvrir(); return new Promise((res, rej) => {
    const t = db.transaction(nom, mode), req = fn(t.objectStore(nom)); let out;
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }); };
  return {
    muet: () => muet,
    tout: n => tx(n, 'readonly', s => s.getAll()),
    lire: (n, k) => tx(n, 'readonly', s => s.get(k)),
    ecrire: (n, v, k) => tx(n, 'readwrite', s => k === undefined ? s.put(v) : s.put(v, k)),
    suppr: (n, k) => tx(n, 'readwrite', s => s.delete(k))
  };
})();
const lsFile = () => { try { return JSON.parse(store.get('arvorik_file_v3') || '[]'); } catch (e) { return []; } };
/* v0.6.3 : rien ne se perd. Les deux mémoires (IndexedDB, secours localStorage) sont lues ensemble ; si aucune ne peut garder
   la saisie, ajouter() lève une erreur : l'écran ne dit jamais « gardé » à tort. it.refus = {message, quand} : refusée par le serveur. */
const fileAttente = {
  async lister() {
    let l = []; try { l = await IDB.tout('file'); } catch (e) {}
    const vus = new Set(l.map(x => x._id));
    return l.concat(lsFile().filter(x => !vus.has(x._id))).sort((a, b) => a.cree - b.cree);
  },
  async garder(it) {
    try { await IDB.ecrire('file', it); }
    catch (e) {
      try { localStorage.setItem('arvorik_file_v3', JSON.stringify(lsFile().filter(x => x._id !== it._id).concat(it))); }
      catch (x) { throw new ErreurMemoire('la mémoire du téléphone est pleine ou ne répond plus'); }
    }
  },
  async ajouter(it) { await fileAttente.garder(it); await majCompteur(); },
  async retirer(id) {
    try { await IDB.suppr('file', id); } catch (e) {}
    const f = lsFile(); if (f.some(x => x._id === id)) store.set('arvorik_file_v3', JSON.stringify(f.filter(x => x._id !== id)));
  }
};
/* v0.6.5 : une saisie ne part que sous le nom de la personne qui l'a faite. Celles des autres restent sur le téléphone, et l'écran le dit. */
const aMoi = it => !!U.prenom && nrmPrenom(it.qui) === nrmPrenom(U.prenom);
const nAutres = () => AUTRES.reduce((s, x) => s + x.n, 0);
function phraseAutres({qui, n}) {
  const s = n > 1, debut = `${n} saisie${s ? 's' : ''} `, attend = ` attend${s ? 'ent' : ''} : `, relit = `Kevin ${s ? 'les' : 'la'} relit.`;
  if (!qui) return debut + 'sans prénom' + attend + relit;
  const kevin = nrmPrenom(qui) === 'kevin' || PERSONNES.some(p => p.role === 'kevin' && nrmPrenom(p.prenom) === nrmPrenom(qui));
  return debut + (/^[aeiouyàâéèêëîïôöûü]/i.test(qui) ? 'd\'' : 'de ') + qui + attend + qui + ' doit se reconnecter sur ce téléphone' + (kevin ? '.' : ', ou ' + relit);
}
async function majCompteur() {
  const l = await fileAttente.lister(), miennes = l.filter(aMoi);
  nRefus = miennes.filter(x => x.refus).length; nAttente = miennes.length - nRefus;
  AUTRES = [];
  l.filter(x => !aMoi(x)).forEach(x => { const a = AUTRES.find(y => nrmPrenom(y.qui) === nrmPrenom(x.qui)); if (a) a.n++; else AUTRES.push({qui: x.qui || '', n: 1}); });
  majBandeau(); if (vueCourante === 'appli') rendreFile(l);
  return nAttente;
}
/* v0.6.3 : petit coffre d'un module (ex. la photo d'une pesée pas encore validée) : survit à un rechargement de la page */
const coffrePour = nom => { const k = c => 'coffre:' + nom + ':' + c; return {ecrire: (c, v) => IDB.ecrire('images', v, k(c)), lire: c => IDB.lire('images', k(c)), effacer: c => IDB.suppr('images', k(c))}; };
/* saisies v0.2 restées dans localStorage : reprises dans la nouvelle file */
async function reprendreFileV02() {
  let f; try { f = JSON.parse(store.get('arvorik_file') || '[]'); } catch (e) { f = []; }
  if (!f.length) return;
  for (const x of f) { const id = uid(); await fileAttente.ajouter({_id: id, action: x.action, donnees: {...x.d, _id: id, _ecriture: true}, cree: Date.now(), qui: '', module: 'v0.2'}); }
  store.del('arvorik_file');
}

/* ---------- échanges avec l'API ---------- */
/* la clé part dans « _cle » ; « cle » aussi (API v0.2) sauf si le module a son propre champ « cle » */
function corps(action, donnees) {
  const b = {...donnees, _cle: CLE, action}; if (!('cle' in donnees)) b.cle = CLE;
  if (donnees._ecriture) b._envoi = Date.now();          // v0.6.0 : heure d'envoi (avec _cree : temps passé dans la file, même horloge)
  return b;
}
async function transport(action, donnees = {}) {
  if (ACTIONS_ABSENTES.has(action)) throw new ErreurApi('Action inconnue : ' + action + ' (serveur pas encore à jour)', {ok: false, actionAbsente: true});
  if (DEMO) { await attendre(80); return demoRepondre(action, donnees); }
  const ctrl = self.AbortController ? new AbortController() : null, t = setTimeout(() => ctrl && ctrl.abort(), action === 'melangeuse.pouls' ? 30000 : 60000);
  let r; const t0 = performance.now(), b = corps(action, donnees), vus = VUS.length && !AUTH_SANS_VUS.test(action) ? VUS.splice(0, 60) : null;
  if (vus) { b._vus = vus; vusGarder(); }
  try { r = await fetch(CFG.apiUrl, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(b), signal: ctrl ? ctrl.signal : undefined}); }
  catch (e) { if (vus) { VUS.unshift(...vus); vusGarder(); } noterChrono(action, performance.now() - t0, 'pas de réseau'); throw new ErreurReseau('Pas de réseau'); }
  finally { clearTimeout(t); }
  noterChrono(action, performance.now() - t0, 'serveur');
  let j; try { j = await r.json(); } catch (e) { throw new ErreurReseau('Réponse illisible du serveur'); }
  if (j && j.version) API_VERSION = j.version;
  if (!j || !j.ok) {
    if (j && j.reconnecter && U.prenom) deconnecter(j.erreur);      // appareil retiré par Kevin, ou ancien lien coupé
    if (j && /^Action inconnue/i.test(String(j.erreur || ''))) { ACTIONS_ABSENTES.add(action); j.actionAbsente = true; }
    throw new ErreurApi((j && j.erreur) || 'Erreur inconnue', j);
  }
  return j;
}
function deconnecter(msg) {
  store.del('arvorik_ration'); RATION.qui = ''; RATION.coupe = false;
  store.del('arvorik_jeton'); store.del('arvorik_entree'); store.del('arvorik_cle'); store.del('arvorik_profil');
  cacheNettoyer(true); MEMO.clear(); store.del('arvorik_prechargement');   // v0.5.8 : plus aucun chiffre gardé sur ce téléphone
  /* v0.6.5 : chiffres gardés par les modules eux-mêmes, et clé de la Partie Kevin (la base la redonne à Kevin) */
  ['gnr_cache', 'stocks_etat', 'sante_base', 'sante_jour', 'sante_alertes', 'pharmacie_etat', 'pharmacie_alertes', 'repro_donnees', 'repro_resume', 'jeton_partie_kevin'].forEach(k => store.del('arvorik_' + k));
  /* v0.6.0 : santé v6 : diagnostics en cours, soins gardés (localStorage arvorik_s6_…) et paquet (IndexedDB arvorik_sante6) effacés.
     Les saisies en attente d'envoi restent dans la file (rien n'est perdu). */
  try { const l = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('arvorik_s6_')) l.push(k); } l.forEach(k => localStorage.removeItem(k)); } catch (e) {}
  try { const P = A.sante6 && A.sante6.paquet; if (P && typeof P.effacer === 'function') Promise.resolve(P.effacer()).catch(() => {}); } catch (e) {}
  VUS.length = 0; vusGarder();             // v0.6.5 : écrans ouverts pas encore signalés : jamais notés au nom de la personne suivante
  U = {prenom: '', role: ''};
  ecranCle(msg);
}
function nomAction(action, nomModule) {
  action = String(action || '');
  if (action.includes('.') || !nomModule || LEGACY.includes(action)) return action;
  return nomModule + '.' + action;
}
/* api : lecture directe ; écriture (donnees._ecriture) envoyée, ou gardée dans la file si pas de réseau.
   donnees._file = true : toujours passer par la file (photos). */
async function api(action, donnees = {}, nomModule) {
  action = nomAction(action, nomModule);
  donnees = donnees || {};
  if (!donnees._ecriture) return lire(action, donnees, nomModule);
  apresEcriture();
  const id = donnees._id || uid();
  const d = {...donnees, _id: id, _ecriture: true, _qui: U.prenom, _cree: donnees._cree || Date.now()}; delete d._file;   // v0.6.0 : _cree = heure du geste
  const it = {_id: id, action, donnees: d, cree: Date.now(), qui: U.prenom, module: nomModule || ''};
  if (donnees._file || !navigator.onLine || nAttente > 0) {
    try { await fileAttente.ajouter(it); }
    catch (e) {
      /* v0.6.3 : rien ne peut être gardé ici : avec du réseau, la saisie part directement (même _id : jamais comptée deux fois) */
      if (!navigator.onLine) throw e;
      try { return await transport(action, d); } catch (x) { throw x instanceof ErreurReseau || occupee(x) ? e : x; }
    }
    viderFile(); refusEnregistres(action, d, false);
    return {ok: true, enAttente: true, _id: id};
  }
  try { const r = await transport(action, d); refusEnregistres(action, d, true); return r; }
  catch (e) {
    if (e instanceof ErreurReseau || occupee(e)) { await fileAttente.ajouter(it); refusEnregistres(action, d, false); return {ok: true, enAttente: true, _id: id}; }
    throw e;
  }
}
/* =====================================================================
   v0.5.8 – RAPIDITÉ
   ===================================================================== */
/* chrono : temps de chaque échange avec le serveur (affiché dans « Cette appli ») */
const CHRONO = {appels: [], ouverture: null};
function noterChrono(action, ms, source) {
  if (action === 'melangeuse.pouls') return;                           // il remplirait tout le chrono
  CHRONO.appels.unshift({action, ms: Math.round(ms), source, quand: Date.now()});
  if (CHRONO.appels.length > 40) CHRONO.appels.length = 40;
}
/* écrans ouverts (« qui a regardé quoi ») : gardés ici, envoyés avec le prochain appel (champ _vus), plus un seul appel par écran */
const AUTH_SANS_VUS = /^(auth\.|melangeuse\.pouls$)/;   // le pouls passe toutes les 12 s, hors journal : les écrans ouverts partent avec un autre appel
const VUS = (() => { try { const l = JSON.parse(store.get('arvorik_vus') || '[]'); return Array.isArray(l) ? l.slice(-200) : []; } catch (e) { return []; } })();
const vusGarder = () => store.set('arvorik_vus', JSON.stringify(VUS.slice(-200)));
/* au moment de quitter l'appli : les écrans ouverts partent tout de suite (sans attendre de réponse) */
addEventListener('pagehide', () => {
  if (DEMO || !CLE || !VUS.length || !navigator.sendBeacon || !CFG.apiUrl) return;
  try { if (navigator.sendBeacon(CFG.apiUrl, new Blob([JSON.stringify(corps('socle.messages', {_auto: true, _vus: VUS.slice(0, 60)}))], {type: 'text/plain;charset=utf-8'}))) { VUS.splice(0, 60); vusGarder(); } } catch (e) {}
});

/* lectures gardées : la dernière réponse s'affiche tout de suite, la nouvelle arrive derrière.
   Seulement ces lectures (aucune écriture, aucune photo, rien qui déclenche un travail côté serveur). */
const LECTURES_GARDEES = new Set(['jour', 'socle.messages', 'kpi.tuiles', 'kpi.serie', 'kpi.detail', 'journee.jour', 'refus.jour',
  'melangeuse.plan', 'melangeuse.vljour', 'ration.etat', 'sante.jour', 'sante.base', 'sante.signales', 'sante.alertes',
  'sante.a_revoir', 'sante.horizon', 'sante.efficacite', 'sante.rapport', 'sante.propositions', 'veaux.liste', 'veaux.niches', 'veaux.lait',
  'veaux.veau', 'stocks.etat', 'pharmacie.etat', 'pharmacie.alertes', 'pharmacie.consommation', 'repro.donnees', 'gnr.donnees', 'gnr.listes',
  'gnr.controle', 'rapports.liste', 'equipe.jour', 'equipe.a_valider', 'equipe.alertes', 'consignes.liste', 'consignes.alertes',
  /* v0.6.0 : santé v6 (affichage immédiat des soins à continuer, de la santé du troupeau et de la partie direction) */
  'sante.v6_en_cours', 'troupeau.etat', 'sante_direction.etat', 'auge.etat',
  /* v0.6.5 : écran « La semaine » (Kevin et responsables), relu sans réseau */
  'melangeuse.semaine', 'socle.urgents',
  /* refonte V2 : préparer, effectifs, lots, historique, bilan */
  'prepa.box', 'aliments.etat', 'rationref.etat', 'preparer.etat', 'effectifs.jour', 'lots.etat', 'historique.jour', 'bilan.semaine']);
/* chiffres sensibles (marges, coûts, prix) : sur le téléphone de Kevin seulement (choix de Kevin du 12/12/2026) */
const LECTURES_KEVIN = /^(kevin|ration|rationref|stocks)\./;
const FRAIS_MS = 20000;              // une réponse de moins de 20 s n'est pas redemandée
const MEMO = new Map();              // clé → {t, r} (mémoire de l'appli ouverte)
const EN_COURS = new Map();          // clé → promesse (même lecture demandée deux fois : un seul appel)
const PAR_MODULE = {};               // module → Set(clés lues), pour savoir quel écran redessiner
let frais = 0;                       // après une saisie, les lectures attendent le serveur pendant 20 s
const CACHE_PREFIXE = 'arvorik_c1_';
const cleLecture = (action, d) => action + '|' + JSON.stringify(Object.keys(d).filter(k => k[0] !== '_').sort().map(k => [k, d[k]]));
const peutGarderSurTelephone = action => !DEMO && U.role !== 'nutritionniste' && (!LECTURES_KEVIN.test(action) || U.role === 'kevin');
function cacheLire(cle, action) {
  const m = MEMO.get(cle); if (m) return m;
  if (!peutGarderSurTelephone(action)) return null;
  try { const x = JSON.parse(store.get(CACHE_PREFIXE + cle) || 'null'); if (x && x.qui === U.prenom && x.r) { MEMO.set(cle, {t: x.t, r: x.r}); return MEMO.get(cle); } } catch (e) {}
  return null;
}
function cacheEcrire(cle, action, r, debut) {
  const plan = cle === CLE_PLAN;
  if (plan && debut && debut < RATION.debut) return;                   // réponse partie avant celle déjà reçue : plus vieille, écartée
  const avant = plan ? cacheLire(cle, action) : null;
  const e = {t: Date.now(), r}; MEMO.set(cle, e);
  if (plan) { if (debut) RATION.debut = debut; setTimeout(() => planRecu(r, avant && avant.r), 0); }
  if (!peutGarderSurTelephone(action)) return;
  const txt = JSON.stringify({t: e.t, qui: U.prenom, r});
  if (txt.length > 400000) return;                                     // trop gros : mémoire seulement
  try { localStorage.setItem(CACHE_PREFIXE + cle, txt); }
  catch (x) { cacheNettoyer(); try { localStorage.setItem(CACHE_PREFIXE + cle, txt); } catch (y) {} }
}
/* place pleine : on retire les plus vieux chiffres gardés */
function cacheNettoyer(tout) {
  try {
    const l = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(CACHE_PREFIXE)) { let t = 0; try { t = JSON.parse(localStorage.getItem(k)).t || 0; } catch (e) {} l.push([k, t]); } }
    l.sort((a, b) => a[1] - b[1]).slice(0, tout ? l.length : Math.ceil(l.length / 2)).forEach(x => localStorage.removeItem(x[0]));
  } catch (e) {}
}
/* une saisie vient d'être faite : les chiffres gardés sont « à revoir » et les lectures des 20 s suivantes attendent le serveur */
function apresEcriture() {
  frais = Date.now() + FRAIS_MS;
  MEMO.forEach(e => { e.t = Math.min(e.t, Date.now() - 3600000); });
}
/* « 0.5.10 » vient après « 0.5.8 » (comparaison chiffre par chiffre) */
const versionAvant = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
const ageTexte = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'moins d\'une minute' : m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' j'; };
/* v0.6.5 : _frais (ms) = la réponse gardée ne suffit pas, il faut celle d'une demande partie après cet instant. Sinon : erreur (jamais un vieux chiffre) */
async function lire(action, donnees, nomModule) {
  const depuis = Number(donnees._frais) || 0; if ('_frais' in donnees) { donnees = {...donnees}; delete donnees._frais; }
  if (DEMO || !LECTURES_GARDEES.has(action) || ACTIONS_ABSENTES.has(action)) return transport(action, donnees);
  const cle = cleLecture(action, donnees);
  if (nomModule) (PAR_MODULE[nomModule] = PAR_MODULE[nomModule] || new Set()).add(cle);
  apprendre(nomModule, action, donnees);
  const c = cacheLire(cle, action), age = c ? Date.now() - c.t : Infinity;
  const reseau = () => {
    if (EN_COURS.has(cle)) return EN_COURS.get(cle);
    const debut = Date.now();
    const pr = transport(action, donnees).then(r => {
      const avant = c && JSON.stringify(c.r);
      cacheEcrire(cle, action, r, debut);
      if (c && cle !== CLE_PLAN && avant !== JSON.stringify(r)) chiffresFrais(cle);   // le plan : voir planRecu
      return r;
    }).finally(() => { EN_COURS.delete(cle); setTimeout(majAge, 0); });
    pr.debut = Date.now(); EN_COURS.set(cle, pr);
    return pr;
  };
  /* ration (contrat 0.7.3 § B) : à l'ouverture, un plan confirmé il y a plus de 5 min n'est pas montré tel quel : le pouls passe d'abord.
     Sans réponse au bout de 12 s : les derniers chiffres (confirmeLe() reste vieux : l'écran le dit). */
  if (!depuis && cle === CLE_PLAN && c && Date.now() > frais && navigator.onLine && droitRation() && Date.now() - (confirmeLe() || c.t) > VIEUX_MS) {
    let m; const ok = await Promise.race([actualiser(), new Promise(res => { m = setTimeout(() => res(false), ATTENTE_RATION_MS); })]);
    clearTimeout(m);
    const n = cacheLire(cle, action) || c;
    if (!ok || n !== c) return n.r;
  }
  if (depuis) { const v = EN_COURS.get(cle); if (v && v.debut < depuis) await v.catch(() => {}); return reseau(); }
  if (c && age < FRAIS_MS && Date.now() > frais) { noterChrono(action, 0, 'téléphone (frais)'); return c.r; }
  if (c && Date.now() > frais) {
    /* tout de suite : la réponse gardée ; derrière : la nouvelle (l'écran se met à jour tout seul) */
    noterChrono(action, 0, 'téléphone (il y a ' + ageTexte(age) + ')');
    if (cle !== CLE_PLAN || !droitRation()) vieuxChiffres(age);          // le plan : la ligne du haut le dit
    enFond(() => reseau().catch(e => { if (e && e.reponse && e.reponse.reconnecter) return; majAge(); }));
    return c.r;
  }
  try { return await reseau(); }
  catch (e) {
    if (c && e instanceof ErreurReseau) { if (cle !== CLE_PLAN || !droitRation()) vieuxChiffres(age, true); else { RATION.sansReseau = true; majRation(); } return c.r; }   // pas de réseau : les derniers chiffres connus
    throw e;
  }
}
/* lectures en fond : 2 à la fois au plus, pour ne pas encombrer le serveur (et ralentir le geste en cours) */
const FILE_FOND = []; let nFond = 0;
function enFond(f) { FILE_FOND.push(f); fondSuivant(); }
function fondSuivant() {
  while (nFond < 2 && FILE_FOND.length) { const f = FILE_FOND.shift(); nFond++; Promise.resolve().then(f).catch(() => {}).finally(() => { nFond--; fondSuivant(); }); }
}
/* « Chiffres d'il y a X min » : petite ligne sous l'en-tête tant que les chiffres frais ne sont pas arrivés */
let AGE_AFFICHE = 0, sansReseau = false;
function vieuxChiffres(age, horsLigne) {
  if (age < 60000 && !horsLigne) return;
  AGE_AFFICHE = Math.max(AGE_AFFICHE, age); sansReseau = sansReseau || !!horsLigne; majAge();
}
function majAge() {
  let z = $('#bCache');
  if (!z) { const b = $('#bandeau'); if (!b) return; z = document.createElement('div'); z.id = 'bCache'; b.appendChild(z); }
  const enCours = EN_COURS.size > 0 || FILE_FOND.length > 0 || nFond > 0;
  if (!AGE_AFFICHE || (!enCours && !sansReseau)) { z.innerHTML = ''; return; }
  z.innerHTML = `<div class="cache-age" role="status">${sansReseau || !navigator.onLine ? 'Pas de réseau · ' : ''}Chiffres d'il y a ${esc(ageTexte(AGE_AFFICHE))}${enCours && navigator.onLine ? ' · mise à jour…' : ''}</div>`;
}
function ageRemettre() { AGE_AFFICHE = 0; sansReseau = false; majAge(); }
/* des chiffres frais sont arrivés : l'écran affiché se redessine tout seul, sauf si la personne a déjà touché à l'écran
   (formulaire commencé, détail ouvert…) : alors un bouton « Actualiser » le propose */
let INTERAGI = false, minuterieFrais = null, clesFraiches = new Set();
['click', 'input', 'change', 'keydown'].forEach(t => document.addEventListener(t, e => { if (e.target && e.target.closest && e.target.closest('#vues')) INTERAGI = true; }, true));
function chiffresFrais(cle) {
  clesFraiches.add(cle);
  clearTimeout(minuterieFrais);
  minuterieFrais = setTimeout(() => {
    const cles = clesFraiches; clesFraiches = new Set();
    const concerne = n => n && PAR_MODULE[n] && [...cles].some(k => PAR_MODULE[n].has(k));
    let cible = null;
    if (vueCourante === 'module' && concerne(moduleCourant)) cible = 'module';
    else if (vueCourante === 'accueil' && Object.keys(PAR_MODULE).some(n => concerne(n) && (MODS[n] && (MODS[n].accueil || typeof MODS[n].tuile === 'function')))) cible = 'accueil';
    if (cible === 'module' && surMelangeuse() && melOccupee()) return;   // chargement ou saisie en cours : ni redessin ni bouton
    if (cible && !INTERAGI) { redessiner(cible); return; }
    if (cible) {
      const z = $('#bCache'); if (!z) return;
      z.innerHTML = `<div class="cache-age frais" role="status"><span>Nouveaux chiffres arrivés.</span><button type="button" id="bActualiser">Actualiser</button></div>`;
      $('#bActualiser').addEventListener('click', () => { z.innerHTML = ''; redessiner(vueCourante === 'module' ? 'module' : 'accueil'); });
    } else majAge();
  }, 300);
}
function redessiner(cible) {
  const y = scrollY;
  ageRemettre(); INTERAGI = false;
  const fin = () => requestAnimationFrame(() => scrollTo(0, y));
  if (cible === 'module' && moduleCourant) rendreModule(moduleCourant, true).then(fin);
  else if (cible === 'accueil') rendreAccueil().then(fin);
}
/* =====================================================================
   RATION À JOUR (contrat 0.7.3 § B) : pouls, ligne du haut, redessin de l'écran Mélangeuse
   ===================================================================== */
const CLE_PLAN = cleLecture('melangeuse.plan', {});
const POULS_MEL_MS = 12000, POULS_AILLEURS_MS = 45000, ANCIEN_MS = 60000, RELIRE_MS = 10 * 60000, VIEUX_MS = 5 * 60000, ATTENTE_RATION_MS = 12000;
/* t : dernière confirmation du serveur ; lu : dernier plan complet reçu ; vu : code du plan affiché. Gardés pour la réouverture. */
const RATION = {qui: '', t: 0, lu: 0, vu: '', debut: 0, essai: 0, enCours: null, coupe: false, sansReseau: false, redire: false, message: false, toucher: false};
function rationEtat() {
  if (RATION.qui !== U.prenom) {
    let x = null; try { x = JSON.parse(store.get('arvorik_ration') || 'null'); } catch (e) {}
    const moi = x && x.qui === U.prenom && !DEMO ? x : {};
    Object.assign(RATION, {qui: U.prenom, t: moi.t || 0, lu: moi.lu || 0, vu: moi.vu || '', debut: 0, sansReseau: false, redire: false, message: false});
  }
  return RATION;
}
const rationGarder = () => { if (!DEMO && U.prenom) store.set('arvorik_ration', JSON.stringify({qui: U.prenom, t: RATION.t, lu: RATION.lu, vu: RATION.vu})); };
const droitRation = () => !!(U.prenom && MODS.melangeuse && voit('melangeuse'));
const planGarde = () => cacheLire(CLE_PLAN, 'melangeuse.plan');
const ECRANS_MEL = ['melangeuse', 'preparer', 'prepa'];   // la ration y est redemandée toutes les 12 s (Préparer compris, même seul dans le menu)
const surMelangeuse = () => vueCourante === 'module' && ECRANS_MEL.includes(moduleCourant);
const poulsAbsent = () => RATION.coupe || ACTIONS_ABSENTES.has('melangeuse.pouls');
const nuit = () => { const h = new Date().getHours(); return h >= 22 || h < 5; };
const confirmeLe = () => droitRation() ? rationEtat().t : 0;
/* chargement en cours ou saisie commencée (le module le dit par occupe() ; sans cette fonction : non), ou un champ en cours de frappe */
function melOccupee() {
  try { const m = MODS.melangeuse; if (m && typeof m.occupe === 'function' && m.occupe()) return true; } catch (e) { console.warn('Mélangeuse occupée ?', e); }
  const a = document.activeElement;
  return !!(a && surMelangeuse() && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('#v-module'));
}
/* « 8 h 35 » ; un autre jour : « 01/01 à 8 h 35 » */
function heureRation(t) {
  const d = new Date(t), h = d.getHours() + ' h ' + String(d.getMinutes()).padStart(2, '0');
  return d.toDateString() === new Date().toDateString() ? h : d.toLocaleDateString('fr-FR', {day: '2-digit', month: '2-digit'}) + ' à ' + h;
}
function majRation() {
  const z = $('#bRation'); if (!z) return;
  if (!droitRation()) { z.classList.add('hide'); return; }
  const R = rationEtat(), c = planGarde(), code = String((c && c.r && c.r.code) || '');
  /* le code montré est celui des kilos à l'écran : il ne bouge pas pendant un chargement, ni avant le redessin */
  if (!c) R.vu = '';
  else if ((!R.redire && !melOccupee()) || !R.vu) { if (R.vu !== code) { R.vu = code; rationGarder(); } }
  if (!R.t) { z.classList.add('hide'); return; }
  const m = Math.floor((Date.now() - R.t) / 60000), fin = R.vu ? ' · code ' + R.vu : '';
  const txt = R.toucher ? 'je vérifie…' + fin
    : !navigator.onLine || R.sansReseau ? 'pas de réseau · chiffres de ' + heureRation(R.t) + fin
    : 'actualisé ' + (m < 1 ? 'à l\'instant' : 'il y a ' + (m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h' : Math.floor(m / 1440) + ' j')) + fin;
  /* chaque morceau reste entier : si la place manque, le retour à la ligne se fait entre deux */
  const html = txt.split(' · ').map(x => `<span>${esc(x)}</span>`).join(' · ');
  if (z.innerHTML !== html) z.innerHTML = html;
  z.classList.remove('hide');
}
/* les kilos des tournées présentes des deux côtés ont-ils changé ? (serveur sans code) */
function kilosChanges(a, b) {
  const k = p => { const o = {}; (p.tournees || []).forEach(t => { const l = (t.lignes || []).map(x => x.code + ':' + x.cible); if (l.length) o[t.id] = l.join('|'); }); return o; };
  const x = k(a), y = k(b);
  return Object.keys(x).some(id => y[id] !== undefined && y[id] !== x[id]);
}
/* un plan vient d'arriver du serveur (pouls, lecture de l'écran, préparation en fond) */
function planRecu(r, avant) {
  if (!r || !r.tournees || !U.prenom) return;
  const R = rationEtat();
  R.t = R.lu = Date.now(); R.sansReseau = false; rationGarder();
  const sansHeure = p => JSON.stringify({...p, heure: 0, ok: 0, version: 0});
  const codeChange = !!avant && (r.code && avant.code ? r.code !== avant.code : kilosChanges(avant, r)) && r.date === avant.date;
  const change = !avant || sansHeure(avant) !== sansHeure(r);
  if (!avant || codeChange) document.dispatchEvent(new CustomEvent('arvorik:ration', {detail: {code: r.code || '', plan: r}}));
  if (codeChange && surMelangeuse()) R.redire = R.message = true;        // ration changée : même si la personne a touché l'écran
  else if (avant && change) chiffresFrais(CLE_PLAN);                     // le reste (auge, mélangeuse faite) : règle de toujours
  appliquerRation();
}
/* l'écran Mélangeuse se redessine tout seul ; jamais pendant un chargement ou une saisie */
function appliquerRation() {
  if (RATION.redire && !surMelangeuse()) { RATION.redire = RATION.message = false; }
  if (RATION.redire && !melOccupee()) {
    const dire = RATION.message; RATION.redire = RATION.message = false;
    clearTimeout(minuterieFrais); clesFraiches = new Set();             // un seul redessin
    redessiner('module');
    if (dire) bandeau('La ration vient de changer.', 'i');
  }
  majRation();
}
async function relirePlan() {
  if (EN_COURS.has(CLE_PLAN)) return EN_COURS.get(CLE_PLAN);
  const debut = Date.now();
  const pr = transport('melangeuse.plan', {}).then(r => { cacheEcrire(CLE_PLAN, 'melangeuse.plan', r, debut); return r; })
    .finally(() => { EN_COURS.delete(CLE_PLAN); });
  pr.debut = debut; EN_COURS.set(CLE_PLAN, pr);
  return pr;
}
/* demande au serveur si la ration est à jour. Une seule demande à la fois. Rend vrai si le serveur a confirmé ; ne lève jamais d'erreur. */
function actualiser(tout) {
  if (RATION.enCours) return RATION.enCours;
  if (!droitRation() || (!DEMO && !navigator.onLine)) { majRation(); return Promise.resolve(false); }
  const R = rationEtat(); R.essai = Date.now();
  R.enCours = (async () => {
    try {
      /* la nuit (22 h à 5 h) : pas de pouls ; une demande de la personne relit le plan */
      if (!DEMO && !poulsAbsent() && !nuit()) {
        const c = planGarde(), debut = Date.now();
        let r = null;
        try { r = await transport('melangeuse.pouls', {code: String((c && c.r && c.r.code) || '')}); }
        catch (e) {
          if (actionAbsente(e)) {}                                       // serveur d'avant : on relit le plan à la place
          else if (/pas accès|pas le droit|Réservé|Pas autorisé/i.test(e.message)) R.coupe = true;
          else throw e;
        }
        if (r && r.plan && r.plan.tournees) {
          cacheEcrire(CLE_PLAN, 'melangeuse.plan', {ok: true, ...r.plan, code: r.plan.code || r.code}, debut);
          await attendre(0);                                           // planRecu est passé
          return true;
        }
        if (r && r.pareil && c) {
          R.t = Date.now(); R.sansReseau = false; rationGarder();
          /* l'auge et les mélangeuses faites bougent sans changer le code */
          if (tout || Date.now() - R.lu > RELIRE_MS) enFond(() => relirePlan());
          return true;
        }
      }
      await relirePlan(); await attendre(0);
      return true;
    } catch (e) {
      if (e instanceof ErreurReseau) R.sansReseau = true;
      return false;
    } finally { R.enCours = null; majRation(); }
  })();
  return R.enCours;
}
/* toutes les secondes : l'âge de la ligne, un redessin en attente, et le pouls quand son heure est venue */
function tic() {
  if (document.hidden || !U.prenom) return;
  appliquerRation();
  if (DEMO || !navigator.onLine || nuit() || !droitRation()) return;
  const delai = poulsAbsent() ? (surMelangeuse() ? ANCIEN_MS : 0) : surMelangeuse() ? POULS_MEL_MS : POULS_AILLEURS_MS;
  if (delai && Date.now() - RATION.essai >= delai) actualiser();
}
setInterval(tic, 1000);
/* à l'ouverture de l'appli : le pouls part AVANT les autres lectures */
function rationDemarrer() {
  if (DEMO || !droitRation()) return;
  rationEtat();
  if (planGarde() && !nuit()) actualiser(); else RATION.essai = Date.now() - POULS_MEL_MS + 5000;
  majRation();
}
function rationRetour() {
  if (document.hidden || !U.prenom || DEMO || !navigator.onLine || !droitRation()) { majRation(); return; }
  const vieux = Date.now() - rationEtat().t > VIEUX_MS;
  if (!nuit() || (vieux && surMelangeuse())) actualiser();
  /* sur iPhone l'appli revient où elle était : de vieux kilos ne restent pas à l'écran (le redessin attend le pouls) */
  if (vieux && moduleCourant === 'melangeuse' && vueCourante === 'module' && !melOccupee() && planGarde()) redessiner('module');
}
document.addEventListener('visibilitychange', rationRetour);
addEventListener('online', () => { RATION.sansReseau = false; rationRetour(); });
addEventListener('offline', majRation);
$('#bRation') && $('#bRation').addEventListener('click', async () => {
  if (!navigator.onLine && !DEMO) { bandeau('Pas de réseau : ces chiffres datent de ' + heureRation(RATION.t) + '.', 'w'); return; }
  RATION.toucher = true; majRation();
  const ok = await actualiser(true);
  RATION.toucher = false; majRation();
  if (!ok) bandeau('Pas pu actualiser. Réessaie dans un instant.', 'w');
});
/* ctx.ration, pour les modules */
const rationCtx = {
  code: () => { majRation(); return droitRation() ? RATION.vu : ''; },
  confirmeLe,
  actualiser: () => actualiser(true),
  ecouter: f => { const g = e => f(e.detail); document.addEventListener('arvorik:ration', g); return () => document.removeEventListener('arvorik:ration', g); }
};

/* écrans préparés d'avance : l'appli retient les lectures de chaque écran (jamais leurs chiffres ici) et,
   à l'ouverture, les relance en fond pour les écrans de la personne → le premier clic s'affiche tout de suite */
const APPRIS = (() => { try { return JSON.parse(store.get('arvorik_prechargement') || '{}') || {}; } catch (e) { return {}; } })();
/* « sante.choix » n'est plus appelé par le téléphone : à l'ouverture, on efface ce qui en restait (ancien choix gardé par la santé v0.5,
   dernière réponse gardée ici, préchargement retenu), pour qu'un vieux choix ne s'affiche plus comme validé par le vétérinaire */
(() => {
  store.del('arvorik_sante_choix');
  try { const l = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(CACHE_PREFIXE + 'sante.choix|')) l.push(k); } l.forEach(k => store.del(k)); } catch (e) {}
  let change = false;
  Object.keys(APPRIS).forEach(n => { const l = APPRIS[n]; if (!Array.isArray(l)) return; const r = l.filter(x => !x || x.a !== 'sante.choix'); if (r.length !== l.length) { APPRIS[n] = r; change = true; } });
  if (change) store.set('arvorik_prechargement', JSON.stringify(APPRIS));
})();
function apprendre(n, action, donnees) {
  if (!n) return;
  const d = {}; Object.keys(donnees).forEach(k => { if (k[0] !== '_' && (typeof donnees[k] !== 'object' || donnees[k] === null)) d[k] = donnees[k]; });
  const l = APPRIS[n] = APPRIS[n] || [], cle = cleLecture(action, d);
  if (l.some(x => cleLecture(x.a, x.d) === cle)) return;
  l.push({a: action, d}); if (l.length > 6) l.shift();
  store.set('arvorik_prechargement', JSON.stringify(APPRIS));
}
function preparerEcrans() {
  if (DEMO || !navigator.onLine || (navigator.connection && navigator.connection.saveData)) return;
  visibles().forEach(n => (APPRIS[n] || []).forEach(x => {
    if (!LECTURES_GARDEES.has(x.a) || ACTIONS_ABSENTES.has(x.a)) return;
    const cle = cleLecture(x.a, x.d), c = cacheLire(cle, x.a);
    if (c && Date.now() - c.t < 5 * 60000) return;                   // déjà récent
    enFond(() => { const debut = Date.now(); return transport(x.a, x.d).then(r => { cacheEcrire(cle, x.a, r, debut); }).catch(() => {}); });
  }));
}

let vidage = false, revider = false;
async function viderFile() {
  if (!CLE || !U.prenom || !navigator.onLine) return;
  if (vidage) { revider = true; return; }                      // une saisie ajoutée pendant l'envoi part juste après
  vidage = true;
  try { do { revider = false; } while (await envoyerFile() && revider); }
  finally { vidage = false; await majCompteur(); }
}
/* envoie ce qui attend ; faux s'il faut s'arrêter là (pas de réseau, serveur occupé, accès coupé) */
async function envoyerFile() {
  for (const it of await fileAttente.lister()) {
    if (it.refus) continue;                                    // « À corriger » : attend la personne, ne bloque pas les autres
    if (!aMoi(it)) continue;                                   // v0.6.5 : saisie d'une autre personne : elle attend son auteur
    try {
      const r = await transport(it.action, {...it.donnees, _qui: it.qui});
      await fileAttente.retirer(it._id); refusEnregistres(it.action, it.donnees, true);
      document.dispatchEvent(new CustomEvent('arvorik:envoye', {detail: {action: it.action, _id: it._id, reponse: r}}));
    } catch (e) {
      if (e instanceof ErreurReseau || occupee(e) || (e.reponse && (e.reponse.semaineTest || e.reponse.reconnecter))) return false;   // on réessaiera plus tard : gardée
      if (actionAbsente(e)) continue;                          // serveur pas encore à jour : la saisie reste sur le téléphone
      /* v0.6.3 : refusée par le serveur : JAMAIS supprimée ici. Elle reste, marquée « À corriger » (écran « Cette appli »). */
      try { await fileAttente.garder({...it, refus: {message: e.message, quand: Date.now()}}); } catch (x) { console.warn(x); }
      bandeau('À corriger : ' + libelleSaisie(it) + '. Le serveur a répondu : ' + e.message + ' Rien n\'est perdu : la saisie est gardée sur le téléphone.', 'w');
      document.dispatchEvent(new CustomEvent('arvorik:refuse', {detail: {action: it.action, _id: it._id, erreur: e.message}}));
    }
  }
  return true;
}
/* « Pesée : maïs · 777 kg » (le module peut décrire sa saisie : decrireSaisie(action, donnees)) */
function libelleSaisie(it) {
  const n = String(it.action || '').split('.')[0], m = MODS[n] || A.modules[n];
  try { const t = m && typeof m.decrireSaisie === 'function' && m.decrireSaisie(it.action, it.donnees || {}); if (t) return String(t); } catch (e) {}
  if (it.action === 'messages.envoyer') return 'Message';
  return m && m.titre ? m.titre + ' (' + it.action.split('.').slice(1).join('.') + ')' : String(it.action || 'Saisie');
}
async function reessayerSaisie(id) {
  const it = (await fileAttente.lister()).find(x => x._id === id); if (!it || !aMoi(it)) return;
  const x = {...it}; delete x.refus;
  await fileAttente.garder(x); await majCompteur();
  document.dispatchEvent(new CustomEvent('arvorik:reessai', {detail: {action: it.action, _id: id}}));
  await viderFile();
}
async function abandonnerSaisie(id) {
  const it = (await fileAttente.lister()).find(x => x._id === id); if (!it || !aMoi(it)) return;
  if (!confirm(libelleSaisie(it) + ' : effacer cette saisie du téléphone ? Elle n\'ira jamais dans la base.')) return;
  await fileAttente.retirer(id); await majCompteur();
  document.dispatchEvent(new CustomEvent('arvorik:abandon', {detail: {action: it.action, _id: id}}));
}
addEventListener('online', () => { majBandeau(); viderFile(); });
addEventListener('offline', majBandeau);
setInterval(viderFile, 30000);

/* ---------- réglages ---------- */
function declarerReglage(cle, defaut, titre, module, defautTexte) {
  if (!REGISTRE[cle]) REGISTRE[cle] = {defaut, titre: titre || '', module: module || cle.split('.')[0], defautTexte: defautTexte || ''};
  else { if (titre && !REGISTRE[cle].titre) REGISTRE[cle].titre = titre; if (defautTexte && !REGISTRE[cle].defautTexte) REGISTRE[cle].defautTexte = defautTexte; }
}
function convertir(v, defaut) {
  if (v === undefined || v === null || v === '') return defaut;
  if (typeof defaut === 'number') { const n = num(v); return n === null ? defaut : n; }
  if (typeof defaut === 'boolean') return typeof v === 'boolean' ? v : /^(oui|vrai|true|1|x)$/i.test(String(v).trim());
  if (Array.isArray(defaut)) { if (Array.isArray(v)) return v; try { const j = JSON.parse(v); if (Array.isArray(j)) return j; } catch (e) {} return String(v).split(/\s*;\s*/).filter(Boolean); }
  if (defaut && typeof defaut === 'object') { if (typeof v === 'object') return v; try { return JSON.parse(v); } catch (e) { return defaut; } }
  return String(v);
}
function reglage(cle, defaut, nomModule) {
  cle = String(cle);
  if (!cle.includes('.') && nomModule) cle = nomModule + '.' + cle;
  declarerReglage(cle, defaut, '', nomModule);
  return convertir(REGLAGES[cle], defaut);
}
/* ctx.reglageEcrire(cle, valeur) : Kevin seul (sinon erreur) ; même règle de préfixe que ctx.reglage */
async function reglageEcrire(cle, valeur, nomModule) {
  if (U.role !== 'kevin') throw new Error('Seul Kevin change les réglages.');
  cle = String(cle); if (!cle.includes('.') && nomModule) cle = nomModule + '.' + cle;
  const v = texteReglage(valeur), reg = REGISTRE[cle] || {};
  const r = await api('socle.reglage_ecrire', {cle, valeur: v, description: reg.titre || '', module: reg.module || cle.split('.')[0], _ecriture: true});
  REGLAGES[cle] = v;
  return r;
}
const texteReglage = v => v === undefined || v === null ? '' : (Array.isArray(v) ? v.join(' ; ') : (typeof v === 'object' ? JSON.stringify(v) : (typeof v === 'boolean' ? (v ? 'oui' : 'non') : String(v))));
/* réglages du socle (valeurs « (proposé) » du formulaire de Kevin) */
declarerReglage('photos.mode', 'presque', 'Photo à chaque étape : « presque » (raison si pas de photo), « oui » (obligatoire), « non » (facultative)', 'photos');
declarerReglage('photos.raisons', ['Appareil en panne', 'Animal dangereux', 'Urgence', 'Autre'], 'Raisons possibles quand on continue sans photo (séparées par ;)', 'photos');
declarerReglage('photos.lire_chiffre', true, 'Lire automatiquement le chiffre sur la photo (thermomètre, BHB, compteurs, pesée)', 'photos');
declarerReglage('photos.dossier', 'Arvorik – photos appli', 'Nom du dossier Drive où vont les photos des salariés', 'photos');
declarerReglage('images.bovin_malade_autorise', false, 'Images du livre « Le bovin malade » : les montrer (oui seulement après l\'accord écrit de l\'éditeur)', 'images');
declarerReglage('images.taille_max_ko', 300, 'Images de comparaison : taille maximale envoyée telle quelle (au-delà : miniature)', 'images');
declarerReglage('messages.chauffeur_du_jour', '', 'Chauffeur du jour (prénom) : reçoit les messages « au chauffeur »', 'messages');
declarerReglage('acces.ancien_lien', true, 'Anciens liens personnels (?cle=) : « oui » = ils marchent encore (transition), « non » = coupés, connexion par code seulement (Kevin ou mail)', 'acces');
declarerReglage('acces.semaine_test', ['Kevin', 'Xavier'], 'Semaine de test : prénoms qui peuvent ouvrir l\'appli (séparés par ;). « non » ou « tous » = tout le monde. Kevin passe toujours', 'acces');
declarerReglage('equipe.responsables', ['Xavier'], 'Responsables (chef d\'équipe) : valident les saisies « à valider », voient l\'écran Équipe, reçoivent les tâches reportées (séparés par ;)', 'equipe');
declarerReglage('accueil.carte_prete', false, 'Accueil : montrer la carte « Ta mélangeuse est prête » au chauffeur (oui / non)', 'accueil');
declarerReglage('journal.archive_lignes', 20000, 'Historique : au-delà de ce nombre de lignes, les mois finis sont rangés dans un classeur par mois (rien n\'est effacé)', 'journal');

/* ---------- droits ---------- */
/* v0.5 : rôle « responsable » (chef d'équipe, si Kevin le choisit dans Personnes) = un salarié pour les écrans */
const roleDans = (roles, role) => roles.includes(role) || (role === 'responsable' && roles.includes('salarie'));
function roleVoit(mod) { return roleDans(Array.isArray(mod.roles) && mod.roles.length ? mod.roles : ROLES_DEFAUT, U.role); }
/* Groupe « kevin » (chiffres de la Partie Kevin) : Kevin toujours ; JAMAIS un salarié ni un chauffeur, même coché ;
   un nutritionniste seulement si le module l'autorise (roles) ET que Kevin l'a coché pour lui. */
const DROIT_DE = {bouses: 'melangeuse', matiere: 'melangeuse'};   // 0.7.4 : écrans qui se servent des actions de la mélangeuse
function voit(nom, u = U, droits = DROITS) {
  const mod = MODS[nom]; if (!mod) return false;
  if (DROIT_DE[nom] && !voit(DROIT_DE[nom], u, droits)) return false;   // sans la Mélangeuse : ni Bouses ni Matière sèche
  if (typeof mod.ouvertPour === 'function' && !ouvertPour(mod, nom, u)) return false;   // v0.6.0 : fermé pour cette personne, Kevin compris
  if (u.role === 'kevin') return true;
  const roles = Array.isArray(mod.roles) && mod.roles.length ? mod.roles : ROLES_DEFAUT;
  if (mod.groupe === 'kevin') return u.role === 'nutritionniste' && roles.includes('nutritionniste') && droits[nom] === true;
  const d = droits[nom];
  if (d === true || d === false) return d;
  if (mod.responsables === true) return !!u.responsable;   // v0.5 : écran des responsables (Équipe) : Kevin + réglage equipe.responsables
  return roleDans(roles, u.role);
}
const visibles = () => ORDRE.filter(n => voit(n));
/* Écrans rangés : montrés DANS un autre écran (leur hôte), plus à part dans le menu. Droits, alertes et préchargement : inchangés.
   Hôte fermé à la personne, absent (ou page Refus pas chargée) : l'écran reste seul, personne ne perd un accès.
   « Préparer » : rangé pour Kevin seul (il y entre par « Contrôle » de la Mélangeuse) ; les responsables le gardent dans leur menu. */
const RANGES = {auge: 'refus', auge_jete: 'refus', auge_lundi: 'refus', preparer: 'melangeuse', prepa: 'melangeuse', semaine: 'ration', historique: 'ration', bilan: 'ration'};
function rangeDans(nom) {
  const h = RANGES[nom];
  if (nom === 'preparer' && U.role !== 'kevin') return '';
  return h && MODS[h] && voit(h) && (h !== 'refus' || A.refusPage) ? h : '';
}
const montres = () => visibles().filter(n => !rangeDans(n));
/* Auge 6 h, Refus jetés et Nettoyage sont fondus dans la page Refus : on l'ouvre au bon endroit (« bloc », suivi une fois par « t »). */
const versHote = (nom, params) => rangeDans(nom) === 'refus' ? {nom: 'refus', params: {...params, bloc: nom, t: Date.now()}} : {nom, params};
/* v0.6.0 : ouvertPour(c) du module, avec un petit contexte de la personne regardée (elle-même, ou une autre dans Administration › Droits) :
   c.utilisateur {prenom, role, responsable}, c.prenom, c.role, c.reglage(cle, defaut), c.demo. Une erreur = fermé (prudence). */
function ouvertPour(mod, nom, u) {
  try {
    return !!mod.ouvertPour({module: nom, demo: DEMO, prenom: u.prenom, role: u.role, utilisateur: {prenom: u.prenom, role: u.role, responsable: !!u.responsable},
      reglage: (cle, defaut) => reglage(cle, defaut, nom)});
  } catch (e) { return false; }
}

/* ---------- chargement des modules ---------- */
function chargerScript(src) {
  return new Promise(res => {
    const s = document.createElement('script'); s.src = src; s.async = false;
    const t = setTimeout(() => res(false), 10000);
    s.onload = () => { clearTimeout(t); res(true); }; s.onerror = () => { clearTimeout(t); res(false); };
    document.body.appendChild(s);
  });
}
function chargerCss(href) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
async function chargerModules() {
  // mode démo seulement : ?modules=a,b remplace la liste, ?dossier=tests/modules/ change le dossier (pages de test)
  const pm = DEMO && url.searchParams.get('modules'), pd = DEMO && url.searchParams.get('dossier');
  const dossier = pd && /^[a-z0-9_\/]+\/$/.test(pd) && !pd.includes('..') ? pd : 'modules/';
  const liste = (pm !== null && pm !== false ? pm.split(',') : (CFG.modules || [])).map(m => ({nom: String(m).trim().split('+')[0], css: /\+css$/.test(m)})).filter(m => /^[a-z0-9_]+$/.test(m.nom));
  await Promise.all(liste.map(async m => {
    const ok = await chargerScript(dossier + m.nom + '.js');
    STATUT[m.nom] = ok ? (A.modules[m.nom] ? 'chargé' : 'fichier chargé, module absent') : 'absent';
    if (ok && (m.css || (A.modules[m.nom] && A.modules[m.nom].css === true))) chargerCss(dossier + m.nom + '.css');
  }));
  construireModules(liste.map(m => m.nom));
}
/* v0.6.0 : réglages de la santé v6 montrés à Kevin (Administration › Réglages). Les valeurs par défaut sont celles du contrat
   (sante6/contrat.js, S6.C.REGLAGES : décisions de Kevin du 20/12 : passer la question quand le robot sait, alerte de stock à Xavier,
   dose des gestes réservés cachée aux salariés, temps 1 = Kevin et Xavier). Déclarés ici, avant les modules : le titre d'ici fait foi. */
const REGLAGES_SANTE6 = [
  ['sante.v6.ouvert_pour', 'Santé v6 : pour qui ? Des prénoms (séparés par ;), « tous », ou « non » pour revenir à l\'ancien écran Santé pour tout le monde'],
  ['sante.v6.direction', 'Santé v6 : qui voit tout et décide, en plus de Kevin (prénoms séparés par ;)'],
  ['sante.v6.prerempli', 'Santé v6 : le robot connaît déjà la réponse : « sauter » la question, « confirmer » d\'une touche, ou « calendrier » (sauter seulement les jours de lait, la lactation)'],
  ['sante.v6.dose_reservee_visible', 'Santé v6 : montrer la dose aux salariés pour un geste réservé (oui / non)'],
  ['sante.v6.alerte_stock_pour', 'Pharmacie : qui reçoit l\'alerte quand un médicament passe sous le stock minimum (prénoms séparés par ;)']
];
function declarerReglagesSante6() {
  const C = A.sante6 && A.sante6.C; if (!C || !C.REGLAGES) return;
  REGLAGES_SANTE6.forEach(([cle, titre]) => { if (cle in C.REGLAGES) declarerReglage(cle, C.REGLAGES[cle], titre, 'sante'); });
}
function construireModules(ordreConfig) {
  declarerReglagesSante6();
  const vrais =Object.keys(A.modules).filter(n => /^[a-z0-9_]+$/.test(n) && A.modules[n] && typeof A.modules[n].rendre === 'function');
  Object.keys(A.modules).forEach(n => { if (!vrais.includes(n)) STATUT[n] = 'invalide (pas de rendre)'; });
  const remplaces = new Set();
  vrais.forEach(n => { remplaces.add(n); (A.modules[n].remplace || []).forEach(x => remplaces.add(x)); });
  MODS = {};
  vrais.forEach(n => { MODS[n] = A.modules[n]; if (!STATUT[n]) STATUT[n] = 'chargé'; });
  Object.keys(A.integres).forEach(n => {
    const it = A.integres[n];
    if (remplaces.has(n) || (it.remplacePar || []).some(x => vrais.includes(x))) { STATUT[n + ' (v0.2)'] = 'intégré, remplacé par le module'; return; }
    MODS[n] = it; STATUT[n] = 'intégré (v0.2)';
  });
  const ordre = [];
  [...ordreConfig, ...Object.keys(A.integres), ...vrais].forEach(n => { if (MODS[n] && !ordre.includes(n)) ordre.push(n); });
  /* v0.5.3 : un écran marqué « premier » passe en tête de SON groupe (ex. « Bovins à consulter », premier dans Santé) */
  Object.keys(MODS).filter(n => MODS[n].premier).forEach(n => {
    const i = ordre.indexOf(n), j = ordre.findIndex(x => x !== n && MODS[x].groupe === MODS[n].groupe);
    if (i > j && j >= 0) { ordre.splice(i, 1); ordre.splice(j, 0, n); }
  });
  // les intégrés gardent une place logique : leur « apres » éventuel
  ORDRE = ordre;
  Object.keys(MODS).forEach(n => { const r = MODS[n].reglages; if (r && typeof r === 'object') Object.keys(r).forEach(k => { const v = r[k], cle = k.includes('.') ? k : n + '.' + k; declarerReglage(cle, v && typeof v === 'object' && 'defaut' in v ? v.defaut : v, v && v.titre, n, v && typeof v === 'object' ? v.defautTexte : ''); }); });
}

/* ---------- contexte donné aux modules ---------- */
function ctxPour(nom, params) {
  return {
    module: nom, demo: DEMO, version: CFG.version,
    utilisateur: {prenom: U.prenom, role: U.role, responsable: !!U.responsable, droits: visibles()},
    params: params || {},
    api: (action, donnees) => api(action, donnees, nom),
    esc, fr, num, heure, aujourdhui: aujourdhui(),
    bandeau: (msg, niveau) => bandeau(msg, niveau),
    aller: (n, p) => aller(n, p),
    photo: (src, max) => photo(src, max || 1600),
    reduirePhoto: (ph, largeur) => reduirePhoto(ph, largeur),
    photoEtape: (el, opts) => photoEtape(el, opts || {}, nom),
    images: categorie => images(categorie),
    lireChiffre: (ph, o) => lireChiffre(ph, o),
    lireTexte: ph => lireTexte(ph),
    reglage: (cle, defaut) => reglage(cle, defaut, nom),
    reglageEcrire: (cle, valeur) => reglageEcrire(cle, valeur, nom),
    messages: {envoyer: m => envoyerMessage(m, nom), nonLus: () => MSG.nonLus},
    personnes: () => PERSONNES.map(p => ({prenom: p.prenom, role: p.role})),
    enLigne: () => navigator.onLine,
    enAttente: () => nAttente,
    ration: rationCtx,
    /* v0.6.3 : saisies encore sur ce téléphone (refus = message du serveur, ou '') ; coffre du module */
    saisiesGardees: async () => (await fileAttente.lister()).map(x => ({_id: x._id, action: x.action, refus: x.refus ? x.refus.message : ''})),
    coffre: coffrePour(nom),
    voit: n => voit(n),
    rolesDuJour: () => ROLES_JOUR ? JSON.parse(JSON.stringify(ROLES_JOUR)) : null,
    /* v0.5 */
    alertesModules: o => alertesModules(nom, o),
    tuileModule: n => tuileModule(n),
    saisies: () => saisiesPossibles(),
    niveau: n => niveauNorm(n),
    dicteePossible: () => dicteePossible(),
    dicter: o => dicter(o || {}),
    ordinateur: () => estOrdinateur(),
    responsables: () => listeResponsables(),
    /* v0.5 : base pas encore à jour (API v0.4) */
    versionServeur: () => API_VERSION,
    actionAbsente: e => actionAbsente(e),
    carteMajServeur: t => carteMajServeur(t)
  };
}
const estOrdinateur = () => !!(self.matchMedia && matchMedia('(min-width: 1024px)').matches);
const nrmPrenom = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/h/g, '').replace(/(.)\1/g, '$1').trim();
function listeResponsables() { const r = reglage('equipe.responsables', ['Xavier']); return (Array.isArray(r) ? r : String(r).split(/\s*;\s*/)).map(x => String(x).trim()).filter(Boolean); }

/* ---------- v0.5 : alertes des modules (alertes(ctx) → [{niveau, texte, lien, id}]) ----------
   Les modules sans alertes() : leur tuile « alerte » devient une ligne orange (à regarder). */
async function alertesModules(sauf, o = {}) {
  const l = visibles().filter(n => n !== sauf && !MODS[n].accueil && MODS[n].groupe !== 'kevin');
  const res = await Promise.all(l.map(async n => {
    const m = MODS[n], c = ctxPour(n, PARAMS[n]);
    try {
      if (typeof m.alertes === 'function') {
        const r = await Promise.race([Promise.resolve(m.alertes(c)), attendre(5000).then(() => [])]);
        /* formats acceptés : {niveau | couleur, texte | titre, sous, lien, id, messageEnvoye} (stocks, santé, pharmacie, veaux) */
        return (Array.isArray(r) ? r : []).filter(a => a && (a.texte || a.titre)).map(a => ({module: n, titreModule: m.titre || n, niveau: niveauNorm(a.couleur || a.niveau),
          texte: String(a.texte || a.titre), titre: a.texte && a.titre ? String(a.titre) : '', sous: String(a.sous || ''), lien: String(a.lien || n), id: String(a.id || ''), messageEnvoye: !!a.messageEnvoye}));
      }
      if (o.tuiles === false || typeof m.tuile !== 'function') return [];
      const t = await Promise.race([Promise.resolve(m.tuile(c)), attendre(4000).then(() => null)]);
      return t && t.etat === 'alerte' ? [{module: n, titreModule: m.titre || n, niveau: 'orange', texte: (t.titre || m.titre || n) + (t.sous ? ' : ' + t.sous : ''), lien: n, id: 'tuile_' + n, tuile: true}] : [];
    } catch (e) { if (!actionAbsente(e)) console.error('Alertes ' + n + ' :', e); return []; }
  }));
  const ordre = {rouge: 0, orange: 1, jaune: 2, bleu: 3, vert: 4};
  const tout = res.flat().sort((a, b) => ordre[a.niveau] - ordre[b.niveau]);
  signalerRouges(tout);
  return tout;
}
/* rouge = message (orange, jaune : liste seulement) : une alerte rouge d'un module qui n'a pas déjà envoyé son message
   (messageEnvoye) part une fois à la base (socle.alerte) : elle l'enregistre (une seule fois par id, quel que soit le téléphone)
   et prévient les responsables et Kevin dans leurs heures de travail. */
const ROUGES_SIGNALEES = new Set();
function signalerRouges(l) {
  if (DEMO && !U.prenom) return;
  const cle = 'arvorik_rouges_' + aujourdhui();
  let deja = []; try { deja = JSON.parse(store.get(cle) || '[]'); } catch (e) {}
  l.filter(a => a.niveau === 'rouge' && a.id && !a.messageEnvoye && !a.tuile).forEach(a => {
    const id = (a.module + ':' + a.id).slice(0, 80);
    if (ROUGES_SIGNALEES.has(id) || deja.includes(id)) return;
    ROUGES_SIGNALEES.add(id); deja.push(id); store.set(cle, JSON.stringify(deja.slice(-200)));
    api('socle.alerte', {id, niveau: 'rouge', texte: (a.titre ? a.titre + ' : ' : '') + a.texte, lien: a.lien, module: a.module, _ecriture: true}).catch(() => {});
  });
}

/* ctx.tuileModule(nom) : la tuile d'un autre module visible (avec son propre ctx), ou null */
async function tuileModule(n) {
  const m = MODS[n]; if (!m || !voit(n) || typeof m.tuile !== 'function') return null;
  try { return await Promise.race([Promise.resolve(m.tuile(ctxPour(n, PARAMS[n]))), attendre(4000).then(() => null)]) || null; }
  catch (e) { if (!actionAbsente(e)) console.error('Tuile ' + n + ' :', e); return null; }
}

/* ---------- v0.5 : dictée (Web Speech API, si le téléphone l'a) ---------- */
const dicteePossible = () => !!(self.SpeechRecognition || self.webkitSpeechRecognition);
function dicter(o) {
  return new Promise((res, rej) => {
    const R = self.SpeechRecognition || self.webkitSpeechRecognition;
    if (!R) { rej(new Error('Dictée pas possible sur ce téléphone : écris le message.')); return; }
    let r; try { r = new R(); } catch (e) { rej(new Error('Dictée pas possible : ' + e.message)); return; }
    r.lang = o.lang || 'fr-FR'; r.interimResults = typeof o.surPartiel === 'function'; r.maxAlternatives = 1; r.continuous = false;
    let fini = false, texte = '';
    r.onresult = e => { texte = Array.from(e.results).map(x => x[0].transcript).join(' '); if (typeof o.surPartiel === 'function') o.surPartiel(texte); };
    r.onerror = e => { if (fini) return; fini = true; rej(new Error(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Micro refusé : autorise le micro pour l\'appli.' : e.error === 'no-speech' ? 'Rien entendu : recommence.' : 'Dictée impossible (' + e.error + ').')); };
    r.onend = () => { if (fini) return; fini = true; res(texte.trim()); };
    try { r.start(); } catch (e) { fini = true; rej(new Error('Dictée impossible : ' + e.message)); return; }
    if (typeof o.arret === 'function') o.arret(() => { try { r.stop(); } catch (x) {} });
  });
}

/* ---------- v0.5 : saisies du bouton « + » (selon le rôle : seulement les modules visibles) ---------- */
async function saisiesPossibles() {
  const out = [];
  for (const n of montres()) {
    const m = MODS[n]; if (m.groupe === 'kevin' || m.accueil) continue;
    let l;
    try { l = typeof m.saisies === 'function' ? await m.saisies(ctxPour(n, PARAMS[n])) : m.saisies; } catch (e) { console.error('Saisies ' + n + ' :', e); l = null; }
    if (!Array.isArray(l)) l = SAISIES_DEFAUT[n] || [];
    l.forEach(x => { if (x && (!Array.isArray(x.roles) || x.roles.includes(U.role))) out.push({module: n, titre: String(x.titre || m.titre || n), sous: String(x.sous || ''), params: x.params || {}, icone: x.icone || m.icone || ''}); });
  }
  /* 0.7.4 : « Prépa vêlage » est rangé (pas de ligne de menu) : proposé ici, à la fin, seul chemin d'un salarié pour ce nombre */
  if (MODS.prepa && voit('prepa') && !out.some(x => x.module === 'prepa')) out.push({module: 'prepa', titre: 'Prépa vêlage (box 2 et 3)', sous: 'vaches, paille, ZeoBooster', params: {}, icone: MODS.prepa.icone || ''});
  return out;
}

/* ---------- bandeau ---------- */
let minuterieMsg = null;
function bandeau(msg, niveau = 'b') {
  const el = $('#bMsg'); if (!el) return;
  clearTimeout(minuterieMsg);
  if (!msg) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="err ${esc(niveau)}" role="status"><span>${esc(msg)}</span><button type="button" aria-label="Fermer">OK</button></div>`;
  el.querySelector('button').addEventListener('click', () => { el.innerHTML = ''; });
  if (niveau === 'o' || niveau === 'i') minuterieMsg = setTimeout(() => { el.innerHTML = ''; }, 6000);
}
function majBandeau() {
  if (!$('#bDemo')) return;
  $('#bDemo').innerHTML = DEMO ? `<div class="demo">Mode démo${U.prenom ? ' (' + esc(U.prenom) + ')' : ''} : rien n'est enregistré.</div>` : '';
  const off = !navigator.onLine;
  $('#bReseau').innerHTML = ((off || nAttente) ? `<div class="off" id="enAttente">${off ? 'Pas de réseau. ' : ''}${nAttente ? nAttente + ' en attente d\'envoi.' : 'Tes saisies seront envoyées au retour du réseau.'}</div>` : '')
    + (nRefus ? `<div class="err w" id="aCorriger"><span>${nRefus} saisie${nRefus > 1 ? 's' : ''} à corriger, gardée${nRefus > 1 ? 's' : ''} sur le téléphone.</span><button type="button" data-h2="appli">Voir</button></div>` : '')
    + (AUTRES.length ? `<div class="off" id="autresSaisies">${AUTRES.map(x => esc(phraseAutres(x))).join('<br>')}</div>` : '');
  /* N = ce qui reste affiché dans la liste des messages, non lu */
  MSG.nonLus = MSG.liste.filter(m => !m.lu && m.de !== U.prenom).length;
  majPastille();
}

/* ---------- messages ---------- */
async function envoyerMessage(m, nomModule) {
  const texte = String((m && m.texte) || '').trim();
  if (!texte) throw new Error('Message vide.');
  /* v0.5 : un message envoyé par un module (automatique) attend les heures de travail de la personne ; heures: false pour l'empêcher.
     Un message écrit dans l'écran Messages part tout de suite. */
  const heures = m.heures === false ? false : (m.heures === true || !!nomModule);
  const r = await api('messages.envoyer', {a: String(m.a || 'kevin'), texte: texte.slice(0, 1000), lien: String(m.lien || ''), module: nomModule || '', heures, _ecriture: true});
  if (r.message) { MSG.liste.unshift(r.message); }
  return r;
}
async function chargerMessages(auto) {
  if (!U.prenom) return;
  try { const r = await transport('socle.messages', auto ? {_auto: true} : {}); MSG = {liste: r.liste || [], nonLus: r.nonLus || 0}; majBandeau(); if (vueCourante === 'messages') rendreMessages(); } catch (e) {}
}
async function marquerLu(id) {
  const m = MSG.liste.find(x => x.id === id); if (m && !m.lu) { m.lu = true; MSG.nonLus = Math.max(0, MSG.nonLus - 1); }
  majBandeau();
  try { await api('messages.lu', {id, _ecriture: true}); } catch (e) { bandeau(e.message); }
}
document.addEventListener('click', e => {
  const lu = e.target.closest('[data-lu]'); if (lu) { marquerLu(lu.dataset.lu); if (vueCourante === 'messages') rendreMessages(); return; }
  const o = e.target.closest('[data-ouvrir]'); if (o) ouvrirLien(o.dataset.ouvrir);
});
function ouvrirLien(lien) {
  const [n, q] = String(lien).split('?'); const p = {};
  if (q) new URLSearchParams(q).forEach((v, k) => { p[k] = v; });
  aller(n, p);
}
function destinataires() {
  const l = [['kevin', 'Kevin'], ['chauffeur', 'Le chauffeur' + (reglage('messages.chauffeur_du_jour', '') ? ' du jour (' + reglage('messages.chauffeur_du_jour', '') + ')' : '')], ['salarie', 'Tous les salariés'], ['tous', 'Tout le monde']];
  PERSONNES.filter(p => p.prenom !== U.prenom && p.role !== 'kevin').forEach(p => l.push([p.prenom, p.prenom]));
  return l;
}
function rendreMessages() {
  $('#msgA').innerHTML = destinataires().map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  const cd = reglage('messages.chauffeur_du_jour', ''), mc = $('#msgChauffeur');
  mc.classList.toggle('hide', !['kevin', 'salarie', 'responsable', 'chauffeur'].includes(U.role));
  mc.innerHTML = `<label for="msgCd">Chauffeur du jour (reçoit les messages « au chauffeur »)</label><select id="msgCd" class="champ"><option value="">Tous les chauffeurs</option>${PERSONNES.filter(p => p.role !== 'nutritionniste').map(p => `<option${p.prenom === cd ? ' selected' : ''}>${esc(p.prenom)}</option>`).join('')}</select>`;
  $('#msgCd').addEventListener('change', async e => {
    try { await api('messages.chauffeur', {prenom: e.target.value, _ecriture: true}); REGLAGES['messages.chauffeur_du_jour'] = e.target.value; bandeau('Chauffeur du jour : ' + (e.target.value || 'tous'), 'o'); rendreMessages(); }
    catch (x) { bandeau(x.message); }
  });
  const L = MSG.liste;
  $('#msgListe').innerHTML = L.length ? L.map(m => `<article class="msg${!m.lu && m.de !== U.prenom ? ' nonlu' : ''}" data-id="${esc(m.id)}">
    <div class="h"><b class="auteur">${m.de === U.prenom ? 'Toi → ' + esc(nomDest(m.a)) : esc(m.de)}</b><span class="heure">${esc(m.quand || '')}</span></div>
    <p>${esc(m.texte)}</p>
    ${(!m.lu && m.de !== U.prenom) || m.lien ? `<div class="btns deux">${!m.lu && m.de !== U.prenom ? `<button class="btn petit" type="button" data-lu="${esc(m.id)}">Lu</button>` : ''}${m.lien ? `<button class="btn petit" type="button" data-ouvrir="${esc(m.lien)}">Ouvrir</button>` : ''}</div>` : ''}
  </article>`).join('') : '<div class="card"><p class="mut">Aucun message.</p></div>';
}
const nomDest = a => ({kevin: 'Kevin', chauffeur: 'le chauffeur', salarie: 'les salariés', tous: 'tout le monde'}[a] || a);
function initMessages() {
  $('#bMsgEnvoyer').addEventListener('click', async () => {
    const texte = $('#msgTexte').value.trim();
    if (!texte) { $('#msgInfo').innerHTML = '<div class="alert b">Écris d\'abord ton message.</div>'; return; }
    try {
      const r = await envoyerMessage({a: $('#msgA').value, texte});
      $('#msgTexte').value = '';
      $('#msgInfo').innerHTML = `<div class="alert o">${r.enAttente ? 'Message gardé : il partira au retour du réseau.' : 'Message envoyé à ' + heure() + '.'}</div>`;
      if (r.enAttente) MSG.liste.unshift({id: r._id, de: U.prenom, a: $('#msgA').value, texte, quand: 'en attente', lu: true});
      rendreMessages();
    } catch (e) { $('#msgInfo').innerHTML = `<div class="alert b">${esc(e.message)}</div>`; }
  });
}

/* ---------- photos ---------- */
function choisirFichier() {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', 'environment');
    i.addEventListener('change', () => res(i.files && i.files[0] ? i.files[0] : null));
    i.addEventListener('cancel', () => res(null));
    i.click();
  });
}
function chargerImage(src) {
  return new Promise((res, rej) => {
    const img = new Image(); let u = null;
    if (src instanceof Blob) { u = URL.createObjectURL(src); img.src = u; } else img.src = src;
    img.onload = () => { if (u) setTimeout(() => URL.revokeObjectURL(u), 1000); res(img); };
    img.onerror = () => { if (u) URL.revokeObjectURL(u); rej(new Error('Photo illisible.')); };
  });
}
/* ctx.photo(input|File|évènement|rien) → {base64, type, largeur, hauteur, dataUrl} : JPEG, côté le plus long ≤ 1600 px */
async function photo(src, max = 1600) {
  let f = src;
  if (!src) f = await choisirFichier();
  else if (typeof HTMLInputElement !== 'undefined' && src instanceof HTMLInputElement) f = src.files && src.files[0];
  else if (src && src.target && src.target.files) f = src.target.files[0];
  if (!f) return null;
  const img = await chargerImage(f);
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const l = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas'); c.width = l; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, l, h);
  const dataUrl = c.toDataURL('image/jpeg', 0.82);
  return avecApercu({base64: dataUrl.split(',')[1], type: 'image/jpeg', largeur: l, hauteur: h}, dataUrl);
}
/* v0.6.7 : ctx.reduirePhoto(photo, largeur) → la même photo, moins large, pour partir vite (2e lecteur). Déjà assez petite, ou illisible : rendue telle quelle.
   La photo gardée et envoyée avec la pesée n'est pas touchée. */
async function reduirePhoto(ph, largeur) {
  if (!ph || !ph.base64) return ph;
  const p = {base64: ph.base64, type: ph.type, largeur: ph.largeur, hauteur: ph.hauteur};
  try {
    const img = await chargerImage('data:' + (ph.type || 'image/jpeg') + ';base64,' + ph.base64);
    if (img.naturalWidth <= largeur) return p;
    const c = document.createElement('canvas'); c.width = largeur; c.height = Math.max(1, Math.round(img.naturalHeight * largeur / img.naturalWidth));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return {base64: c.toDataURL('image/jpeg', 0.82).split(',')[1], type: 'image/jpeg', largeur: c.width, hauteur: c.height};
  } catch (e) { return p; }
}
/* dataUrl (aperçu) lisible mais NON énumérable : il ne part ni dans l'API ni dans la file (sinon la photo pèserait 2 fois plus) */
function avecApercu(o, dataUrl) { Object.defineProperty(o, 'dataUrl', {value: dataUrl, enumerable: false, writable: true, configurable: true}); return o; }

/* ---------- lecture des chiffres (Tesseract.js, chargé seulement si besoin) ---------- */
let tessP = null, workerP = null;
function chargerTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tessP) tessP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = CFG.tesseract || 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'; s.crossOrigin = 'anonymous';
    s.onload = () => window.Tesseract ? res(window.Tesseract) : rej(new Error('Lecture indisponible.'));
    s.onerror = () => { tessP = null; s.remove(); rej(new Error('Lecture automatique indisponible (pas de réseau ?). Tape le chiffre.')); };
    document.head.appendChild(s);
  });
  return tessP;
}
function extraireNombre(t) {
  const m = String(t || '').replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').match(/-?\d+(?:[.,]\d+)?/g);
  if (!m) return null;
  m.sort((a, b) => b.replace(/\D/g, '').length - a.replace(/\D/g, '').length);
  return num(m[0]);
}
async function pretraiter(src) {
  const img = await chargerImage(src);
  const k = Math.min(2, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.6)'; g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
/* v0.5.12 : écran à 7 segments (balance de la mélangeuse) lu par lecture7.js, dans le téléphone, sans réseau.
   L'image est réduite « en boîte » à ≈ 210 000 pixels (comme sur le banc d'essai des photos de Kevin). */
async function lire7(src, o) {
  const img = await chargerImage(src);
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(img, 0, 0, c.width, c.height);
  await new Promise(r => setTimeout(r, 20));   // laisse s'afficher « Lecture du chiffre… »
  const L = window.lireAfficheur7, fine = g.getImageData(0, 0, c.width, c.height);
  return L(L.reduire(fine, 210000), {pas: o.pas, fine});   // v0.6.7 : fine = la photo entière, pour relire l'écran de près
}
/* ctx.lireChiffre(photo, opts) → {texte, nombre, confiance, methode} ; nombre = null si rien de lu (le salarié tape le chiffre).
   opts.afficheur = '7seg' : écran LCD à 7 segments (lecture7.js) ; opts.pas : pas de la balance (5 → unités 0 ou 5) ;
   v0.6.7 : le lecteur ne connaît pas le poids attendu (celui qui appelle compare après) ; signe moins, point ou virgule vus = pas lu ; opts.secours : si l'écran 7 segments n'est pas lu, essayer quand même Tesseract
   (non pour la pesée de la mélangeuse : Tesseract y lisait presque toujours faux, mieux vaut taper le chiffre). */
async function lireChiffre(ph, opts) {
  const o = opts || {};
  try {
    const src = ph && ph.dataUrl ? ph.dataUrl : (ph && ph.base64 ? 'data:' + (ph.type || 'image/jpeg') + ';base64,' + ph.base64 : ph);
    if (!src) return {texte: '', nombre: null, confiance: 0, erreur: 'Pas de photo.'};
    if (o.afficheur === '7seg' && typeof window.lireAfficheur7 === 'function') {
      let r = null;
      try { r = await lire7(src, {pas: Number(o.pas) > 0 ? Number(o.pas) : 1}); } catch (e) { console.warn(e); }
      if (r && r.nombre !== null && r.confiance >= 20) return {texte: r.texte, nombre: r.nombre, confiance: r.confiance, methode: '7seg'};
      if (!o.secours) return {texte: '', nombre: null, confiance: 0, methode: '7seg', negatif: !!(r && r.negatif), virgule: !!(r && r.virgule), erreur: 'Chiffre pas lu sur l\'écran : tape-le (et reprends la photo bien en face si tu veux).'};
    }
    const T = await chargerTesseract();
    if (!workerP) workerP = T.createWorker('eng', 1).then(async w => { await w.setParameters({tessedit_char_whitelist: '0123456789.,-'}); return w; }).catch(e => { workerP = null; throw e; });
    const w = await workerP;
    const {data} = await w.recognize(await pretraiter(src));
    const texte = String(data.text || '').trim();
    let nombre = extraireNombre(texte);
    if (nombre !== null && Number(o.pas) > 1 && Math.round(nombre) % Number(o.pas) !== 0) nombre = null;   // ne colle pas au pas de la balance
    return {texte, nombre, confiance: Math.round(data.confidence || 0), methode: 'tesseract'};
  } catch (e) { return {texte: '', nombre: null, confiance: 0, erreur: e.message || 'Lecture impossible.'}; }
}

/* v0.5.6e : ctx.lireTexte(photo) → {texte, confiance} : texte libre d'une étiquette (nom d'un médicament, contenance) ;
   texte = '' si rien de lu (on corrige à la main). Lecture « texte épars » (étiquettes, flacons), sans liste de caractères. */
let workerTxtP = null;
async function lireTexte(ph) {
  try {
    const src = ph && ph.dataUrl ? ph.dataUrl : (ph && ph.base64 ? 'data:' + (ph.type || 'image/jpeg') + ';base64,' + ph.base64 : ph);
    if (!src) return {texte: '', confiance: 0, erreur: 'Pas de photo.'};
    const T = await chargerTesseract();
    if (!workerTxtP) workerTxtP = T.createWorker('eng', 1).then(async w => { await w.setParameters({tessedit_pageseg_mode: '11'}); return w; }).catch(e => { workerTxtP = null; throw e; });
    const w = await workerTxtP;
    const {data} = await w.recognize(await pretraiter(src));
    return {texte: String(data.text || '').trim(), confiance: Math.round(data.confidence || 0)};
  } catch (e) { return {texte: '', confiance: 0, erreur: e.message || 'Lecture impossible.'}; }
}

/* ---------- images de comparaison (servies par l'API ; cache local autorisé : pas de prix) ----------
   Les modules demandent des catégories à leur nom (ex. 'boiterie', 'cmt_2plus', 'bouses') ; le catalogue réel
   (onglet Images, rempli par apps-script/Images.gs depuis les sous-dossiers Drive) a ses propres catégories
   (logiciel/images/images_categories.json). Table de correspondance : catégorie demandée → catégories du catalogue,
   avec un filtre facultatif sur la colonne « valeur » (réponse proposée) ou sur le titre, et la réponse à remplir.
   Une image rangée directement sous le nom demandé est toujours prise aussi. */
const nrm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const BOUSES_MEL = {'liquides (diarrhee)': 'liquides', normales: 'normales', 'rares, seches ou collantes': 'dures'};
const IMAGES_CORRESP = {
  /* module Santé : groupes (exemples) et sous-catégories (categories) de docs/images_categories.json */
  temperature: [{cat: 'lecteurs', titre: /thermom/i}], temperature_ecran_lisible: [{cat: 'lecteurs', titre: /thermom/i}],
  bhb: [{cat: 'lecteurs', titre: /bhb/i}], bhb_ecran_lisible: [{cat: 'lecteurs', titre: /bhb/i}],
  cmt: [{cat: 'cmt'}, {cat: 'lecteurs', titre: /cmt/i}],
  cmt_negatif: [{cat: 'cmt', valeurs: ['negatif']}], cmt_traces: [{cat: 'cmt', valeurs: ['traces']}],
  cmt_1plus: [{cat: 'cmt', valeurs: ['+']}], cmt_2plus: [{cat: 'cmt', valeurs: ['++']}], cmt_3plus: [{cat: 'cmt', valeurs: ['+++']}],
  bouses: [{cat: 'bouses', reponse: x => BOUSES_MEL[nrm(x.valeur)] ? {bouses: BOUSES_MEL[nrm(x.valeur)]} : null}],
  bouses_normales: [{cat: 'bouses', valeurs: ['normales']}], bouses_liquides: [{cat: 'bouses', valeurs: ['liquides (diarrhee)']}],
  bouses_seches: [{cat: 'bouses', valeurs: ['rares, seches ou collantes']}], bouses_sang: [{cat: 'bouses', valeurs: ['noires ou avec du sang']}],
  veau_diarrhee: [{cat: 'veau_diarrhee'}],
  veau_oeil: [{cat: 'veau_deshydratation_faiblesse'}],
  ecoulement_vaginal: [{cat: 'ecoulements_vulve'}],
  ecoulement_vaginal_clair: [{cat: 'ecoulements_vulve', valeurs: ['clair', 'normal']}],
  ecoulement_vaginal_purulent: [{cat: 'ecoulements_vulve', valeurs: ['purulent', 'trouble']}],
  ecoulement_vaginal_malodorant: [{cat: 'ecoulements_vulve', valeurs: ['malodorant', 'sanguinolent']}],
  mamelle_lait: [{cat: 'lait_premiers_jets'}, {cat: 'mamelle'}, {cat: 'trayons'}],
  mamelle_saine: [{cat: 'lait_premiers_jets', valeurs: ['normal']}],
  lait_grumeaux: [{cat: 'lait_premiers_jets', valeurs: ['gros_grumeaux', 'petits_grumeaux', 'points_fins']}],
  lait_aqueux: [{cat: 'lait_premiers_jets', valeurs: ['aqueux']}], lait_sang: [{cat: 'lait_premiers_jets', valeurs: ['sang']}],
  oedeme: [{cat: 'mamelle', titre: /oed[eè]me|œd[eè]me/i}],
  boiterie: [{cat: 'boiterie_locomotion'}],
  boiterie_score_1: [{cat: 'boiterie_locomotion', valeurs: ['1']}], boiterie_score_2: [{cat: 'boiterie_locomotion', valeurs: ['2']}],
  boiterie_score_3: [{cat: 'boiterie_locomotion', valeurs: ['3']}], boiterie_score_4: [{cat: 'boiterie_locomotion', valeurs: ['4']}],
  boiterie_score_5: [{cat: 'boiterie_locomotion', valeurs: ['5']}],
  pied: [{cat: 'pieds_lesions'}],
  etat_general: [{cat: 'posture_attitude'}], etat_couchee: [{cat: 'posture_attitude', valeurs: ['couchee, ne se releve pas']}],
  etat_corporel: [{cat: 'etat_corporel'}],
  etat_corporel_2: [{cat: 'etat_corporel', valeurs: ['2']}], etat_corporel_2_5: [{cat: 'etat_corporel', valeurs: ['2,5', '2.5']}],
  etat_corporel_3: [{cat: 'etat_corporel', valeurs: ['3']}], etat_corporel_3_5: [{cat: 'etat_corporel', valeurs: ['3,5', '3.5']}],
  etat_corporel_4: [{cat: 'etat_corporel', valeurs: ['4']}],
  oeil: [{cat: 'oeil_muqueuses'}], plaie: [{cat: 'peau_plaies'}], veau_nombril: [{cat: 'veau_nombril'}], matrice: [{cat: 'matrice_vagin_sorti'}],
  /* Refus, Mélangeuse, Stocks, GNR, Veaux : pas encore de photos de référence dans le catalogue
     (à prendre à la ferme, validées par Kevin, rangées dans un sous-dossier du même nom : refus_auge, ecran_pesee…). */
  veaux_brix: [{cat: 'lecteurs', titre: /brix|refractom/i}]
};
A.IMAGES_CORRESP = IMAGES_CORRESP;
const memImages = {};
const imgNorm = (x, cat) => ({id: String(x.id), titre: x.titre || '', url: x.url, source: x.source || '', categorie: x.categorie || cat,
  valeur: x.valeur === undefined || x.valeur === null ? '' : String(x.valeur), reponse: x.reponse && typeof x.reponse === 'object' ? x.reponse : null,
  legende: x.legende || '', licence: x.licence || ''});
/* une catégorie telle qu'elle est dans l'onglet Images (une requête, puis mémoire ; hors réseau : IndexedDB) */
async function imagesBrutes(cat) {
  if (memImages[cat]) return memImages[cat];
  const cle = 'img:' + cat;
  try {
    const r = await transport('images.liste', {categorie: cat});
    const l = (r.images || []).filter(x => x && x.url).map(x => imgNorm(x, cat));
    memImages[cat] = l;
    if (!DEMO) IDB.ecrire('images', l, cle).catch(() => {});
    return l;
  } catch (e) {
    try { const c = await IDB.lire('images', cle); if (c) return (memImages[cat] = c); } catch (x) {}
    return [];
  }
}
/* ctx.images(categorie) → [{id, titre, url, source, categorie, valeur, reponse, legende, licence}] */
async function images(categorie) {
  categorie = String(categorie || ''); if (!categorie) return [];
  const out = [], vus = new Set();
  const ajouter = (x, reponse) => { if (vus.has(x.id)) return; vus.add(x.id); out.push({...x, categorie, reponse: x.reponse || reponse || null}); };
  for (const r of IMAGES_CORRESP[categorie] || []) {
    (await imagesBrutes(r.cat)).forEach(x => {
      if (r.valeurs && !r.valeurs.map(nrm).includes(nrm(x.valeur))) return;
      if (r.titre && !r.titre.test(x.titre + ' ' + x.legende)) return;
      ajouter(x, r.reponse ? r.reponse(x) : null);
    });
  }
  if (!(IMAGES_CORRESP[categorie] || []).some(r => r.cat === categorie)) (await imagesBrutes(categorie)).forEach(x => ajouter(x));
  return out;
}

/* ---------- composant standard : photo presque obligatoire + comparaison + lecture du chiffre ----------
   opts : cle, titre, aide, exemples (catégorie), categories (liste d'ids ou de {id, titre} : une galerie par sous-catégorie ;
   toucher une image donne choixExemple.categorie), raisons (liste ou texte « a ; b »), surChange(etat) (à chaque changement),
   lireChiffre, libelleChiffre, unite, chiffreObligatoire, attendu (chiffre attendu : une lecture absurde est écartée),
   afficheur ('7seg' : écran LCD à 7 segments, lu sans réseau), pas (pas de la balance), secours (Tesseract si le 7 segments échoue),
   obligatoire ('presque' | 'oui' | 'non'), ref, envoyer (false = le module garde la photo : seule la trace de l'étape part).
   v0.6.3 : surChange est appelé dès la photo prise (lecture : 'en_cours'), puis après la lecture ('lu', 'pas_lu' ; 'non' = lecture
   coupée par réglage) ; photoInitiale : photo déjà prise à remontrer (relue sauf si dejaLue). */
const listeRaisons = r => (Array.isArray(r) ? r : String(r || '').split(/\s*[;,]\s*/)).map(x => String(x).trim()).filter(Boolean)
  .map(x => /^autre\b/i.test(x) ? 'Autre' : x.charAt(0).toUpperCase() + x.slice(1));
function photoEtape(el, o, nomModule) {
  const mode = o.obligatoire || reglage('photos.mode', 'presque');
  const raisons = [...new Set(listeRaisons(o.raisons && (Array.isArray(o.raisons) ? o.raisons.length : String(o.raisons).trim()) ? o.raisons : reglage('photos.raisons', ['Appareil en panne', 'Animal dangereux', 'Urgence', 'Autre'])))];
  if (!raisons.includes('Autre')) raisons.push('Autre');
  const lire = !!o.lireChiffre;
  const lireAuto = lire && reglage('photos.lire_chiffre', true);
  const cats = (Array.isArray(o.categories) ? o.categories : []).map(c => typeof c === 'string' ? {id: c, titre: ''} : {id: String(c.id), titre: c.titre || ''}).filter(c => c.id);
  const galerie = !!(o.exemples || cats.length);
  const etat = {photo: null, raison: null, choixExemple: null, chiffreLu: null, lu: null, lecture: '', auto: ''};
  let nLecture = 0;   // une lecture finie après une photo plus récente ne compte pas
  const box = document.createElement('div'); box.className = 'pe'; el.appendChild(box);
  box.innerHTML = `
    <div class="pe-t"><b>${esc(o.titre || 'Photo')}</b>${o.aide ? `<span>${esc(o.aide)}</span>` : ''}</div>
    <div class="pe-apercu hide"><img alt="Ta photo"><span class="pe-ok">Photo prise</span></div>
    <button type="button" class="btn p pe-prendre">${ICONES.photo}<span>Prendre la photo</span></button>
    ${lire ? `<label class="pe-lab">${esc(o.libelleChiffre || 'Chiffre lu')}${o.unite ? ' (' + esc(o.unite) + ')' : ''}</label>
      <input class="champ pe-chiffre" inputmode="decimal" placeholder="${lireAuto ? 'lu sur la photo, ou tape-le' : 'tape le chiffre'}"><div class="pe-lu mut"></div>` : ''}
    ${galerie ? `<div class="pe-ex"><h4>À quoi ça ressemble le plus ?</h4><div class="pe-galerie"><p class="mut">Chargement des images…</p></div></div>` : ''}
    <div class="pe-sans hide"><h4>Pourquoi pas de photo ?</h4><div class="chips">${raisons.map(r => `<button type="button" class="chip" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <input class="champ pe-autre hide" placeholder="Dis pourquoi en quelques mots" maxlength="200"></div>
    <div class="btns deux pe-bt"><button type="button" class="btn ok pe-suite" disabled>Continuer</button>${mode === 'oui' ? '' : `<button type="button" class="btn pe-passer">${mode === 'non' ? 'Passer' : 'Continuer sans photo'}</button>`}</div>
    <div class="pe-msg"></div>`;
  const q = s => box.querySelector(s);
  const raisonTexte = () => etat.raison === 'Autre' ? (q('.pe-autre').value.trim() ? 'Autre : ' + q('.pe-autre').value.trim() : null) : etat.raison;
  const chiffreCourant = () => {
    if (!lire) return null;
    const v = num(q('.pe-chiffre').value);
    return (v === null && !etat.lu) ? null : {nombre: v, lu: etat.lu ? etat.lu.nombre : null, texte: etat.lu ? etat.lu.texte : '', confiance: etat.lu ? etat.lu.confiance : 0, corrige: !!(etat.lu && etat.lu.nombre !== v)};
  };
  const instantane = () => ({photo: etat.photo, raison: etat.photo ? null : raisonTexte(), choixExemple: etat.choixExemple, chiffreLu: chiffreCourant(), lecture: etat.lecture});
  const change = () => { if (typeof o.surChange === 'function') { try { o.surChange(instantane()); } catch (err) { console.warn(err); } } };
  const pret = () => {
    const raisonOk = etat.raison && (etat.raison !== 'Autre' || (q('.pe-autre').value.trim().length > 1));
    q('.pe-suite').disabled = !(etat.photo || mode === 'non' || raisonOk);
  };
  return new Promise(resolve => {
    const recevoir = async (p, dejaLue) => {
      const n = ++nLecture;
      etat.photo = p; etat.raison = null; q('.pe-sans').classList.add('hide');
      q('.pe-apercu').classList.remove('hide'); q('.pe-apercu img').src = p.dataUrl;
      q('.pe-prendre span').textContent = 'Reprendre la photo'; q('.pe-prendre').classList.remove('p');
      /* v0.6.3 : le chiffre lu sur la photo d'avant est vidé tout de suite, avant la nouvelle lecture */
      etat.lu = null;
      if (lire) { if (etat.auto && q('.pe-chiffre').value === etat.auto) q('.pe-chiffre').value = ''; q('.pe-lu').textContent = ''; }
      etat.auto = '';
      pret();
      if (dejaLue) return;
      etat.lecture = lireAuto ? 'en_cours' : lire ? 'non' : '';
      if (lireAuto) q('.pe-lu').textContent = 'Lecture du chiffre…';
      change();
      if (!lireAuto) return;
      const r = await lireChiffre(p, {afficheur: o.afficheur, pas: o.pas, secours: o.secours});
      if (n !== nLecture) return;
      if (r.nombre !== null && typeof o.attendu === 'number' && o.attendu > 0 && (r.nombre > o.attendu * 10 || r.nombre < o.attendu / 10)) { r.ecarte = r.nombre; r.nombre = null; }
      etat.lu = r; etat.lecture = r.nombre !== null ? 'lu' : 'pas_lu';
      if (r.nombre !== null) { q('.pe-chiffre').value = etat.auto = String(r.nombre).replace('.', ','); q('.pe-lu').textContent = r.confiance < 60 ? `Lu : ${r.texte}, mais pas sûr : vérifie bien sur l'écran.` : `Lu : ${r.texte} (sûr à ${r.confiance} %). Vérifie et corrige si besoin.`; }
      else q('.pe-lu').textContent = r.ecarte !== undefined ? `Lu « ${r.texte} » : ça ne colle pas, tape le chiffre.` : (r.erreur || 'Chiffre pas lu : tape-le.');
      change();
    };
    q('.pe-prendre').addEventListener('click', async () => {
      try { const p = await photo(); if (p) { q('.pe-msg').innerHTML = ''; await recevoir(p); } }
      catch (e) { q('.pe-msg').innerHTML = `<div class="alert b">${esc(e.message)}</div>`; }
    });
    if (o.photoInitiale && o.photoInitiale.base64) {
      const p = o.photoInitiale; if (!p.dataUrl) avecApercu(p, 'data:' + (p.type || 'image/jpeg') + ';base64,' + p.base64);
      recevoir(p, !!o.dejaLue).catch(e => console.warn(e));
    }
    if (lire) q('.pe-chiffre').addEventListener('change', change);
    const passer = q('.pe-passer');
    if (passer) passer.addEventListener('click', () => {
      if (mode === 'non') return fin();
      q('.pe-sans').classList.remove('hide'); q('.pe-sans').scrollIntoView({block: 'nearest'});
    });
    q('.pe-sans').addEventListener('click', e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      etat.raison = b.dataset.r; q('.pe-sans').querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b));
      q('.pe-autre').classList.toggle('hide', etat.raison !== 'Autre'); if (etat.raison === 'Autre') q('.pe-autre').focus();
      pret(); if (etat.raison !== 'Autre') change();
    });
    q('.pe-autre').addEventListener('input', pret);
    q('.pe-autre').addEventListener('change', change);
    if (galerie) chargerGalerie().catch(e => console.warn(e));
    async function chargerGalerie() {
      const g = q('.pe-galerie'), items = [], vus = new Set();
      for (const c of cats) {      // une sous-catégorie = ses images, ou une case titrée si pas encore d'image
        const l = await images(c.id);
        if (l.length) l.forEach(x => { if (!vus.has(x.id)) { vus.add(x.id); items.push({...x, categorie: c.id, groupe: c.titre}); } });
        else items.push({id: 'cat:' + c.id, titre: c.titre || c.id, url: '', source: '', categorie: c.id, valeur: '', reponse: null});
      }
      if (o.exemples) (await images(o.exemples)).forEach(x => { if (!vus.has(x.id)) { vus.add(x.id); items.push({...x, categorie: cats.length ? o.exemples : x.categorie}); } });
      if (!items.length) { g.innerHTML = '<p class="mut">Pas encore d\'images de comparaison.</p>'; return; }
      g.innerHTML = items.map((x, i) => `<button type="button" class="pe-img${x.url ? '' : ' sans-img'}" data-i="${i}" aria-pressed="false">${x.url ? `<img src="${esc(x.url)}" alt="${esc(x.titre)}" loading="lazy">` : ''}<b>${esc(x.titre)}</b>${x.groupe && x.groupe !== x.titre ? `<small>${esc(x.groupe)}</small>` : x.source ? `<small>${esc(x.source)}</small>` : ''}</button>`).join('')
        + '<button type="button" class="pe-img aucune" data-i="-1" aria-pressed="false"><b>Aucune ne ressemble</b></button>';
      g.addEventListener('click', e => {
        const b = e.target.closest('.pe-img'); if (!b) return;
        g.querySelectorAll('.pe-img').forEach(x => x.setAttribute('aria-pressed', x === b));
        const x = items[+b.dataset.i];
        etat.choixExemple = x ? {id: x.id, titre: x.titre, categorie: x.categorie || '', valeur: x.valeur || '', reponse: x.reponse || null}
          : {id: 'aucune', titre: 'Aucune ne ressemble', categorie: '', valeur: '', reponse: null};
        if (typeof o.surChoix === 'function') { try { o.surChoix(etat.choixExemple); } catch (err) { console.warn(err); } }
        change();
      });
    }
    q('.pe-suite').addEventListener('click', fin);
    function fin() {
      const raison = etat.photo ? null : raisonTexte();
      etat.chiffreLu = chiffreCourant();
      if (lire && o.chiffreObligatoire && (!etat.chiffreLu || etat.chiffreLu.nombre === null)) { q('.pe-msg').innerHTML = '<div class="alert b">Tape le chiffre.</div>'; return; }
      nLecture++;   // lecture encore en cours : son résultat ne compte plus
      const id = uid();
      const res = {photo: etat.photo ? avecApercu({...etat.photo, id}, etat.photo.dataUrl) : null, raison, choixExemple: etat.choixExemple, chiffreLu: etat.chiffreLu};
      if (etat.photo || raison) {
        /* trace de l'étape pour Kevin (Administration › Photos) ; la photo elle-même seulement si le module ne la garde pas */
        const garde = o.envoyer === false;
        api('photos.enregistrer', {_ecriture: true, _file: true, _id: id, module: nomModule || '', cle: o.cle || '', ref: o.ref || '',
          photo: etat.photo && !garde ? {base64: etat.photo.base64, type: etat.photo.type, largeur: etat.photo.largeur, hauteur: etat.photo.hauteur} : null,
          photoModule: !!(etat.photo && garde),
          raison: raison || '', exemple: etat.choixExemple ? etat.choixExemple.titre : '', chiffreLu: etat.chiffreLu ? etat.chiffreLu.lu : '', chiffreRetenu: etat.chiffreLu ? etat.chiffreLu.nombre : ''
        }, nomModule).catch(e => bandeau('Photo : ' + e.message));
      }
      if (typeof o.surChange === 'function') { try { o.surChange(res); } catch (err) { console.warn(err); } }
      box.classList.add('pe-fini');
      box.innerHTML = `<div class="pe-resume">${etat.photo ? `<img src="${etat.photo.dataUrl}" alt="">` : ''}<div><b>${esc(o.titre || 'Photo')}</b><span>${etat.photo ? 'Photo prise' : (raison ? 'Sans photo : ' + esc(raison) : 'Sans photo')}${etat.chiffreLu && etat.chiffreLu.nombre !== null ? ' · ' + esc(fr(etat.chiffreLu.nombre, String(etat.chiffreLu.nombre).includes('.') ? 1 : 0)) + (o.unite ? ' ' + esc(o.unite) : '') : ''}${etat.choixExemple ? ' · ressemble à : ' + esc(etat.choixExemple.titre) : ''}</span></div></div>`;
      resolve(res);
    }
  });
}

/* ---------- navigation ---------- */
let vueCourante = 'accueil', moduleCourant = null;
function groupeDe(v) {
  if (MODS[v]) { const g = MODS[v].groupe; return g === 'kevin' ? 'plus' : (GROUPES[g] ? g : 'plus'); }
  return {accueil: 'accueil', alim: 'alim', veaux: 'veaux', sante: 'sante', messages: 'messages'}[v] || 'plus';
}
function modulesDuGroupe(g) { return montres().filter(n => (MODS[n].groupe || 'plus') === g); }
function naviguer(h, params) {
  if (params) PARAMS[h.replace(/^m\//, '')] = params;
  if (location.hash.slice(1) !== h) location.hash = h; else afficher(h);
}
/* anciens noms v0.2 (#pesee, liens de vieux messages) : l'écran qui les a remplacés */
function ancienNom(nom) {
  if (MODS[nom]) return nom;
  return Object.keys(MODS).find(n => (MODS[n].remplace || []).includes(nom)) || nom;
}
function aller(nom, params) {
  nom = String(nom || 'accueil');
  nom = ancienNom(nom);
  if (MODS[nom]) {
    if (!voit(nom)) { bandeau('Tu n\'as pas accès à cet écran. Demande à Kevin.', 'w'); return; }
    const v = versHote(nom, params || {}); return naviguer('m/' + v.nom, v.params);
  }
  if (GROUPES[nom] || ['accueil', 'messages', 'admin', 'appli'].includes(nom)) return naviguer(nom);
  bandeau('Écran inconnu : ' + nom, 'w');
}
function montrerVue(id) {
  $$('.view').forEach(s => s.classList.toggle('hide', s.id !== id));
  scrollTo(0, 0);
  entreePreparer(id);
}
/* refonte V2 : la carte « Préparer » (modules/preparer.js, « Dis ou écris ») en haut de l'écran Préparer seulement ; ailleurs, zone vide.
   Une erreur de la carte ne bloque jamais l'écran. */
function entreePreparer(vue) {
  const z = $('#entreePreparer'); if (!z) return;
  const ici = vue === 'v-module' && moduleCourant === 'preparer';
  z.innerHTML = '';
  const rate = e => { console.warn('Préparer :', e); z.innerHTML = ''; };
  try {
    if (!ici || !U.prenom || !A.preparer || typeof A.preparer.entree !== 'function' || !voit('preparer')) return;
    const r = A.preparer.entree(z, ctxPour('preparer'));
    if (r && typeof r.then === 'function') r.then(null, rate);
  } catch (e) { rate(e); }
}
/* boutons du haut : Ration montre ses écrans rangés ; Refus et l'Accueil n'ont rien ; Veaux et Santé : leur groupe.
   0.7.4 : la Mélangeuse n'a plus d'onglets ; ses écrans rangés (Préparer, Prépa) ont seulement un bouton pour revenir. */
function sousNav(g, actif, titre) {
  const sn = $('#sousNav'), hote = actif ? rangeDans(actif) || actif : '';
  let l = [];
  sn.classList.toggle('ranges', ['melangeuse', 'ration'].includes(hote) || ['veaux', 'sante'].includes(g));   // boutons de 44 px, à la ligne : pas de défilement de côté
  if (hote === 'melangeuse') {
    const c = U.role === 'kevin';                                     // « Contrôle » est la page de Kevin seul
    sn.classList.toggle('hide', actif === hote);
    sn.innerHTML = actif === hote ? '' : `<button type="button" data-retour="${c ? 'controle' : 'melangeuse'}">‹ ${c ? 'Contrôle' : 'Mélangeuse'}</button>`;
    return;
  }
  if (hote === 'ration') l = [hote, ...Object.keys(RANGES).filter(n => voit(n) && rangeDans(n) === hote && !MODS[n].horsMenu)];   // dans l'ordre de RANGES : La semaine, Distribué, Bilan
  else if (g === 'plus' && (actif || titre) && actif !== 'kpi') {
    sn.innerHTML = `<button type="button" data-h="plus">‹ Plus</button><button type="button" aria-current="true" data-h="${actif ? 'm/' + esc(actif) : esc(location.hash.slice(1))}">${esc(actif ? (MODS[actif].titre || actif) : titre)}</button>`;
    sn.classList.remove('hide'); return;
  } else if (['veaux', 'sante'].includes(g)) l = modulesDuGroupe(g);   // groupe « journee » (Équipe, Consignes), messages : pas d'onglets
  sn.classList.toggle('hide', l.length < 2);
  sn.innerHTML = l.map(n => `<button type="button" data-h="m/${esc(n)}" aria-current="${n === actif}">${esc(MODS[n].titre || n)}</button>`).join('');
}
$('#sousNav') && $('#sousNav').addEventListener('click', e => {
  const r = e.target.closest('[data-retour]');
  if (r) return aller('melangeuse', r.dataset.retour === 'controle' ? {page: 'controle', t: Date.now()} : {});
  const b = e.target.closest('[data-h]'); if (b) naviguer(b.dataset.h);
});
/* v0.5.4 : le nom « Arvorik » en haut à gauche ouvre l'Accueil Arvorik (KPI de la ferme) ; sans le module : Ma journée */
$('#bMarque') && $('#bMarque').addEventListener('click', () => { if (!U.prenom) return; if (MODS.kpi && voit('kpi')) aller('kpi'); else naviguer('accueil'); });
function afficher(h) {
  if (!U.prenom) return;
  h = h || 'accueil';
  if (h !== 'm/vaches_voir' && PARAMS.vaches_voir) delete PARAMS.vaches_voir.signaler;   // parti avant que le formulaire s'ouvre : il ne revient pas
  const remplacant = ancienNom(h.replace(/^m\//, ''));
  if (remplacant !== h.replace(/^m\//, '')) { h = 'm/' + remplacant; history.replaceState(null, '', '#' + h); }
  /* d'abord les groupes du bas (« veaux », « sante » sont aussi des noms de modules : le groupe passe avant) */
  if (['alim', 'veaux', 'sante'].includes(h)) {
    const l = modulesDuGroupe(h);
    if (l.length) { const n = l.includes(DERNIER[h]) ? DERNIER[h] : l[0]; history.replaceState(null, '', '#m/' + n); h = 'm/' + n; }
    else return vueVide(h);
  }
  if (!h.startsWith('m/') && MODS[h]) h = 'm/' + h;                 // anciens liens v0.2 (#pesee, #refus…)
  if (h === 'kevin') { const k = modulesDuGroupe('kevin'); h = k.length ? 'm/' + k[0] : 'plus'; }
  if (h === 'admin' && U.role !== 'kevin') h = 'accueil';
  let g;
  if (h.startsWith('m/')) {
    let n = h.slice(2);
    if (voit(n) && rangeDans(n) === 'refus') {          // lien d'un écran fondu dans Refus : l'adresse est remplacée (le retour ne boucle pas)
      const v = versHote(n, PARAMS[n]); n = v.nom; h = 'm/' + n; PARAMS[n] = v.params; history.replaceState(null, '', '#' + h);
    }
    if (!MODS[n] || !voit(n)) { bandeau(MODS[n] ? 'Tu n\'as pas accès à cet écran.' : 'Écran pas encore installé : ' + n, 'w'); history.replaceState(null, '', '#accueil'); return afficher('accueil'); }
    g = groupeDe(n); DERNIER[g] = n; vueCourante = 'module'; moduleCourant = n;
    sousNav(g, n); montrerVue('v-module'); rendreModule(n);
  } else {
    vueCourante = h; moduleCourant = null; g = groupeDe(h);
    sousNav(g, null, {messages: 'Messages', admin: 'Administration', appli: 'Cette appli'}[h]);
    const v = {accueil: 'v-accueil', plus: 'v-plus', messages: 'v-messages', admin: 'v-admin', appli: 'v-appli'}[h] || 'v-accueil';
    montrerVue(v);
    if (h === 'accueil' || !['plus', 'messages', 'admin', 'appli'].includes(h)) rendreAccueil();
    if (h === 'plus') rendrePlus();
    if (h === 'messages') { rendreMessages(); chargerMessages(); }
    if (h === 'admin') rendreAdmin();
    if (h === 'appli') rendreAppli();
  }
  majCourant(h);
  majRation();
  signalerVu(h);
}
/* 0.7.4 : barre du bas : « Refus » à la place de « Ma journée », « Bovins » à la place de « Messages ». Sans le droit : l'ancien bouton. */
function boutonBas(b, v, titre, icone, aria) {
  if (!b || b.dataset.v === v) return;
  b.dataset.v = v;
  b.innerHTML = `${icone}<span${v === 'messages' ? ' id="libMsgBas"' : ''}>${esc(titre)}</span>`;
  if (aria) b.setAttribute('aria-label', aria); else b.removeAttribute('aria-label');
}
function majBarre() {
  if (voit('refus')) boutonBas($('#bBas2'), 'm/refus', 'Refus', MODS.refus.icone || ICONES.module);
  else boutonBas($('#bBas2'), 'accueil', 'Ma journée', ICONES.journee);
  if (voit('vaches_voir')) boutonBas($('#bBas4'), 'm/vaches_voir', 'Bovins', MODS.vaches_voir.icone || ICONES.module, 'Bovins à consulter');
  else boutonBas($('#bBas4'), 'messages', 'Messages', ICONES.messages);
  majPastille();
}
/* messages non lus : sur « Messages » quand ce bouton est dans la barre, sinon sur « Menu » (et toujours sur la ligne Messages du menu) */
let nonLusMontres = 0;
function majPastille() {
  const n = MSG.nonLus, bm = $('#barre [data-v=messages]'), menu = $('#bMenu'), pt = $('#ptMenu');
  if (bm) {
    const lib = $('#libMsgBas'); if (lib) lib.textContent = n ? 'Messages (' + n + ')' : 'Messages';
    bm.setAttribute('aria-label', n ? 'Messages : ' + n + ' non lu(s)' : 'Messages');
  }
  if (pt) { pt.textContent = n || ''; pt.classList.toggle('hide', !n || !!bm); }
  if (menu) { if (n && !bm) menu.setAttribute('aria-label', 'Menu : ' + n + ' message(s) non lu(s)'); else menu.removeAttribute('aria-label'); }
  if (n !== nonLusMontres) { nonLusMontres = n; rendreMenu(); }
}
/* v0.5 : bouton courant de la barre du bas et du menu (tiroir) */
let courant = 'accueil';
function majCourant(h) {
  courant = h;
  majBarre();
  $$('#barre button[data-v]').forEach(b => b.setAttribute('aria-current', String(b.dataset.v === h)));
  rendreMenu();
}
/* historique « qui a regardé quoi » : chaque écran ouvert est signalé à la base (une ligne du journal), sans attendre la réponse.
   Hors réseau : rien (on ne remplit pas la file d'attente avec des consultations). */
let dernierVu = '';
function signalerVu(h) {
  if (!U.prenom || h === 'accueil') return;
  const cle = h + '|' + Math.floor(Date.now() / 5000);
  if (cle === dernierVu) return; dernierVu = cle;
  const d = h.startsWith('m/') ? {module: h.slice(2), ecran: h.slice(2)} : {ecran: h};
  const o = PARAMS[h.replace(/^m\//, '')]; if (o && o.onglet) d.onglet = String(o.onglet);
  /* v0.5.8 : gardé ici et envoyé avec le prochain appel (ancien serveur : un appel « socle.vu » comme avant) */
  if (DEMO) return;
  if (API_VERSION && versionAvant(API_VERSION, '0.5.8')) { transport('socle.vu', d).catch(() => {}); return; }
  d.quand = Date.now(); VUS.push(d); vusGarder();
}
function vueVide(g) {
  vueCourante = g; moduleCourant = null;
  $('#videTitre').textContent = GROUPES[g] || 'Rien ici';
  $('#videTexte').textContent = 'Pas d\'écran ici pour toi. Si tu en as besoin, demande à Kevin.';
  sousNav('', null); montrerVue('v-vide');
  majCourant(g);
}
async function rendreModule(n, redessin) {
  INTERAGI = false; AGE_AFFICHE = 0; sansReseau = false; majAge();
  const hote = $('#v-module'), sec = document.createElement('section');
  sec.className = 'mod mod-' + n; sec.dataset.module = n;
  hote.replaceChildren(sec);
  try { await MODS[n].rendre(sec, Object.assign(ctxPour(n, PARAMS[n]), {redessin: !!redessin})); ouvrirSignalement(n, sec); }
  catch (e) {
    if (actionAbsente(e)) { sec.insertAdjacentHTML('beforeend', carteMajServeur(MODS[n].enAttendant || '')); return; }
    console.error('Module ' + n + ' :', e);
    sec.insertAdjacentHTML('beforeend', `<div class="card mod-erreur"><h3>Cet écran a un problème</h3><p>${esc(e.message || e)}</p><p class="mut">Préviens Kevin. Les autres écrans marchent.</p></div>`);
  }
}
/* « + » › Vache à signaler : le formulaire de « Bovins à consulter » s'ouvre tout de suite. Un vrai toucher de son bouton : l'écran
   sait alors qu'une saisie est commencée et ne se redessine pas par-dessus. */
function ouvrirSignalement(n, sec) {
  const p = PARAMS[n];
  if (n !== 'vaches_voir' || !p || !p.signaler || !sec.isConnected) return;
  delete p.signaler;
  const b = sec.querySelector('[data-act="signaler"]'); if (!b) return;
  b.click();
  /* le haut du formulaire (le numéro) juste sous l'en-tête, qui reste collé en haut de l'écran */
  const c = sec.querySelector('#bv-sig'), haut = $('.haut');
  if (c) { c.style.scrollMarginTop = ((haut ? haut.offsetHeight : 0) + 8) + 'px'; c.scrollIntoView({block: 'start'}); }
}
$$('#barre button[data-v]').forEach(b => b.addEventListener('click', () => { menuOuvrir(false); naviguer(b.dataset.v); }));
document.addEventListener('click', e => {
  const b = e.target.closest('[data-action]'); if (!b || !U.prenom) return;
  const a = b.dataset.action;
  if (a === 'menu') menuOuvrir(!$('#menu').classList.contains('ouvert'));
  else if (a === 'saisie') { menuOuvrir(false); ouvrirSaisies(); }
  else if (a === 'micro') { menuOuvrir(false); ouvrirAssistant(); }
});

/* ---------- v0.5 : menu (tiroir à gauche ; fixe sur ordinateur) ---------- */
function menuOuvrir(o) {
  const m = $('#menu'); if (!m) return;
  m.classList.toggle('ouvert', !!o);
  m.setAttribute('aria-hidden', String(!o && !estOrdinateur()));
  $('#voile').classList.toggle('hide', !o);
  const bm = $('#bMenu'); if (bm) bm.setAttribute('aria-expanded', String(!!o));
  if (o) { rendreMenu(); const f = m.querySelector('.mn[aria-current=true]') || m.querySelector('.mn:not(.mn-pc)'); if (f) f.focus(); }
}
/* v0.6.1 : sur PC (pas de barre du bas), « Nouvelle saisie » et « Assistant » sont en haut du menu fixe : l'en-tête n'a plus que « Arvorik » */
function rendreMenu() {
  const L = $('#menuListe'); if (!L || !U.prenom) return;
  $('#menuQui').textContent = U.prenom + ' · ' + ({kevin: 'Administrateur'}[U.role] || ROLES[U.role] || U.role);
  const ici = courant.startsWith('m/') && rangeDans(courant.slice(2)) ? 'm/' + rangeDans(courant.slice(2)) : courant;   // écran rangé : la ligne de son hôte
  const item = (h, titre, icone, sous, badge) => `<button type="button" class="mn${sous ? ' sous' : ''}" data-mn="${esc(h)}" aria-current="${ici === h}">${icone || ICONES.module}<span>${esc(titre)}</span>${badge ? `<b class="pt">${esc(badge)}</b>` : ''}</button>`;
  const mod = n => item('m/' + n, MODS[n].titre || n, MODS[n].icone, true);
  const act = (a, titre, icone) => `<button type="button" class="mn mn-pc mn-act" data-action="${a}">${icone}<span>${esc(titre)}</span></button>`;
  /* en premier, en gros : les trois écrans de tous les jours ; aucun écran deux fois dans le menu */
  const gros = ['melangeuse', 'refus', 'ration'].filter(n => voit(n)), kpi = voit('kpi');
  const reste = g => modulesDuGroupe(g).filter(n => !MODS[n].accueil && !gros.includes(n) && n !== 'kpi');
  let h = gros.map(n => item('m/' + n, MODS[n].titre || n, MODS[n].icone).replace('class="mn"', 'class="mn mn-gros"')).join('');
  h += act('saisie', 'Nouvelle saisie', ICONES.saisie) + (microCache() ? '' : act('micro', 'Assistant', ICONES.micro));
  if (kpi) h += item('m/kpi', 'Accueil', MODS.kpi.icone);
  h += item('accueil', 'Ma journée', ICONES.journee);
  reste('journee').forEach(n => { h += item('m/' + n, MODS[n].titre || n, MODS[n].icone); });
  ['alim', 'veaux', 'sante', 'plus'].forEach(g => {
    const l = reste(g); if (!l.length) return;
    h += `<div class="mn-groupe">${esc(g === 'plus' ? 'Autres écrans' : GROUPES[g])}</div>` + l.map(mod).join('');
  });
  const k = reste('kevin');
  if (k.length) h += `<div class="mn-groupe">Partie Kevin</div>` + k.map(mod).join('');
  h += `<div class="mn-groupe">Appli</div>` + item('messages', 'Messages', ICONES.messages, true, MSG.nonLus || '')
    + (U.role === 'kevin' ? item('admin', 'Administration', ICONES.admin, true) : '') + item('appli', 'Cette appli', ICONES.appli, true, (nAttente + nRefus + nAutres()) || '');
  L.innerHTML = h;
}
$('#menuListe') && $('#menuListe').addEventListener('click', e => { const b = e.target.closest('[data-mn]'); if (!b) return; if (!estOrdinateur()) menuOuvrir(false); naviguer(b.dataset.mn); });
$('#voile') && $('#voile').addEventListener('click', () => menuOuvrir(false));
$('#menuFermer') && $('#menuFermer').addEventListener('click', () => menuOuvrir(false));
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if ($('#menu') && $('#menu').classList.contains('ouvert')) menuOuvrir(false); if ($('#feuille') && !$('#feuille').classList.contains('hide')) feuilleFermer(); });
if (self.matchMedia) { const mq = matchMedia('(min-width: 1024px)'); const f = () => { const m = $('#menu'); if (m) m.setAttribute('aria-hidden', String(!mq.matches && !m.classList.contains('ouvert'))); }; mq.addEventListener ? mq.addEventListener('change', f) : mq.addListener(f); }

/* ---------- « + » nouvelle saisie ----------
   0.7.4 : cinq gros boutons, toujours dans cet ordre (seulement ceux que la personne peut ouvrir) ; le reste derrière « Autres ».
   « deja » : la même saisie proposée par le module, à ne pas montrer deux fois dans « Autres ». */
const PRINCIPALES = [
  {module: 'bouses', titre: 'Bouses', deja: () => true},
  {module: 'matiere', titre: 'Matière sèche', deja: () => true},
  {module: 'vaches_voir', titre: 'Vache à signaler', params: {signaler: 1}, si: () => voit('sante')},   // sans la santé, on ne peut pas signaler
  {module: 'stocks', titre: 'Inventaire', params: {onglet: 'inventaire'}, deja: x => x.params.onglet === 'inventaire'},
  {module: 'consignes', titre: 'Consigne avec photo', params: {nouveau: 1}, deja: x => !!x.params.nouveau}
];
let SAISIES = [], feuilleNumero = 0, autresMontrees = 0;
const principales = () => PRINCIPALES.filter(x => voit(x.module) && (!x.si || x.si()));
const boutonSaisie = (x, i, gros) => `<button type="button" class="tuile${gros ? ' grosse' : ''}" data-saisie="${i}"><span class="ic">${x.icone || (MODS[x.module] && MODS[x.module].icone) || ICONES.module}</span><span class="tx"><b>${esc(x.titre)}</b>${x.sous ? `<span>${esc(x.sous)}</span>` : ''}</span></button>`;
/* les autres saisies, ajoutées à la suite des gros boutons (les numéros data-saisie se suivent) */
async function autresSaisies(gros, numero) {
  const l = (await saisiesPossibles()).filter(x => !gros.some(g => g.module === x.module && g.deja && g.deja(x)));
  if (numero !== feuilleNumero) return null;                           // la feuille a été fermée ou rouverte entre-temps
  SAISIES = gros.concat(l);
  return l.map((x, i) => boutonSaisie(x, gros.length + i)).join('');
}
async function ouvrirSaisies() {
  const f = $('#feuille'), L = $('#feuilleListe'), numero = ++feuilleNumero, gros = principales();
  SAISIES = gros;
  L.innerHTML = gros.length ? gros.map((x, i) => boutonSaisie(x, i, true)).join('') + '<button type="button" class="btn autres" data-autres aria-expanded="false">Autres</button>'
    : '<div class="card"><p class="mut">Chargement…</p></div>';
  f.classList.remove('hide');
  if (!gros.length) {                                                  // aucun des cinq : la liste entière, tout de suite
    const h = await autresSaisies(gros, numero); if (h === null) return;
    L.innerHTML = h || '<div class="card"><p>Pas de saisie possible pour toi ici. Demande à Kevin.</p></div>';
  }
  const b = L.querySelector('[data-saisie]'); if (b) b.focus();
}
function feuilleFermer() { feuilleNumero++; $('#feuille').classList.add('hide'); }
$('#feuille') && $('#feuille').addEventListener('click', async e => {
  if (e.target.id === 'feuille' || e.target.id === 'feuilleFermer') { feuilleFermer(); return; }
  const a = e.target.closest('[data-autres]');
  if (a) {
    a.disabled = true;
    const h = await autresSaisies(principales(), feuilleNumero); if (h === null || !a.isConnected) return;
    a.outerHTML = h || '<p class="mut">Rien d\'autre pour toi.</p>';
    autresMontrees = Date.now();
    return;
  }
  const b = e.target.closest('[data-saisie]'); if (!b) return;
  /* double toucher sur « Autres » : le 2e tombait sur la saisie apparue sous le doigt */
  if (Date.now() - autresMontrees < 500 && !b.classList.contains('grosse')) return;
  const x = SAISIES[+b.dataset.saisie]; feuilleFermer();
  if (x) aller(x.module, {...x.params, saisie: 1});
});

/* ---------- v0.5 : micro → assistant (module assistant), s'il est installé ----------
   Appelé DIRECTEMENT dans le clic (geste de la personne : sinon le navigateur refuse le micro).
   Micro caché aux nutritionnistes et à ceux pour qui Kevin a décoché l'assistant. */
function microCache() { return U.role === 'nutritionniste' || (!!MODS.assistant && !voit('assistant')); }
function micro() {
  const cache = microCache();
  const b = $('#bMicro'); if (b) b.style.visibility = cache ? 'hidden' : '';
  return !cache;
}
function ouvrirAssistant() {
  if (!micro()) return;
  const ctx = ctxPour('assistant', {depuis: moduleCourant || vueCourante});
  const as = (A.assistant && typeof A.assistant.ouvrir === 'function') ? A.assistant : (A.modules.assistant && typeof A.modules.assistant.ouvrir === 'function' ? A.modules.assistant : null);
  if (!as) { bandeau('Assistant pas encore installé.', 'i'); return; }   // message court, pas d'erreur
  try { const r = as.ouvrir(ctx); if (r && typeof r.catch === 'function') r.catch(e => bandeau('Assistant : ' + e.message)); }
  catch (e) { console.error('Assistant :', e); bandeau('Assistant : ' + e.message); }
}
addEventListener('hashchange', () => afficher(location.hash.slice(1)));

/* ---------- accueil (maquette Main) ---------- */
function tuileHtml(n, t) {
  const m = MODS[n], etat = ['a_faire', 'ok', 'alerte'].includes(t.etat) ? t.etat : '';
  const pil = t.badge !== undefined && t.badge !== null && t.badge !== '' ? t.badge : (etat === 'a_faire' ? 'À faire' : etat === 'ok' ? 'Fait' : '');
  return `<button type="button" class="tuile ${etat}" data-aller="${esc(n)}"><span class="ic">${m.icone || ICONES.module}</span>
    <span class="tx"><b>${esc(t.titre || m.titre || n)}</b>${t.sous ? `<span>${esc(t.sous)}</span>` : ''}</span>${pil !== '' ? `<span class="pil">${esc(pil)}</span>` : ''}</button>`;
}
let rendreAccueilJeton = 0;
async function rendreAccueil() {
  const jeton = ++rendreAccueilJeton;
  INTERAGI = false; AGE_AFFICHE = 0; sansReseau = false; majAge();
  const d = new Date();
  $('#dateJour').textContent = d.toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'}).replace(/^./, c => c.toUpperCase()) + ' · ' + heure(d).replace(':', ' h ');
  $('#bonjour').textContent = 'Bonjour ' + U.prenom;
  $('#accueilSous').textContent = U.role === 'nutritionniste' ? 'Ce que Kevin a ouvert pour toi' : 'Ma journée';
  /* v0.5 : l'accueil est « Ma journée » (module journee, déclaré avec accueil: true).
     Qui a les KPI n'a plus de tuiles d'écrans (le menu suffit) ; les autres (nutritionniste) les gardent, sinon ils n'ont rien. */
  const jr = !!(MODS.journee && MODS.journee.accueil && voit('journee')), sansTuiles = voit('kpi');
  $('#tuilesTitre').classList.toggle('hide', !jr || sansTuiles);
  const pj = jr ? rendreJourneeAccueil(jeton) : (($('#journeeAccueil').replaceChildren()), null);
  const l = sansTuiles ? [] : montres().filter(n => typeof MODS[n].tuile === 'function' && !MODS[n].accueil);
  const box = $('#tuilesAccueil');
  if (!box.children.length || box.dataset.qui !== U.prenom) box.innerHTML = l.map(n => `<div class="tuile charge"><span class="ic">${MODS[n].icone || ICONES.module}</span><span class="tx"><b>${esc(MODS[n].titre || n)}</b><span>…</span></span></div>`).join('');
  box.dataset.qui = U.prenom;
  const res = await Promise.all(l.map(async n => {
    try {
      const t = await Promise.race([Promise.resolve(MODS[n].tuile(ctxPour(n, PARAMS[n]))), attendre(4000).then(() => ({titre: MODS[n].titre, sous: 'pas de réponse pour l\'instant'}))]);
      return t ? tuileHtml(n, t) : '';
    } catch (e) {
      if (actionAbsente(e)) return tuileHtml(n, {titre: MODS[n].titre || n, sous: 'attend la mise à jour du serveur (' + versionServeur() + ')', etat: ''});
      console.error('Tuile ' + n + ' :', e); return tuileHtml(n, {titre: MODS[n].titre || n, sous: 'écran en panne', etat: 'alerte', badge: '!'});
    }
  }));
  if (jeton !== rendreAccueilJeton) return;
  box.innerHTML = sansTuiles ? '' : res.join('') || `<div class="card"><p>${U.role === 'nutritionniste' ? 'Kevin n\'a encore rien ouvert pour toi.' : 'Rien à faire pour l\'instant.'}</p></div>`;
  if (jr) $('#carteTaches').classList.add('hide');   // « Ma journée » remplace la carte v0.2 « Mes tâches du jour »
  else if (A.tachesAccueil) { try { await A.tachesAccueil($('#carteTaches'), ctxPour('taches')); } catch (e) { console.error(e); } }
  if (pj) await pj;
}
async function rendreJourneeAccueil(jeton) {
  const zone = $('#journeeAccueil');
  const sec = document.createElement('section'); sec.className = 'mod mod-journee'; sec.dataset.module = 'journee';
  if (zone.firstElementChild && zone.dataset.qui === U.prenom) { const ancien = zone.firstElementChild; sec.style.minHeight = ancien.offsetHeight + 'px'; }
  zone.dataset.qui = U.prenom; zone.replaceChildren(sec);
  try { await MODS.journee.rendre(sec, ctxPour('journee', PARAMS.journee)); sec.style.minHeight = ''; }
  catch (e) {
    if (actionAbsente(e)) { if (jeton === rendreAccueilJeton) sec.innerHTML = carteMajServeur('les écrans ci-dessous marchent.'); return; }
    console.error('Module journee :', e);
    if (jeton === rendreAccueilJeton) sec.innerHTML = `<div class="card mod-erreur"><h3>Ma journée a un problème</h3><p>${esc(e.message || e)}</p><p class="mut">Préviens Kevin. Les écrans ci-dessous marchent.</p></div>`;
  }
}
document.addEventListener('click', e => { const t = e.target.closest('[data-aller]'); if (t) { e.preventDefault(); aller(t.dataset.aller); } });
/* évènement « arvorik:tuile » {module} : un module a de nouvelles données (sa tuile() est synchrone) → redessiner sa tuile */
document.addEventListener('arvorik:tuile', e => {
  const n = e.detail && e.detail.module;
  if (vueCourante !== 'accueil' || !n || !MODS[n] || !voit(n) || typeof MODS[n].tuile !== 'function') return;
  const la = () => document.querySelector(`#tuilesAccueil [data-aller="${CSS.escape(n)}"]`);
  if (!la()) return;
  Promise.resolve().then(() => MODS[n].tuile(ctxPour(n, PARAMS[n]))).then(t => {
    const b = la(); if (!b) return;
    if (!t) b.remove(); else b.outerHTML = tuileHtml(n, t);
  }).catch(err => { if (!actionAbsente(err)) console.error('Tuile ' + n + ' :', err); });
});

/* ---------- Plus ---------- */
function entree(h, titre, sous, icone, badge) {
  return `<button type="button" class="tuile" data-h2="${esc(h)}"><span class="ic">${icone || ICONES.module}</span><span class="tx"><b>${esc(titre)}</b>${sous ? `<span>${esc(sous)}</span>` : ''}</span>${badge ? `<span class="pil">${esc(badge)}</span>` : ''}</button>`;
}
function rendrePlus() {
  const p = modulesDuGroupe('plus'), k = modulesDuGroupe('kevin');
  $('#plusListe').innerHTML = p.map(n => entree('m/' + n, MODS[n].titre || n, MODS[n].sous || '', MODS[n].icone)).join('') || '';
  $('#plusKevin').classList.toggle('hide', U.role !== 'kevin' && !k.length);
  $('#plusKevin p').textContent = U.role === 'kevin' ? 'Visible par toi seul. Les chiffres sont lus à la demande, jamais gardés sur le téléphone.' : 'Ouvert par Kevin. Les chiffres sont lus à la demande, jamais gardés sur le téléphone.';
  $('#plusKevinListe').innerHTML = k.map(n => entree('m/' + n, MODS[n].titre || n, MODS[n].sous || '', MODS[n].icone)).join('') || '<div class="card"><p class="mut">Le module Partie Kevin n\'est pas encore installé.</p></div>';
  $('#plusAppli').innerHTML = (U.role === 'kevin' ? entree('admin', 'Administration', 'personnes, droits, réglages, photos', ICONES.admin) : '')
    + entree('appli', 'Cette appli', U.prenom + ' · version ' + (CFG.version || '') + ' · saisies en attente' + (DEMO ? ' · mode démo' : ''), ICONES.appli, (nAttente + nRefus + nAutres()) || '');   // v0.6.1 : prénom et version ici (plus dans l'en-tête)
}
document.addEventListener('click', e => { const t = e.target.closest('[data-h2]'); if (t) naviguer(t.dataset.h2); });

/* ---------- Cette appli ---------- */
/* v0.6.3 : ce qui attend, et ce que le serveur a refusé (« À corriger ») : rien ne part à la poubelle sans la personne */
/* v0.6.5 : Kevin relit une saisie d'une autre personne (lecture seule : il refait lui-même ce qui compte) */
function relireSaisie(it) {
  const d = it.donnees || {}, dit = Object.keys(d).filter(k => k[0] !== '_' && d[k] !== null && d[k] !== '' && typeof d[k] !== 'object').map(k => `${k} : ${String(d[k]).slice(0, 200)}`);
  return `<details><summary>${esc(it.qui || 'sans prénom')} · ${esc(new Date(it.cree).toLocaleDateString('fr-FR'))} ${esc(heure(new Date(it.cree)))} · ${esc(libelleSaisie(it))}</summary><div class="mut">${esc(dit.join(' ; '))}${d.photo ? ' ; avec sa photo' : ''}</div></details>`;
}
function rendreFile(l) {
  const z = $('#infoFile'); if (!z) return;
  const refus = l.filter(x => x.refus && aMoi(x)), att = l.filter(x => !x.refus && aMoi(x)), autres = l.filter(x => !aMoi(x));
  z.innerHTML = (IDB.muet() ? '<div class="alert w">La mémoire du téléphone ne répond plus : la liste peut être incomplète. Ferme l\'appli et rouvre-la.</div>' : '') + (refus.length ? `<h3>À corriger : ${refus.length}</h3>` + refus.map(it => `<div class="alert w" data-saisie-refus="${esc(it._id)}"><b>À corriger · ${esc(libelleSaisie(it))}</b>
      <div>Saisie à ${esc(heure(new Date(it.cree)))}${it.donnees && it.donnees.photo ? ', avec sa photo' : ''}. Gardée sur le téléphone.</div><div>Le serveur a répondu : « ${esc(it.refus.message)} »</div>
      <div class="btns deux"><button class="btn p" type="button" data-reessayer="${esc(it._id)}">Réessayer</button><button class="btn" type="button" data-abandon="${esc(it._id)}">Je laisse tomber</button></div></div>`).join('') : '')
    + `<h3>Saisies en attente d'envoi : ${att.length}</h3>` + (att.length ? att.map(it => `<div class="kv"><span>${esc(libelleSaisie(it))}</span><b>${esc(heure(new Date(it.cree)))}</b></div>`).join('') + `<div class="btns"><button class="btn p" type="button" id="bRenvoyer">Renvoyer maintenant</button></div>`
      : `<p class="mut">${refus.length ? 'Le reste est parti.' : 'Tout est envoyé.'}</p>`)
    + (autres.length ? `<div id="fileAutres"><h3>Saisies d'une autre personne : ${autres.length}</h3>` + AUTRES.map(x => `<div class="alert w">${esc(phraseAutres(x))}</div>`).join('')
      + '<p class="mut">Gardées sur ce téléphone, pas envoyées. Rien n\'est effacé.</p>' + (U.role === 'kevin' ? autres.map(relireSaisie).join('') : '') + '</div>' : '');
}
$('#infoFile') && $('#infoFile').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  b.disabled = true;
  try {
    if (b.id === 'bRenvoyer') await viderFile();
    else if (b.dataset.reessayer) await reessayerSaisie(b.dataset.reessayer);
    else if (b.dataset.abandon) await abandonnerSaisie(b.dataset.abandon);
  } catch (x) { bandeau(x.message); }
  rendreFile(await fileAttente.lister());
});
async function rendreAppli() {
  $('#infoAppli').innerHTML = `<span>Connecté</span><b>${esc(U.prenom)} · ${esc(ROLES[U.role] || U.role)}</b><span>Version</span><b>${esc(CFG.version || '')}${API_VERSION ? ' · API ' + esc(API_VERSION) : ''}</b><span>Données</span><b>${DEMO ? 'démo (rien n\'est enregistré)' : 'base de la ferme'}</b><span>Réseau</span><b>${navigator.onLine ? 'oui' : 'non'}</b>`;
  rendreFile(await fileAttente.lister());
  $('#infoConnexion').innerHTML = `<h3>Connexion de ce téléphone</h3><div class="kv"><span>Par</span><b>${esc(MODE_CONNEXION || '—')}</b><span>Appareil</span><b>${esc(nomAppareil())}</b></div>`
    + (DEMO ? '' : `<div class="btns"><button class="btn petit" type="button" id="bDeconnecter">Déconnecter ce téléphone</button></div><p class="mut">Pour te reconnecter, il faudra un nouveau code${U.role === 'kevin' ? ' reçu par mail' : ' de Kevin'}.</p>`);
  const bd = $('#bDeconnecter'); if (bd) bd.addEventListener('click', () => { if (confirm('Déconnecter ce téléphone ?')) { deconnecter(U.role === 'kevin' ? 'Déconnecté. Tape ton adresse mail pour te reconnecter.' : 'Déconnecté. Demande un code à Kevin pour te reconnecter.'); } });
  let ch = $('#infoChrono');
  if (!ch) { ch = document.createElement('div'); ch.className = 'card'; ch.id = 'infoChrono'; $('#infoFile').before(ch); }
  const ap = CHRONO.appels.filter(x => x.source === 'serveur'), moy = ap.length ? Math.round(ap.reduce((a, x) => a + x.ms, 0) / ap.length) : null;
  ch.innerHTML = `<h3>Rapidité</h3><div class="kv"><span>Ouverture de l'appli</span><b>${CHRONO.ouverture ? fr(CHRONO.ouverture / 1000, 1) + ' s' : '—'}</b>`
    + `<span>Réponse du serveur (moyenne)</span><b>${moy !== null ? fr(moy / 1000, 1) + ' s' : '—'}</b><span>Écrans servis par le téléphone</span><b>${CHRONO.appels.filter(x => x.source.startsWith('téléphone')).length} sur ${CHRONO.appels.length}</b></div>`
    + (CHRONO.appels.length ? '<details><summary>Derniers échanges</summary>' + CHRONO.appels.slice(0, 20).map(x => `<div class="kv"><span>${esc(heure(new Date(x.quand)))} · ${esc(x.action)}</span><b>${x.ms ? fr(x.ms / 1000, 1) + ' s · ' : ''}${esc(x.source)}</b></div>`).join('') + '</details>' : '');
  rendreCoutAssistant();   // v0.6.1 : pas attendu (l'écran s'affiche tout de suite)
  $('#infoModules').innerHTML = '<h3>Écrans</h3>' + Object.keys(STATUT).map(n => `<div class="kv"><span>${esc((MODS[n] && MODS[n].titre) || n)}</span><b>${esc(STATUT[n])}${MODS[n] && voit(n) ? '' : MODS[n] ? ' · caché' : ''}</b></div>`).join('');
  const dp = $('#demoPersonnes');
  dp.classList.toggle('hide', !DEMO);
  if (DEMO) dp.innerHTML = '<h3>Démo : voir l\'appli comme…</h3><div class="chips">' + DEMO_ETAT.personnes.map(p => `<button type="button" class="chip" data-demo="${esc(p.prenom)}" aria-pressed="${p.prenom === U.prenom}">${esc(p.prenom)} <small>${esc(ROLES[p.role] || p.role)}</small></button>`).join('') + '</div>';
}
/* v0.6.1 : « Assistant (Claude) : coût du mois » dans « Cette appli », pour Kevin et la direction (réglage sante.v6.direction,
   défaut Xavier) seulement. UN appel (assistant.cout), seulement à l'ouverture de cet écran, jamais au démarrage. Le coût est pris
   sur le crédit déjà compris dans l'abonnement : l'appli ne propose jamais d'ajouter des fonds. Serveur pas à jour ou refus : rien. */
const voitCoutAssistant = () => {
  if (!U) return false;
  if (U.role === 'kevin') return true;
  const n = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const r = reglage('sante.v6.direction', 'Xavier');
  return (Array.isArray(r) ? r : String(r || '').split(/\s*[;,]\s*/)).map(n).filter(Boolean).includes(n(U.prenom));
};
async function rendreCoutAssistant() {
  let c = $('#infoCout');
  if (!voitCoutAssistant()) { if (c) c.remove(); return; }
  if (!c) { c = document.createElement('div'); c.className = 'card'; c.id = 'infoCout'; $('#infoConnexion').before(c); }
  if (!c.dataset.ok) c.innerHTML = '<h3>Assistant (Claude)</h3><p class="mut">Coût du mois : lecture…</p>';
  let r = null;
  try { r = await transport('assistant.cout', {}); } catch (e) { r = null; }
  c = $('#infoCout'); if (!c) return;
  if (!r || r.ok === false) { if (!c.dataset.ok) c.innerHTML = '<h3>Assistant (Claude)</h3><p class="mut">Coût du mois : pas lu pour l\'instant.</p>'; return; }
  const dollars = x => { const v = Number(x) || 0; return (v > 0 && v < 0.01 ? 'moins de 0,01' : fr(v, 2)) + ' $'; };
  const mois = String(r.mois || '').replace(/^(\d{4})-(\d{2})$/, '$2/$1');
  const etat = r.api_active === false ? 'coupé (réglage)' : r.cle_presente === false ? 'pas de clé : les notes sont gardées' : r.pause ? 'en pause : ' + r.pause : 'en marche';
  c.dataset.ok = '1';
  c.innerHTML = `<h3>Assistant (Claude)</h3><div class="kv"><span>Coût de ${esc(mois || 'ce mois-ci')}</span><b>${esc(dollars(r.dollars))}</b>`
    + `<span>Notes lues par Claude</span><b>${esc(String(r.appels || 0))}</b>`
    + `<span>Notes en attente</span><b>${esc(String(r.notes_en_attente || 0))}</b>`
    + `<span>État</span><b class="cout-etat">${esc(etat)}</b></div>`
    + `<p class="mut">Pris sur le crédit déjà compris dans l'abonnement. Rien à payer en plus.</p>`
    + ((r.mois_precedents || []).length ? '<details><summary>Mois d\'avant</summary>' + r.mois_precedents.map(m => `<div class="kv"><span>${esc(String(m.mois || '').replace(/^(\d{4})-(\d{2})$/, '$2/$1'))} · ${esc(String(m.appels || 0))} note(s)</span><b>${esc(dollars(m.dollars))}</b></div>`).join('') + '</details>' : '');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-demo]'); if (b) { const u = new URL(location.href); u.searchParams.set('demo', b.dataset.demo); u.hash = 'accueil'; location.href = u.toString(); } });

/* ---------- Administration (Kevin) ---------- */
let ongletAdmin = 'personnes';
$('#adminOnglets') && $('#adminOnglets').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; ongletAdmin = b.dataset.a; rendreAdmin(); });
async function rendreAdmin() {
  if (U.role !== 'kevin') return;
  $$('#adminOnglets .chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.a === ongletAdmin));
  const C = $('#adminCorps'); C.innerHTML = '<p class="mut">Chargement…</p>';
  try {
    if (ongletAdmin === 'personnes') await adminPersonnes(C);
    if (ongletAdmin === 'droits') await adminDroits(C);
    if (ongletAdmin === 'reglages') await adminReglages(C);
    if (ongletAdmin === 'photos') await adminPhotos(C);
    if (ongletAdmin === 'journal') await adminJournal(C);
    if (ongletAdmin === 'historique') await adminHistorique(C);
  } catch (e) { C.innerHTML = `<div class="alert b">${esc(e.message)}</div>`; }
}
const optionsRoles = r => Object.keys(ROLES).map(k => `<option value="${k}"${k === r ? ' selected' : ''}>${esc(ROLES[k])}</option>`).join('');
const quandCourt = iso => { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? String(iso) : d.toLocaleDateString('fr-FR', {day: '2-digit', month: '2-digit'}) + ' ' + heure(d); };
async function adminPersonnes(C) {
  const r = await transport('socle.personnes', {});
  const ancien = r.ancienLien !== false;
  C.innerHTML = `<div class="card"><h3>Personnes</h3><p class="mut">« Faire entrer » donne un code à 6 chiffres : la personne le tape sur son téléphone. En secours, elle peut se connecter avec SON adresse mail, si elle est écrite ici.</p>${(r.personnes || []).map(p => `<div class="adm-pers" data-p="${esc(p.prenom)}">
      <div class="adm-ligne"><div class="t"><b>${esc(p.prenom)}</b><small>${p.actif === false ? 'coupé' : 'actif'} · ${(p.appareils || []).filter(a => a.actif).length} téléphone(s)</small></div>
      <select aria-label="Rôle de ${esc(p.prenom)}" data-role>${optionsRoles(p.role)}</select>
      ${ancien ? '<button class="btn petit" type="button" data-lien>Lien</button>' : ''}
      <button class="btn petit" type="button" data-actif="${p.actif === false ? 'oui' : 'non'}">${p.actif === false ? 'Activer' : 'Couper'}</button></div>
      ${p.actif !== false && p.role !== 'kevin' ? `<button class="btn p adm-entrer" type="button" data-entrer>Faire entrer ${esc(p.prenom)}</button><div data-code></div>` : ''}
      <div class="adm-mail"><input class="champ" type="email" autocomplete="off" aria-label="Adresse mail de ${esc(p.prenom)}" placeholder="adresse mail (pour le code)" value="${esc(p.mail || '')}" data-mail><button class="btn petit p" type="button" data-mailok>OK</button></div>
      ${(p.appareils || []).map(a => `<div class="adm-app${a.actif ? '' : ' retire'}"><span>${esc(a.appareil)} · depuis le ${esc(quandCourt(a.cree))} · vu le ${esc(quandCourt(a.dernier))}${a.actif ? '' : ' · retiré'}</span>${a.actif ? `<button class="btn petit" type="button" data-retirer="${esc(a.id)}">Retirer</button>` : ''}</div>`).join('')}
    </div>`).join('')}
    <div id="admLien"></div></div>
    <div class="card"><h3>Ajouter une personne</h3><label for="admPrenom">Prénom</label><input id="admPrenom" class="champ" maxlength="40" autocomplete="off">
      <label for="admMailNv">Adresse mail</label><input id="admMailNv" class="champ" type="email" autocomplete="off" placeholder="facultatif, en secours">
      <label for="admRole">Rôle</label><select id="admRole" class="champ">${optionsRoles('salarie')}</select>
      <div class="btns"><button class="btn p" type="button" id="admAjout">Ajouter</button></div><div id="admMsg"></div>
      <p class="mut">Ensuite, touche « Faire entrer » à côté de son prénom. « Retirer » un téléphone : il faudra un nouveau code pour revenir.${ancien ? ' Ancien lien personnel : encore accepté (réglage acces.ancien_lien).' : ' Anciens liens personnels : coupés.'}</p></div>`;
  const montrerLien = (prenom, lien) => { $('#admLien').innerHTML = `<div class="alert i"><b>Lien de ${esc(prenom)}</b><div class="adm-lien">${esc(lien)}</div><button class="btn petit" type="button" id="admCopier">Copier</button></div>`; $('#admCopier').addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(lien).then(() => bandeau('Lien copié.', 'o')).catch(() => {}); }); };
  C.querySelectorAll('.adm-pers').forEach(li => {
    const prenom = li.dataset.p;
    li.querySelector('[data-role]').addEventListener('change', async e => { try { await api('socle.personne_ecrire', {prenom, role: e.target.value, _ecriture: true}); bandeau('Rôle de ' + prenom + ' changé.', 'o'); } catch (x) { bandeau(x.message); } });
    const be = li.querySelector('[data-entrer]'); if (be) be.addEventListener('click', () => faireEntrer(prenom, li, C));
    const bl = li.querySelector('[data-lien]'); if (bl) bl.addEventListener('click', async () => { try { const r2 = await transport('socle.lien', {prenom, appli: BASE_APPLI}); montrerLien(prenom, r2.lien); } catch (x) { bandeau(x.message); } });
    li.querySelector('[data-actif]').addEventListener('click', async e => { try { await api('socle.personne_ecrire', {prenom, actif: e.target.dataset.actif === 'oui', _ecriture: true}); adminPersonnes(C); } catch (x) { bandeau(x.message); } });
    li.querySelector('[data-mailok]').addEventListener('click', async () => {
      const mail = li.querySelector('[data-mail]').value.trim();
      if (mail && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(mail)) { bandeau('Adresse mail pas valable.'); return; }
      try { await transport('socle.personne_ecrire', {prenom, mail, _ecriture: true}); bandeau('Adresse de ' + prenom + (mail ? ' enregistrée.' : ' effacée.'), 'o'); } catch (x) { bandeau(x.message); }
    });
    li.querySelectorAll('[data-retirer]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Retirer ce téléphone ? ' + prenom + ' aura besoin d\'un nouveau code pour revenir.')) return;
      try { await transport('socle.appareil_retirer', {id: b.dataset.retirer, _ecriture: true}); bandeau('Téléphone retiré.', 'o'); adminPersonnes(C); } catch (x) { bandeau(x.message); }
    }));
  });
  $('#admAjout').addEventListener('click', async () => {
    const prenom = $('#admPrenom').value.trim(), mail = $('#admMailNv').value.trim();
    if (!/^[\p{L} '-]{2,40}$/u.test(prenom)) { $('#admMsg').innerHTML = '<div class="alert b">Écris un prénom (lettres seulement).</div>'; return; }
    if (mail && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(mail)) { $('#admMsg').innerHTML = '<div class="alert b">Adresse mail pas valable.</div>'; return; }
    try { const r2 = await transport('socle.personne_ecrire', {prenom, role: $('#admRole').value, mail, nouveau: true, appli: BASE_APPLI, _ecriture: true}); await adminPersonnes(C); if (r2.lien) montrerLien(prenom, r2.lien); chargerPersonnes(); }
    catch (x) { $('#admMsg').innerHTML = `<div class="alert b">${esc(x.message)}</div>`; }
  });
}
/* v0.6.5 : Kevin donne un code à une personne. Direct au serveur (jamais en file), montré ici seulement, jamais gardé sur le téléphone. */
let minuterieCode = null;
async function faireEntrer(prenom, li, C) {
  const b = li.querySelector('[data-entrer]'), z = li.querySelector('[data-code]');
  clearTimeout(minuterieCode); C.querySelectorAll('[data-code]').forEach(x => { x.innerHTML = ''; });   // un seul code en cours : l'ancien ne vaut plus
  b.disabled = true; z.innerHTML = '<p class="mut">Code en préparation…</p>';
  try {
    const r = await transport('socle.code_entree', {prenom, _ecriture: true}), min = Number(r.minutes) || 15;
    if (!r.code) throw new Error('Réponse incomplète : recommence.');
    z.innerHTML = `<div class="alert i"><b>Code pour ${esc(r.prenom || prenom)}</b><div class="adm-code">${esc(r.code)}</div>
      <div>Il marche ${esc(min)} minutes, une seule fois. Si tu en refais un, celui-ci ne vaut plus.</div>
      <div><b>Sur iPhone :</b> 1. Ajoute l'icône. 2. Ouvre-la. 3. Tape le code.</div><div class="adm-lien">${esc(BASE_APPLI)}</div></div>`;
    minuterieCode = setTimeout(() => { z.innerHTML = '<p class="mut">Le code est trop vieux. Refais-en un si besoin.</p>'; }, min * 60000);
  } catch (x) {
    z.innerHTML = `<div class="alert b">${esc(actionAbsente(x) ? 'Le serveur n\'est pas encore à jour : pas de code possible pour l\'instant. Le mail marche toujours.' : x instanceof ErreurReseau ? 'Pas de réseau : il en faut pour faire un code.' : x.message)}</div>`;
  } finally { b.disabled = false; }
}
let droitsVue = {mode: 'personne', choix: ''};
async function adminDroits(C) {
  const r = await transport('socle.droits', {});
  const table = r.table || {};           // {prenom: {module: true|false}}
  const pers = (r.personnes || PERSONNES).filter(p => p.role !== 'kevin');
  const nutriOk = n => MODS[n].groupe !== 'kevin' || (Array.isArray(MODS[n].roles) && MODS[n].roles.includes('nutritionniste'));
  const mods = ORDRE.filter(nutriOk);
  const proposable = (p, n) => MODS[n].groupe !== 'kevin' || p.role === 'nutritionniste';
  if (droitsVue.mode === 'personne' && !pers.some(p => p.prenom === droitsVue.choix)) droitsVue.choix = pers[0] ? pers[0].prenom : '';
  if (droitsVue.mode === 'module' && !mods.includes(droitsVue.choix)) droitsVue.choix = mods[0] || '';
  const effectif = (p, n) => voit(n, {...p, responsable: p.role === 'responsable' || listeResponsables().some(x => nrmPrenom(x) === nrmPrenom(p.prenom))}, table[p.prenom] || {});
  const explicite = (p, n) => table[p.prenom] && (table[p.prenom][n] === true || table[p.prenom][n] === false);
  let lignes = '';
  if (droitsVue.mode === 'personne') {
    const p = pers.find(x => x.prenom === droitsVue.choix);
    lignes = p ? mods.filter(n => proposable(p, n)).map(n => `<label class="adm-droit"><span><b>${esc(MODS[n].titre || n)}</b><small>${esc(GROUPES[MODS[n].groupe] || 'Plus')}${explicite(p, n) ? ' · coché par toi' : ' · par défaut (' + esc(ROLES[p.role] || p.role) + ')'}</small></span><input type="checkbox" data-p="${esc(p.prenom)}" data-m="${esc(n)}"${effectif(p, n) ? ' checked' : ''}></label>`).join('') : '<p class="mut">Personne à régler.</p>';
  } else {
    const n = droitsVue.choix;
    lignes = n ? pers.filter(p => proposable(p, n)).map(p => `<label class="adm-droit"><span><b>${esc(p.prenom)}</b><small>${esc(ROLES[p.role] || p.role)}${explicite(p, n) ? ' · coché par toi' : ' · par défaut'}</small></span><input type="checkbox" data-p="${esc(p.prenom)}" data-m="${esc(n)}"${effectif(p, n) ? ' checked' : ''}></label>`).join('') : '';
  }
  C.innerHTML = `<div class="card"><h3>Qui voit quel écran</h3>
    <div class="chips"><button type="button" class="chip" data-dm="personne" aria-pressed="${droitsVue.mode === 'personne'}">Par personne</button><button type="button" class="chip" data-dm="module" aria-pressed="${droitsVue.mode === 'module'}">Par écran</button></div>
    <select class="champ" id="admDroitChoix" aria-label="Choix">${droitsVue.mode === 'personne' ? pers.map(p => `<option${p.prenom === droitsVue.choix ? ' selected' : ''}>${esc(p.prenom)}</option>`).join('') : mods.map(n => `<option value="${esc(n)}"${n === droitsVue.choix ? ' selected' : ''}>${esc(MODS[n].titre || n)}</option>`).join('')}</select>
    <div>${lignes}</div>
    <p class="mut">Coché = la personne voit l'écran. La Partie Kevin n'est jamais montrée aux salariés ; un nutritionniste la voit seulement si tu coches.</p></div>`;
  C.querySelectorAll('[data-dm]').forEach(b => b.addEventListener('click', () => { droitsVue = {mode: b.dataset.dm, choix: ''}; adminDroits(C); }));
  $('#admDroitChoix').addEventListener('change', e => { droitsVue.choix = e.target.value; adminDroits(C); });
  C.querySelectorAll('input[data-m]').forEach(i => i.addEventListener('change', async () => {
    try { await api('socle.droit_ecrire', {prenom: i.dataset.p, module: i.dataset.m, voit: i.checked, _ecriture: true}); bandeau('Enregistré.', 'o'); adminDroits(C); }
    catch (x) { bandeau(x.message); i.checked = !i.checked; }
  }));
}
async function adminReglages(C) {
  const r = await transport('socle.reglages', {});
  const lignes = {};
  (r.liste || []).forEach(x => { lignes[x.cle] = x; });
  Object.keys(REGISTRE).forEach(k => { if (!lignes[k]) lignes[k] = {cle: k, valeur: '', description: REGISTRE[k].titre, module: REGISTRE[k].module}; });
  /* chargement : consignes et écarts ont leur carte, en haut ; la clé brute n'est alors plus dans la liste */
  const cleCh = 'melangeuse.consignes_chargement', zoneCh = document.createElement('div'), gardeCh = (lignes[cleCh] || {}).valeur || '';
  const carteCh = !!A.reglagesChargement && A.reglagesChargement.poser(zoneCh, {
    lire: () => gardeCh,
    /* envoi direct, jamais par la file : sans réseau, Kevin doit lire « Pas enregistré » */
    ecrire: async o => {
      const valeur = JSON.stringify(o);
      await transport('socle.reglage_ecrire', {cle: cleCh, valeur, description: 'Chargement : consignes et écarts', module: 'melangeuse', _ecriture: true, _id: uid(), _qui: U.prenom, _cree: Date.now()});
      apresEcriture(); REGLAGES[cleCh] = valeur;
      try { const p = JSON.parse(store.get('arvorik_profil')); if (!DEMO && p) { p.reglages[cleCh] = valeur; store.set('arvorik_profil', JSON.stringify(p)); } } catch (e) {}
    }});
  if (carteCh) delete lignes[cleCh];
  const parModule = {};
  Object.values(lignes).forEach(x => { const m = x.module || x.cle.split('.')[0]; (parModule[m] = parModule[m] || []).push(x); });
  C.innerHTML = Object.keys(parModule).sort().map(m => `<div class="card"><h3>${esc((MODS[m] && MODS[m].titre) || m)}</h3>${parModule[m].sort((a, b) => a.cle.localeCompare(b.cle)).map(x => {
    const reg = REGISTRE[x.cle], def = reg ? texteReglage(reg.defaut) : '', defT = reg && reg.defautTexte ? reg.defautTexte : (def !== '' ? 'par défaut : ' + def : '');
    return `<div class="adm-reg" data-cle="${esc(x.cle)}"><label for="rg-${esc(x.cle)}">${esc(x.description || (reg && reg.titre) || x.cle)}</label><small class="mut">${esc(x.cle)}${defT ? ' · ' + esc(defT) : ''}${x.modifie_par ? ' · changé par ' + esc(x.modifie_par) + ' le ' + esc(x.modifie_le || '') : ''}</small>
      <div class="adm-reg-l">${/^\s*[\[{]/.test(x.valeur || '') || String(x.valeur || '').length > 120
        ? `<textarea id="rg-${esc(x.cle)}" class="champ adm-json" rows="4" spellcheck="false">${esc(x.valeur)}</textarea>`
        : `<input id="rg-${esc(x.cle)}" class="champ" value="${esc(x.valeur)}" placeholder="${esc(def || (reg && reg.defautTexte) || '')}">`}<button class="btn petit p" type="button">OK</button></div></div>`;
  }).join('')}</div>`).join('') + '<p class="mut">Vide = valeur par défaut (option « proposé » du formulaire). Jamais de prix ici.</p>';
  if (carteCh) C.prepend(zoneCh);
  C.querySelectorAll('.adm-reg').forEach(d => d.querySelector('button').addEventListener('click', async () => {
    const cle = d.dataset.cle, valeur = d.querySelector('input, textarea').value.trim();
    /* v0.5 : un réglage JSON (plan lacté, tâches de Ma journée…) doit rester du JSON valable ; il n'est plus coupé à 1 000 caractères */
    if (/^[\[{]/.test(valeur)) { try { JSON.parse(valeur); } catch (e) { bandeau('JSON pas valable : rien n\'est changé (' + e.message + ').'); return; } }
    try { await api('socle.reglage_ecrire', {cle, valeur, description: (REGISTRE[cle] && REGISTRE[cle].titre) || '', module: (REGISTRE[cle] && REGISTRE[cle].module) || '', _ecriture: true}); REGLAGES[cle] = valeur; bandeau('Réglage enregistré.', 'o'); }
    catch (x) { bandeau(x.message); }
  }));
}
async function adminPhotos(C) {
  const r = await transport('socle.photos', {});
  const L = r.lignes || [];
  const sans = L.filter(x => !x.fichier);
  C.innerHTML = `<div class="card"><h3>Étapes sans photo (${sans.length})</h3>${sans.length ? sans.map(x => `<div class="adm-ligne"><div class="t"><b>${esc(x.prenom)} · ${esc(x.raison)}</b><small>${esc(x.quand)} · ${esc(x.module)}${x.cle ? ' / ' + esc(x.cle) : ''}${x.ref ? ' · ' + esc(x.ref) : ''}</small></div></div>`).join('') : '<p class="mut">Aucune.</p>'}</div>
    <div class="card"><h3>Dernières photos (${L.length - sans.length})</h3>${L.filter(x => x.fichier).slice(0, 40).map(x => `<div class="adm-ligne"><div class="t"><b>${esc(x.prenom)} · ${esc(x.module)}${x.cle ? ' / ' + esc(x.cle) : ''}</b><small>${esc(x.quand)}${x.ref ? ' · ' + esc(x.ref) : ''}${x.exemple ? ' · ressemble à ' + esc(x.exemple) : ''}${x.chiffreRetenu !== '' && x.chiffreRetenu !== undefined ? ' · chiffre ' + esc(x.chiffreRetenu) : ''}</small></div>${x.lienDrive ? `<a class="btn petit" href="${esc(x.lienDrive)}" target="_blank" rel="noopener">Voir</a>` : ''}</div>`).join('') || '<p class="mut">Aucune.</p>'}
    <p class="mut">Les photos sont dans ton Drive (dossier « ${esc(reglage('photos.dossier', 'Arvorik – photos appli'))} »), jamais sur GitHub.</p></div>`;
}
async function adminJournal(C, filtre = 'nutritionnistes') {
  const r = await transport('socle.journal', {filtre});
  C.innerHTML = `<div class="card"><div class="chips"><button type="button" class="chip" data-jf="nutritionnistes" aria-pressed="${filtre === 'nutritionnistes'}">Nutritionnistes</button><button type="button" class="chip" data-jf="" aria-pressed="${filtre === ''}">Tout</button></div>
    ${(r.parPersonne || []).length ? '<div class="kv">' + r.parPersonne.map(p => `<span>${esc(p.prenom)}</span><b>${esc(p.nb)} consultation(s)</b>`).join('') + '</div>' : ''}
    <div class="adm-journal">${(r.lignes || []).map(l => `<div><time>${esc(l.quand)}</time><b>${esc(l.prenom)}</b> · ${esc(l.action)}${l.detail ? ' · ' + esc(l.detail) : ''}</div>`).join('') || '<p class="mut">Rien pour l\'instant.</p>'}</div></div>`;
  C.querySelectorAll('[data-jf]').forEach(b => b.addEventListener('click', () => adminJournal(C, b.dataset.jf)));
}
/* Administration › Historique (v0.4) : tout ce qui a été fait ET regardé, filtré par personne, module, dates, type */
const histo = {prenom: '', module: '', du: '', au: '', type: '', role: '', avant: 0};
const MODULES_SOCLE = {socle: 'Accueil, écrans, administration', messages: 'Messages', photos: 'Photos', images: 'Images de comparaison', auth: 'Connexion', 'v0.2': 'Écrans v0.2'};
async function adminHistorique(C, plus) {
  if (!plus) histo.avant = 0;
  const r = await transport('socle.historique', {prenom: histo.prenom, module: histo.module, du: histo.du, au: histo.au, type: histo.type, role: histo.role, avant: histo.avant, max: 150});
  const pers = [...new Set([...(r.personnes || []), ...PERSONNES.map(p => p.prenom)])].sort();
  const mods = [...Object.keys(MODS).filter(n => !A.integres[n]).map(n => [n, MODS[n].titre || n]), ...Object.entries(MODULES_SOCLE)];
  const opt = (v, t, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`;
  const lignes = (r.lignes || []).map(l => `<div><time>${esc(l.quand)}</time><b>${esc(l.prenom)}</b><span class="ty ${l.type === 'écriture' ? 'ecriture' : l.type === 'connexion' ? 'connexion' : ''}">${esc(l.type || '—')}</span> · ${esc(l.action)}${l.objet ? ' · ' + esc(l.objet) : ''}${l.photo ? ' · photo : ' + esc(l.photo) : ''}
    <small>${esc(l.appareil || '')}${l.module ? ' · ' + esc(l.module) : ''}${l.detail ? ' · ' + esc(l.detail) : ''}</small></div>`).join('');
  const liste = `${lignes || '<p class="mut">Rien pour ces filtres.</p>'}`;
  if (plus) { const h = $('#admHist'); h.insertAdjacentHTML('beforeend', liste); $('#admPlus').classList.toggle('hide', !r.suite); return; }
  C.innerHTML = `<div class="card"><h3>Historique</h3><p class="mut">Tout est gardé : saisies, corrections, photos, et chaque écran ouvert. Rien ne s'efface.</p>
    <div class="adm-filtres">
      <label>Personne<select class="champ" data-hf="prenom">${opt('', 'Tout le monde', histo.prenom)}${pers.map(p => opt(p, p, histo.prenom)).join('')}</select></label>
      <label>Module<select class="champ" data-hf="module">${opt('', 'Tous', histo.module)}${mods.map(([v, t]) => opt(v, t, histo.module)).join('')}</select></label>
      <label>Du<input class="champ" type="date" data-hf="du" value="${esc(histo.du)}"></label>
      <label>Au<input class="champ" type="date" data-hf="au" value="${esc(histo.au)}"></label>
      <label>Type<select class="champ" data-hf="type">${opt('', 'Tout', histo.type)}${opt('lecture', 'Consultations', histo.type)}${opt('écriture', 'Saisies et corrections', histo.type)}${opt('connexion', 'Connexions', histo.type)}</select></label>
      <label>Rôle<select class="champ" data-hf="role">${opt('', 'Tous', histo.role)}${Object.keys(ROLES).map(k => opt(k, ROLES[k], histo.role)).join('')}</select></label>
    </div>
    <div class="btns deux"><button class="btn p" type="button" id="admHistVoir">Voir</button><button class="btn" type="button" id="admHistRaz">Effacer les filtres</button></div></div>
    <div class="card"><div class="adm-hist" id="admHist">${liste}</div><div class="btns"><button class="btn petit${r.suite ? '' : ' hide'}" type="button" id="admPlus">Plus ancien</button></div></div>`;
  C.querySelectorAll('[data-hf]').forEach(i => i.addEventListener('change', () => { histo[i.dataset.hf] = i.value; }));
  $('#admHistVoir').addEventListener('click', () => adminHistorique(C).then(() => { const h = $('#admHist'); if (h) h.scrollIntoView({block: 'start'}); }).catch(e => bandeau(e.message)));
  $('#admHistRaz').addEventListener('click', () => { Object.assign(histo, {prenom: '', module: '', du: '', au: '', type: '', role: ''}); adminHistorique(C).catch(e => bandeau(e.message)); });
  $('#admPlus').addEventListener('click', () => { histo.avant += 150; adminHistorique(C, true).catch(e => bandeau(e.message)); });
}
async function chargerPersonnes() { try { const r = await transport('socle.personnes_simple', {}); PERSONNES = r.personnes || PERSONNES; } catch (e) {} }

/* ---------- mode démo du socle ---------- */
const ilYa = min => { const d = new Date(Date.now() - min * 60000); return d.toLocaleDateString('fr-FR', {day: '2-digit', month: '2-digit'}) + ' ' + heure(d); };
const DEMO_ETAT = {
  personnes: [{prenom: 'Kevin', role: 'kevin', actif: true}, {prenom: 'Xavier', role: 'salarie', actif: true}, {prenom: 'Matteo', role: 'chauffeur', actif: true},
    {prenom: 'Alexis', role: 'salarie', actif: true}, {prenom: 'Kerian', role: 'salarie', actif: true}, {prenom: 'Elise', role: 'salarie', actif: true},
    {prenom: 'Baptiste', role: 'salarie', actif: true}, {prenom: 'Vitalac', role: 'nutritionniste', actif: true}],
  droits: {},
  reglages: {},
  messages: [
    {id: 'd1', date: Date.now() - 50 * 60000, de: 'Kevin', a: 'tous', texte: 'Version 0.5 de l\'appli (semaine de test) : dites-moi ce qui ne va pas.', lien: '', luPar: []},
    {id: 'd2', date: Date.now() - 20 * 60000, de: 'Xavier', a: 'kevin', texte: 'La 4521 boite de l\'arrière gauche, je l\'ai notée.', lien: 'sante', luPar: []}
  ],
  photos: [{id: 'p1', date: Date.now() - 90 * 60000, prenom: 'Alexis', module: 'sante', cle: 'temperature', ref: '4521', fichier: '', raison: 'Animal dangereux', exemple: '', chiffreLu: '', chiffreRetenu: 39.2}],
  /* démo : adresses inventées (domaine .invalid : n'existe pas) ; aucune vraie adresse dans le dépôt */
  mails: {Kevin: 'kevin@ferme-demo.invalid', Xavier: 'xavier@ferme-demo.invalid', Matteo: 'matteo@ferme-demo.invalid'},
  appareils: [{id: 'a1b2c3d4e5', prenom: 'Matteo', appareil: 'Android · Chrome, appli installée', cree: new Date(Date.now() - 3 * 864e5).toISOString(), dernier: new Date(Date.now() - 2 * 3600e3).toISOString(), actif: true},
    {id: 'f6e5d4c3b2', prenom: 'Xavier', appareil: 'iPhone · Safari, appli installée', cree: new Date(Date.now() - 2 * 864e5).toISOString(), dernier: new Date(Date.now() - 600e3).toISOString(), actif: true}],
  journal: [
    {date: Date.now() - 180 * 60000, prenom: 'Matteo', role: 'chauffeur', appareil: 'Android · Chrome, appli installée', module: 'auth', action: 'auth.connexion', type: 'connexion', objet: '', photo: '', detail: 'connecté : nouvel appareil enregistré'},
    {date: Date.now() - 95 * 60000, prenom: 'Matteo', role: 'chauffeur', appareil: 'Android · Chrome, appli installée', module: 'gnr', action: 'gnr.plein', type: 'écriture', objet: 'machine 6R1', photo: 'oui (2)', detail: 'gnr.plein : 6R1 180 L'},
    {date: Date.now() - 40 * 60000, prenom: 'Xavier', role: 'salarie', appareil: 'iPhone · Safari, appli installée', module: 'sante', action: 'socle.vu', type: 'lecture', objet: 'ecran sante', photo: '', detail: ''},
    {date: Date.now() - 30 * 60000, prenom: 'Vitalac', role: 'nutritionniste', appareil: 'ancien lien personnel', module: 'socle', action: 'socle.demarrer', type: 'lecture', objet: '', photo: '', detail: ''}]
};
try { const g = JSON.parse(sessionStorage.getItem('arvorik_demo') || 'null'); if (g && DEMO) Object.assign(DEMO_ETAT, g); } catch (e) {}
const demoGarder = () => { try { sessionStorage.setItem('arvorik_demo', JSON.stringify(DEMO_ETAT)); } catch (e) {} };
function demoUtilisateur() {
  const p = DEMO_ETAT.personnes.find(x => x.prenom.toLowerCase() === String(demoParam || '').toLowerCase()) || DEMO_ETAT.personnes[0];
  return p;
}
function demoMessagesPour(u) {
  const pour = m => m.de === u.prenom || m.a === u.prenom || m.a === 'tous' || m.a === u.role || (m.a === 'salarie' && u.role === 'chauffeur');
  const liste = DEMO_ETAT.messages.filter(pour).filter(m => !/^Appli/i.test(m.de) || /^URGENT\b/.test(m.texte)).sort((a, b) => b.date - a.date).map(m => ({id: m.id, de: m.de, a: m.a, texte: m.texte, lien: m.lien, quand: ilYa((Date.now() - m.date) / 60000), lu: m.de === u.prenom || m.luPar.includes(u.prenom)}));
  return {liste, nonLus: liste.filter(m => !m.lu).length};
}
/* démo : quelques catégories du catalogue réel, avec la colonne « valeur » (images dessinées, pas les vraies) */
const DEMO_CATALOGUE = {
  bouses: [['Bouse normale', 'normales'], ['Diarrhée', 'liquides (diarrhée)'], ['Bouse sèche', 'rares, sèches ou collantes']],
  cmt: [['CMT négatif', 'négatif'], ['CMT +', '+'], ['CMT ++', '++'], ['CMT +++', '+++']],
  lait_premiers_jets: [['Lait normal', 'normal'], ['Grumeaux', 'gros_grumeaux'], ['Lait aqueux', 'aqueux'], ['Sang', 'sang']],
  boiterie_locomotion: [['Note 1', '1'], ['Note 3', '3'], ['Note 5', '5']],
  lecteurs: [['Thermomètre : photographier l’écran', ''], ['Lecteur BHB : photographier l’écran', '']],
  pieds_lesions: [['Pied : exemple 1', ''], ['Pied : exemple 2', '']],
  refus_auge: [['Refus bons', ''], ['Refus qui chauffent', ''], ['Auge vide', '']]
};
const demoImg = (titre, coul) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220"><rect width="320" height="220" fill="${coul}"/><text x="160" y="118" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#fff">${titre.replace(/[<&]/g, '')}</text></svg>`);
async function demoRepondre(action, d) { try { return await demoRepondre0(action, d); } finally { demoGarder(); } }
async function demoRepondre0(action, d) {
  const u = demoUtilisateur();
  const kevin = () => { if (u.role !== 'kevin') throw new ErreurApi('Réservé à Kevin.'); };
  const [pre, act] = action.includes('.') ? action.split('.', 2) : ['', action];
  /* démo : même historique que la base (une ligne par appel, lecture comprise ; pas la relève automatique des messages) */
  if (!(d && d._auto && action === 'socle.messages')) {
    const objet = ['numero', 'animal', 'vache', 'ref', 'machine', 'lot', 'tournee', 'categorie', 'onglet', 'ecran', 'prenom', 'id'].map(k => d && d[k] !== undefined && d[k] !== '' && typeof d[k] !== 'object' ? k + ' ' + String(d[k]).slice(0, 60) : '').find(Boolean) || '';
    const nPh = d ? Object.values(d).filter(v => v && typeof v === 'object' && v.base64).length : 0;
    DEMO_ETAT.journal.unshift({date: Date.now(), prenom: u.prenom, role: u.role, appareil: 'démo', module: action === 'socle.vu' && d.module ? d.module : (LEGACY.includes(action) ? 'v0.2' : pre), action,
      type: d && d._ecriture ? 'écriture' : 'lecture', objet, photo: nPh ? 'oui' + (nPh > 1 ? ' (' + nPh + ')' : '') : (d && d.raison ? 'non : ' + d.raison : ''), detail: ''});
    if (DEMO_ETAT.journal.length > 400) DEMO_ETAT.journal.length = 400;
  }
  switch (action) {
    case 'socle.demarrer': {
      /* démo : la semaine de test ne s'applique que si le réglage est posé dans la démo (Administration › Réglages) */
      const st = DEMO_ETAT.reglages['acces.semaine_test'];
      if (st && !/^(non|tous|aucun)$/i.test(String(st).trim()) && u.role !== 'kevin' && !String(st).split(/\s*;\s*/).some(x => nrmPrenom(x) === nrmPrenom(u.prenom)))
        throw new ErreurApi('Semaine de test : l\'appli est ouverte à ' + String(st).split(/\s*;\s*/).join(' et ') + ' seulement. Kevin te dira quand elle s\'ouvre pour toi.', {ok: false, semaineTest: true});
      const resp = String(DEMO_ETAT.reglages['equipe.responsables'] || 'Xavier').split(/\s*;\s*/);
      return {ok: true, utilisateur: {prenom: u.prenom, role: u.role, responsable: u.role === 'kevin' || resp.some(x => nrmPrenom(x) === nrmPrenom(u.prenom))}, droits: DEMO_ETAT.droits[u.prenom] || {}, reglages: {...DEMO_ETAT.reglages},
        personnes: DEMO_ETAT.personnes.filter(p => p.actif !== false).map(p => ({prenom: p.prenom, role: p.role})), messages: demoMessagesPour(u), version: 'démo',
        rolesDuJour: {chauffeur: 'Matteo', roles: {refus: ['Kevin'], melangeuse: ['Matteo'], vaches: ['Xavier', 'Elise'], veaux: ['Kerian']}, source: 'planning (démo)'}};
    }
    case 'socle.messages': return {ok: true, ...demoMessagesPour(u)};
    case 'socle.personnes_simple': return {ok: true, personnes: DEMO_ETAT.personnes.filter(p => p.actif !== false).map(p => ({prenom: p.prenom, role: p.role}))};
    case 'messages.envoyer': {
      let a = String(d.a || 'kevin'); if (a === 'chauffeur' && DEMO_ETAT.reglages['messages.chauffeur_du_jour']) a = DEMO_ETAT.reglages['messages.chauffeur_du_jour'];
      const m = {id: d._id || uid(), date: Date.now(), de: u.prenom, a, texte: d.texte, lien: d.lien || '', luPar: []}; DEMO_ETAT.messages.push(m);
      return {ok: true, message: {id: m.id, de: m.de, a, texte: m.texte, lien: m.lien, quand: 'à l\'instant', lu: true}};
    }
    case 'messages.lu': { const m = DEMO_ETAT.messages.find(x => x.id === d.id); if (m && !m.luPar.includes(u.prenom)) m.luPar.push(u.prenom); return {ok: true}; }
    case 'messages.chauffeur': DEMO_ETAT.reglages['messages.chauffeur_du_jour'] = String(d.prenom || ''); return {ok: true};
    case 'socle.personnes': kevin(); return {ok: true, ancienLien: reglage('acces.ancien_lien', true), personnes: DEMO_ETAT.personnes.map(p => ({...p, mail: (DEMO_ETAT.mails || {})[p.prenom] || '', appareils: (DEMO_ETAT.appareils || []).filter(a => a.prenom === p.prenom)}))};
    case 'socle.code_entree': {
      kevin(); const p = DEMO_ETAT.personnes.find(x => x.prenom === d.prenom); if (!p) throw new ErreurApi('Personne inconnue.');
      return {ok: true, code: String(Math.floor(Math.random() * 1e6)).padStart(6, '0'), prenom: p.prenom, minutes: 15};   // démo : n'ouvre rien
    }
    case 'socle.urgents': return {ok: true, donnees: DEMO_ETAT.messages.filter(m => /^URGENT\b/.test(m.texte)).sort((a, b) => b.date - a.date).map(m => {
      const reste = DEMO_ETAT.personnes.filter(p => p.actif !== false && p.prenom !== m.de && !m.luPar.includes(p.prenom) && (m.a === p.prenom || m.a === 'tous' || m.a === p.role || (m.a === 'salarie' && p.role === 'chauffeur'))).map(p => p.prenom);
      const avec = n => (DEMO_ETAT.appareils || []).some(a => a.actif && a.prenom === n);
      return {id: m.id, quand: ilYa((Date.now() - m.date) / 60000), texte: m.texte, a: m.a, luPar: m.luPar.slice(), pasLu: reste.filter(avec), sansAppli: reste.filter(n => !avec(n))};
    })};
    case 'socle.appareils': kevin(); return {ok: true, appareils: DEMO_ETAT.appareils || []};
    case 'socle.appareil_retirer': { kevin(); const a = (DEMO_ETAT.appareils || []).find(x => x.id === d.id); if (!a) throw new ErreurApi('Appareil inconnu.'); a.actif = false; return {ok: true}; }
    case 'socle.vu': return {ok: true};
    case 'socle.alerte': {
      DEMO_ETAT.alertesRouges = DEMO_ETAT.alertesRouges || [];
      if (DEMO_ETAT.alertesRouges.includes(d.id)) return {ok: true, doublon: true};
      DEMO_ETAT.alertesRouges.push(d.id);
      ['Xavier', 'Kevin'].forEach(q => DEMO_ETAT.messages.push({id: 'r' + uid().slice(0, 8), date: Date.now(), de: 'Appli', a: q, texte: 'URGENT : ' + d.texte, lien: d.lien || '', luPar: []}));
      return {ok: true, messages: 2};
    }
    case 'socle.historique': {
      kevin();
      const jour = t => { const x = new Date(t); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
      const L = DEMO_ETAT.journal.filter(x => (!d.prenom || x.prenom === d.prenom) && (!d.module || x.module === d.module) && (!d.type || x.type === d.type) && (!d.role || x.role === d.role)
        && (!d.du || jour(x.date) >= d.du) && (!d.au || jour(x.date) <= d.au));
      const a0 = +d.avant || 0, mx = +d.max || 150;
      return {ok: true, suite: L.length > a0 + mx, personnes: DEMO_ETAT.personnes.map(p => p.prenom), lignes: L.slice(a0, a0 + mx).map(x => ({quand: new Date(x.date).toLocaleString('fr-FR'), prenom: x.prenom, action: x.action, detail: x.detail || '', role: x.role || '', appareil: x.appareil || '', module: x.module || '', type: x.type || '', objet: x.objet || '', photo: x.photo || ''}))};
    }
    case 'socle.personne_ecrire': {
      kevin(); let p = DEMO_ETAT.personnes.find(x => x.prenom.toLowerCase() === String(d.prenom).toLowerCase());
      if (d.nouveau) { if (p) throw new ErreurApi(d.prenom + ' existe déjà.'); p = {prenom: d.prenom, role: d.role || 'salarie', actif: true}; DEMO_ETAT.personnes.push(p); if (d.mail) (DEMO_ETAT.mails = DEMO_ETAT.mails || {})[p.prenom] = String(d.mail).toLowerCase(); return {ok: true, lien: reglage('acces.ancien_lien', true) ? (d.appli || BASE_APPLI) + '?cle=DEMO' + uid().slice(0, 8) : ''}; }
      if (!p) throw new ErreurApi('Personne inconnue.');
      if (d.role) p.role = d.role; if (typeof d.actif === 'boolean') p.actif = d.actif; if (d.mail !== undefined) (DEMO_ETAT.mails = DEMO_ETAT.mails || {})[p.prenom] = String(d.mail).toLowerCase(); return {ok: true};
    }
    case 'socle.lien': kevin(); return {ok: true, lien: (d.appli || BASE_APPLI) + '?cle=DEMO-' + encodeURIComponent(d.prenom)};
    case 'socle.droits': kevin(); return {ok: true, table: DEMO_ETAT.droits, personnes: DEMO_ETAT.personnes.map(p => ({prenom: p.prenom, role: p.role}))};
    case 'socle.droit_ecrire': kevin(); (DEMO_ETAT.droits[d.prenom] = DEMO_ETAT.droits[d.prenom] || {})[d.module] = d.voit === null ? undefined : !!d.voit; return {ok: true};
    case 'socle.reglages': kevin(); return {ok: true, liste: Object.keys(DEMO_ETAT.reglages).map(k => ({cle: k, valeur: DEMO_ETAT.reglages[k], description: '', module: k.split('.')[0], modifie_par: 'Kevin', modifie_le: 'démo'}))};
    case 'socle.reglage_ecrire': kevin(); DEMO_ETAT.reglages[d.cle] = d.valeur; return {ok: true};
    case 'socle.photos': kevin(); return {ok: true, lignes: DEMO_ETAT.photos.slice().reverse().map(x => ({...x, quand: ilYa((Date.now() - x.date) / 60000), lienDrive: ''}))};
    case 'socle.journal': kevin(); { const L = DEMO_ETAT.journal.filter(x => !d.filtre || x.role === 'nutritionniste'); const par = {}; L.forEach(x => { par[x.prenom] = (par[x.prenom] || 0) + 1; }); return {ok: true, lignes: L.slice(0, 100).map(x => ({quand: ilYa((Date.now() - x.date) / 60000), prenom: x.prenom, action: x.action, detail: x.detail})), parPersonne: Object.keys(par).map(k => ({prenom: k, nb: par[k]}))}; }
    case 'photos.enregistrer': DEMO_ETAT.photos.push({id: d._id, date: Date.now(), prenom: u.prenom, module: d.module, cle: d.cle, ref: d.ref, fichier: d.photo ? 'démo' : (d.photoModule ? '(photo gardée par le module)' : ''), raison: d.raison, exemple: d.exemple, chiffreLu: d.chiffreLu, chiffreRetenu: d.chiffreRetenu}); return {ok: true, id: d._id, fichier: d.photo ? 'démo' : ''};
    case 'images.liste': {
      for (const n of Object.keys(A.modules)) { const dm = A.modules[n].demo; const f = dm && (typeof dm === 'function' ? null : dm['images.liste']); if (typeof f === 'function') { const r = await f(d); const l = Array.isArray(r) ? r : (r && r.images); if (l && l.length) return {ok: true, images: l}; } }
      /* démo : images dessinées (aucune vraie image). Catégorie du catalogue (sous-dossier Drive) : 3 niveaux ;
         sous-catégorie d'un module (cmt_2plus, boiterie_score_3…) : rien (le socle prend le catalogue par la table de correspondance). */
      const c = String(d.categorie || 'exemple');
      const catCatalogue = Object.values(IMAGES_CORRESP).some(l => l.some(r => r.cat === c));
      if (!DEMO_CATALOGUE[c] && (IMAGES_CORRESP[c] || catCatalogue || /_/.test(c))) return {ok: true, images: []};
      const niv = DEMO_CATALOGUE[c] || [['Normal', ''], ['Un peu anormal', ''], ['Très anormal', '']];
      const coul = ['#1E6B45', '#B45309', '#B91C1C', '#1E40AF', '#6B21A8'];
      return {ok: true, images: niv.map((x, i) => ({id: c + '-' + (i + 1), titre: x[0], valeur: x[1], url: demoImg(x[0], coul[i % coul.length]), source: 'image de démonstration'}))};
    }
  }
  if (LEGACY.includes(action) && A.demoLegacy && typeof A.demoLegacy[action] === 'function') return {ok: true, ...(await A.demoLegacy[action](d, u))};
  const mod = A.modules[pre] || A.integres[pre];
  const dm = mod && mod.demo;
  let f = null;
  if (typeof dm === 'function') f = x => dm(act, x, u);
  else if (dm) f = dm[act] || dm[action];
  if (typeof f !== 'function') throw new ErreurApi('Mode démo : action « ' + action + ' » non prévue par le module.');
  const r = await f(d, ctxPour(pre));
  return (r && typeof r === 'object' && !Array.isArray(r)) ? ('ok' in r ? r : {ok: true, ...r}) : r;
}

/* ---------- démarrage ---------- */
/* ---------- connexion : code donné par Kevin (v0.6.5), ou en secours (v0.4) adresse mail → code à 6 chiffres (15 min) → jeton d'appareil ---------- */
function nomAppareil() {
  const ua = navigator.userAgent || '';
  const sys = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'PC Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'appareil';
  const nav = /EdgA?\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  const appli = (matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone ? ', appli installée' : '';
  return (sys + (nav ? ' · ' + nav : '') + appli).slice(0, 60);
}
const cx = {mail: ''};
function cxMsg(t, niveau = 'b') { $('#cxMsg').innerHTML = t ? `<div class="alert ${esc(niveau)}">${esc(t)}</div>` : ''; }
function cxEtape(n) { $('#cxEtape1').classList.toggle('hide', n !== 1); $('#cxEtape2').classList.toggle('hide', n !== 2); $('#cxKevin').classList.toggle('hide', n !== 1); }   // un seul champ « code » à la fois
/* iPhone ou iPad (qui se dit « Mac ») dans Safari, pas depuis l'icône : la mémoire de Safari n'est sans doute pas celle de l'icône */
const iphoneSansIcone = () => (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))
  && !(navigator.standalone || (self.matchMedia && matchMedia('(display-mode: standalone)').matches));
/* v0.5 : semaine de test (réglage acces.semaine_test) : la personne n'a pas encore accès ; son téléphone reste reconnu */
function ecranSemaineTest(msg) {
  $('#videTitre').textContent = 'Semaine de test';
  $('#videTexte').textContent = msg || 'L\'appli est en test cette semaine. Kevin te dira quand elle s\'ouvre pour toi.';
  montrerVue('v-vide'); $('#barre').classList.add('hide'); $('#menu').classList.add('hide'); cartePreteFermer();
}
/* ---------- v0.6.5 : « Ta mélangeuse est prête », au-dessus de l'écran d'ouverture ----------
   Le module mélangeuse décide : pret(ctx, {depuis}) → null, ou {pour, tournee, titre, sure, cause, alerte, aJour, heure, suite, aliments: [{nom, kg}],
   total, ouvrir()} (docs/melangeuse.md). Fonction absente, null, erreur ou carte d'un autre : rien. Elle part au premier changement d'écran.
   Elle est redemandée (garder : l'ancienne reste affichée en attendant) quand l'appli revient au premier plan et après les refus des vaches. */
let preteVue = 0;                          // numéro de la dernière demande : une réponse en retard ne s'affiche pas
let preteEcartee = false;                  // la personne l'a fermée, ou a changé d'écran : elle ne revient pas à chaque retour dans l'appli
const preteAffichee = () => !!$('#cartePrete .prete');
function cartePreteFermer() { preteVue++; if (preteAffichee()) { preteEcartee = true; $('#cartePrete').innerHTML = ''; } }
const CAUSE_PRETE = {refus: 'Les refus ne sont pas encore notés : poids provisoires.', validation: 'Kevin n\'a pas encore validé la ration : poids provisoires.'};
async function cartePrete(o = {}) {
  if (!reglage('accueil.carte_prete', false)) { cartePreteFermer(); return; }   // seul interrupteur de la carte
  const z = $('#cartePrete'), m = MODS.melangeuse;
  if (!o.garder) cartePreteFermer();
  if (!z || !m || typeof m.pret !== 'function' || !voit('melangeuse')) return;
  const n = ++preteVue; let c = null;
  try { c = await m.pret(ctxPour('melangeuse'), {depuis: o.depuis}); } catch (e) { if (!actionAbsente(e)) console.warn('Mélangeuse prête :', e); }
  if (n !== preteVue) return;
  cartePreteMontrer(c);
  if (c && c.suite) c.suite.then(c2 => { if (n === preteVue && c2 !== undefined) cartePreteMontrer(c2); }).catch(() => {});
}
/* v0.6.7 : déjà commencée ailleurs, ou 2e mélangeuse (avec son heure) : le titre ne dit pas « prête » */
const titrePrete = c => c.commencee ? 'Ta mélangeuse : déjà commencée' : c.deuxieme ? 'Ta 2e mélangeuse' + (c.prevue ? ' : prévue à ' + esc(c.prevue) : '') + (c.sure ? '' : ' (provisoire)')
  : c.sure ? 'Ta mélangeuse est prête' : 'Ta mélangeuse : provisoire';
function cartePreteMontrer(c) {
  const z = $('#cartePrete');
  if (!c || !Array.isArray(c.aliments) || !c.aliments.length || typeof c.ouvrir !== 'function' || nrmPrenom(c.pour) !== nrmPrenom(U.prenom)) { z.innerHTML = ''; return; }
  z.innerHTML = `<div class="card prete${c.sure && !c.commencee ? '' : ' provisoire'}"><h2>${titrePrete(c)}</h2>
    ${c.titre || c.tournee ? `<div class="mut">${esc(c.titre || c.tournee)}</div>` : ''}${c.commencee ? `<div class="alert w" data-commencee>${esc(c.commencee)}</div>` : ''}${c.sure ? '' : `<div class="alert w">${CAUSE_PRETE[c.cause] || 'Poids provisoires.'}</div>`}
    ${c.alerte ? `<div class="alert w" data-ms>${esc(c.alerte)}</div>` : ''}${c.aJour === false ? `<div class="alert w" data-vieux>Plan${c.heure ? ' de ' + esc(c.heure) : ''}, pas à jour.</div>` : ''}
    <div class="kv">${c.aliments.map(a => `<span>${esc(a.nom)}</span><b>${esc(fr(a.kg))} kg</b>`).join('')}<span class="tot">Total</span><b class="tot">${esc(fr(c.total))} kg</b></div>
    <div class="btns deux"><button class="btn p" type="button" id="preteOuvrir">${c.direct === false && (c.commencee || c.deuxieme) ? 'Voir' : 'Commencer'}</button><button class="btn" type="button" id="preteFermer">Plus tard</button></div></div>`;
  preteEcartee = false;
  $('#preteFermer').addEventListener('click', cartePreteFermer);
  $('#preteOuvrir').addEventListener('click', async () => { cartePreteFermer(); try { await c.ouvrir(); } catch (e) { bandeau(e.message); } });
}
addEventListener('hashchange', cartePreteFermer);
/* sur iPhone, l'icône rouvre l'appli là où elle était, sans la relancer : la carte est redemandée au retour. Écartée : seulement après 10 min d'absence. */
let cacheeDepuis = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cacheeDepuis = Date.now(); return; }
  if (U.prenom && cacheeDepuis && (preteAffichee() || (moduleCourant !== 'melangeuse' && (!preteEcartee || Date.now() - cacheeDepuis > 10 * 60000)))) cartePrete({garder: true});
});
/* une saisie est enregistrée : refus des vaches laitières → la carte change (« provisoire » → « prête »). parti = arrivée au serveur ;
   seulement gardée sur le téléphone : on ne touche qu'à une carte déjà affichée. */
function refusEnregistres(action, d, parti) {
  if (action !== 'refus.enregistrer' || !d || d.lot !== 'VL_BREHAND' || !U.prenom) return;
  if (preteAffichee() || (parti && moduleCourant !== 'melangeuse')) cartePrete({garder: true, depuis: Date.now()});
}
function ecranCle(msg) {
  montrerVue('v-cle'); $('#bRation') && $('#bRation').classList.add('hide'); $('#barre').classList.add('hide'); $('#menu') && $('#menu').classList.add('hide');
  cartePreteFermer();
  const ip = iphoneSansIcone(); $('#cxIphone').classList.toggle('hide', !ip); $('#cxAide').classList.toggle('hide', ip);
  cxEtape(1); cxMsg(msg || '');
  majCompteur().catch(() => {});             // v0.6.5 : saisies gardées ici, et de qui
}
/* jeton reçu (code de Kevin ou code mail) : gardé sur ce téléphone, puis l'appli repart avec */
function cxGarderJeton(r, par) {
  if (!r.jeton) throw new Error('Réponse incomplète : recommence.');
  store.set('arvorik_jeton', r.jeton); store.set('arvorik_entree', par); store.del('arvorik_cle'); store.del('arvorik_profil');
  cxMsg('C\'est bon, ' + (r.prenom || '') + ' : ce téléphone est reconnu.', 'o');
  location.replace(location.pathname);
}
/* v0.6.5 : code donné par Kevin. Un serveur d'avant la 0.6.5 ne connaît pas auth.code : il répond « pas encore connecté » avec
   « reconnecter », ce que le nouveau serveur ne met jamais sur auth.code. Le code part dans une liste : un vieux serveur, qui note
   ses refus au journal, n'y recopie que les champs simples (le code n'y est donc jamais écrit). */
let cxEntreeEnCours = false;
async function cxEntrer() {
  if (cxEntreeEnCours) return;
  const code = $('#cxEntree').value.replace(/\D/g, '');
  if (code.length !== 6) { cxMsg('Le code de Kevin a 6 chiffres.'); return; }
  const b = $('#cxEntrer'); cxEntreeEnCours = true; b.disabled = true; cxMsg('Vérification du code…', 'i');
  try { cxGarderJeton(await transport('auth.code', {code: [code], appareil: nomAppareil()}), 'code de Kevin'); }
  catch (e) {
    if (e instanceof ErreurReseau) cxMsg('Pas de réseau : réessaie. Si le code ne marche plus, demande un nouveau code à Kevin.');
    else if ((e.reponse && e.reponse.reconnecter) || actionAbsente(e)) cxMsg('Le serveur n\'est pas encore à jour, préviens Kevin. En attendant, ton adresse mail marche toujours.', 'w');
    else { cxMsg(e.message); if (!occupee(e)) $('#cxEntree').value = ''; }
  } finally { cxEntreeEnCours = false; b.disabled = false; }
}
async function cxDemander() {
  const mail = $('#cxMail').value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(mail)) { cxMsg('Écris ton adresse mail en entier.'); return; }
  const b = $('#cxDemander'); b.disabled = true; $('#cxRenvoyer').disabled = true; cxMsg('Envoi du code…', 'i');
  try {
    const r = await transport('auth.demander', {mail, appareil: nomAppareil()});
    cx.mail = mail; cxEtape(2);
    $('#cxEnvoye').textContent = `Code envoyé à ${r.masque || mail}. Regarde tes mails (et le dossier spam). Il marche ${r.minutes || 15} minutes.`;
    cxMsg(''); $('#cxCode').value = ''; $('#cxCode').focus();
  } catch (e) { cxMsg(e instanceof ErreurReseau ? 'Pas de réseau : il en faut pour la première connexion.' : e.message); }
  finally { b.disabled = false; $('#cxRenvoyer').disabled = false; }
}
async function cxValider() {
  const code = $('#cxCode').value.replace(/\D/g, '');
  if (code.length !== 6) { cxMsg('Le code a 6 chiffres.'); return; }
  const b = $('#cxValider'); b.disabled = true;
  try {
    const r = await transport('auth.confirmer', {mail: cx.mail, code, appareil: nomAppareil()});
    cxGarderJeton(r, 'code mail');
  } catch (e) {
    cxMsg(e instanceof ErreurReseau ? 'Pas de réseau : réessaie.' : e.message);
    if (/bloqu|nouveau code/i.test(e.message)) { $('#cxCode').value = ''; }
  } finally { b.disabled = false; }
}
$('#cxEntrer') && $('#cxEntrer').addEventListener('click', cxEntrer);
$('#cxEntree') && $('#cxEntree').addEventListener('input', e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; if (v.length === 6) cxEntrer(); });
$('#cxDemander') && $('#cxDemander').addEventListener('click', cxDemander);
$('#cxRenvoyer') && $('#cxRenvoyer').addEventListener('click', () => { $('#cxMail').value = cx.mail; cxDemander(); });
$('#cxChanger') && $('#cxChanger').addEventListener('click', () => { cxEtape(1); cxMsg(''); $('#cxMail').focus(); });
$('#cxValider') && $('#cxValider').addEventListener('click', cxValider);
$('#cxMail') && $('#cxMail').addEventListener('keydown', e => { if (e.key === 'Enter') cxDemander(); });
$('#cxCode') && $('#cxCode').addEventListener('input', e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; if (v.length === 6) cxValider(); });
/* secours pendant la transition : l'ancien lien personnel */
$('#cleOk') && $('#cleOk').addEventListener('click', () => {
  const v = $('#cleIn').value.trim(), m = v.match(/[?&]cle=([A-Za-z0-9]+)/) || v.match(/^([A-Za-z0-9]{12,40})$/);
  if (!m) { $('#cleMsg').innerHTML = '<div class="alert b">Ce n\'est pas un lien personnel Arvorik. Copie tout le lien reçu de Kevin.</div>'; return; }
  store.set('arvorik_cle', m[1]); store.del('arvorik_jeton'); location.replace(location.pathname);
});
function appliquerProfil(r) {
  const role = r.utilisateur.role === 'admin' ? 'kevin' : r.utilisateur.role;
  U = {prenom: r.utilisateur.prenom, role, responsable: false};
  DROITS = r.droits || {}; REGLAGES = r.reglages || {}; PERSONNES = r.personnes || [];
  /* v0.5 : responsable (chef d'équipe) : donné par la base, sinon réglage equipe.responsables ; Kevin l'est toujours */
  U.responsable = role === 'kevin' || role === 'responsable' || (typeof r.utilisateur.responsable === 'boolean' ? r.utilisateur.responsable : listeResponsables().some(x => nrmPrenom(x) === nrmPrenom(U.prenom)));
  ROLES_JOUR = r.rolesDuJour || null;
  if (r.messages) MSG = {liste: r.messages.liste || [], nonLus: r.messages.nonLus || 0};
  if (!DEMO) store.set('arvorik_profil', JSON.stringify({utilisateur: U, droits: DROITS, reglages: REGLAGES, personnes: PERSONNES}));   // pas de prix, pas de chiffres
}
async function demarrer() {
  majBandeau();
  if (!CLE) { ecranCle(); return; }
  initMessages();
  await reprendreFileV02();
  await chargerModules();
  /* v0.5.8 : profil déjà connu sur ce téléphone → l'appli s'affiche tout de suite, le serveur confirme derrière */
  let p0 = null; if (!DEMO) { try { p0 = JSON.parse(store.get('arvorik_profil') || 'null'); } catch (x) {} }
  if (p0 && p0.utilisateur && p0.utilisateur.prenom && p0.utilisateur.role) {
    appliquerProfil(p0);
    lancerInterface();
    profilFrais();
    return;
  }
  try { appliquerProfil(await transport('socle.demarrer', {appli: BASE_APPLI})); }
  catch (e) {
    if ((e.reponse && e.reponse.reconnecter) || /Lien personnel|plus reconnu|ancien lien/i.test(e.message)) { deconnecter(e.message); return; }
    if (e.reponse && e.reponse.semaineTest) { ecranSemaineTest(e.message); return; }
    let p = null; try { p = JSON.parse(store.get('arvorik_profil') || 'null'); } catch (x) {}
    if (e instanceof ErreurApi && /Action inconnue/.test(e.message)) {           // API encore en v0.2 : on garde les écrans v0.2
      try { const j = await transport('jour', {}); p = {utilisateur: j.utilisateur, droits: {}, reglages: {}, personnes: []}; } catch (x) { bandeau(x.message); }
    } else bandeau(e instanceof ErreurReseau ? 'Pas de réseau : l\'appli marche avec ce qu\'elle connaît, tes saisies partiront plus tard.' : e.message, e instanceof ErreurReseau ? 'w' : 'b');
    /* v0.6.1 : plus de « Pas de réseau » dans l'en-tête (seulement « Arvorik ») : l'écran le dit, avec le bandeau */
    if (!p) { if (!U.prenom) { $('#videTitre').textContent = 'Pas de réseau'; $('#videTexte').textContent = 'Il faut du réseau pour ouvrir l\'appli la première fois. Réessaie quand il revient.'; montrerVue('v-vide'); return; } } else appliquerProfil(p);
  }
  lancerInterface();
}
/* v0.5.8 : le profil frais arrive derrière ; si les droits, le rôle ou les réglages ont changé, l'écran se refait */
async function profilFrais() {
  const avant = JSON.stringify([U.role, U.responsable, DROITS, REGLAGES, ROLES_JOUR]);
  try { appliquerProfil(await transport('socle.demarrer', {appli: BASE_APPLI})); }
  catch (e) {
    if ((e.reponse && e.reponse.reconnecter) || /Lien personnel|plus reconnu|ancien lien/i.test(e.message)) { deconnecter(e.message); return; }
    if (e.reponse && e.reponse.semaineTest) { ecranSemaineTest(e.message); return; }
    if (e instanceof ErreurReseau) bandeau('Pas de réseau : l\'appli marche avec ce qu\'elle connaît, tes saisies partiront plus tard.', 'w');
    return;
  }
  majBandeau();
  if (JSON.stringify([U.role, U.responsable, DROITS, REGLAGES, ROLES_JOUR]) !== avant) {
    rendreMenu(); micro();
    if (!INTERAGI) afficher(location.hash.slice(1) || 'accueil');
  }
}
function lancerInterface() {
  $('#barre').classList.remove('hide'); $('#menu').classList.remove('hide');
  menuOuvrir(false); rendreMenu(); micro();
  /* v0.5.5 : en ouvrant l'appli, tout le monde arrive sur l'Accueil Arvorik (chiffres du jour), s'il le voit */
  const h0 = location.hash.slice(1) || (MODS.kpi && voit('kpi') ? 'm/kpi' : 'accueil');
  if (!location.hash.slice(1)) history.replaceState(null, '', '#' + h0);
  rationDemarrer();
  afficher(h0);
  cartePrete({depuis: Date.now() - 5000});   // la lecture du même plan, partie à l'instant pour l'écran, suffit
  if (!CHRONO.ouverture) CHRONO.ouverture = Math.round(performance.now());
  majCompteur();
  viderFile();
  setInterval(() => { if (!document.hidden && navigator.onLine) chargerMessages(true); }, 60000);
  /* envois de Refus restés en route (page fermée avant la fin) : relancés en fond, une erreur ne bloque rien */
  setTimeout(() => {
    const rate = e => console.warn('Refus, reprise :', e);
    try { if (voit('refus') && A.refusEnvoi) Promise.resolve(A.refusEnvoi.reprendre(ctxPour('refus'))).catch(rate); } catch (e) { rate(e); }
  }, 3000);
  /* v0.5.8 : écrans de la personne préparés en fond, une fois l'écran d'ouverture servi */
  setTimeout(preparerEcrans, 2500);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && U.prenom) { chargerMessages(true); viderFile(); if (vueCourante === 'accueil') rendreAccueil(); } });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  const avait = !!navigator.serviceWorker.controller;
  /* v0.5.7 : le téléphone cherche la nouvelle version à chaque retour dans l'appli et toutes les 30 minutes
     (avant : seulement en rouvrant l'appli depuis zéro) */
  navigator.serviceWorker.register('sw.js').then(reg => {
    const verifier = () => { if (navigator.onLine) reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) verifier(); });
    setInterval(verifier, 30 * 60000);
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => {
    const s = $('#bMajTexte'); if (s && e.data && e.data.version) s.textContent = 'Nouvelle version ' + e.data.version + ' de l\'appli installée.';
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!avait) return;
    $('#bMaj').innerHTML = '<div class="err i"><span id="bMajTexte">Nouvelle version de l\'appli installée.</span><button type="button" id="bRecharger">Ouvrir</button></div>';
    $('#bRecharger').addEventListener('click', () => location.reload());
    try { navigator.serviceWorker.controller.postMessage('version'); } catch (e) { /* le texte reste général */ }
  });
}

/* pour les tests et les écrans intégrés */
A.socle = {version: CFG.version, demo: DEMO, ctx: ctxPour, aller, api: (a, d) => api(a, d), bandeau, photo, lireChiffre, images, extraireNombre, reglage: (c, d) => reglage(c, d),
  menu: menuOuvrir, saisies: saisiesPossibles, alertes: () => alertesModules(''), assistant: ouvrirAssistant,
  utilisateur: () => ({...U}), modules: () => ({...MODS}), visibles, enAttente: () => nAttente, viderFile, file: () => fileAttente.lister(), demoEtat: DEMO ? DEMO_ETAT : null};
document.addEventListener('DOMContentLoaded', demarrer);
})();
