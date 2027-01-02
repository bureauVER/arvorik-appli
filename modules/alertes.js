/* Module « Alertes ration » (v0.7.3, contrat § C) : recevoir « Ration changée » appli fermée.
   - Une carte sur l'écran « Alertes », sur « Cette appli » et, une seule fois (refermable), en haut de la Mélangeuse.
   - La clé de ce téléphone est recopiée dans la base « arvorik_alertes » (IndexedDB) pour le service worker, seulement quand les
     alertes sont allumées ; retirée à la déconnexion.
   - Rien en mode démo. Serveur d'avant (« Action inconnue ») : on le dit, sans erreur, et pas de carte sur la Mélangeuse. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const CFG = self.ARVORIK_CONFIG || {};

const VOULU = 'arvorik_alertes_pour';      // prénom de la personne qui a allumé les alertes sur ce téléphone
const VUE = 'arvorik_alertes_carte';       // carte de la Mélangeuse : fermée ou déjà utilisée
const lu = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
const noter = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} };
const socle = () => A.socle;
const demo = () => !!(socle() && socle().demo);
const prenom = () => (socle() && socle().utilisateur().prenom) || '';
const jeton = () => lu('arvorik_jeton') || lu('arvorik_cle');
const api = (action, d) => socle().api(action, d || {});
const absente = e => !!e && (!!(e.reponse && e.reponse.actionAbsente) || /Action inconnue/i.test(String(e.message || '')));

/* ---------- ce que sait faire ce téléphone ---------- */
const estIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installee = () => !!((self.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone);
const sait = () => 'serviceWorker' in navigator && 'PushManager' in self && 'Notification' in self;
const permission = () => ('Notification' in self ? Notification.permission : 'default');
function cas() {
  if (demo()) return 'demo';
  if (estIOS() && !installee()) return 'iphone';
  if (!sait()) return 'impossible';
  if (permission() === 'denied') return 'refus';
  return 'ok';
}

/* ---------- la base lue par le service worker ---------- */
function base(mode, fn) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('mémoire du téléphone muette')), 3000);
    const o = indexedDB.open('arvorik_alertes', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('k');
    o.onerror = () => { clearTimeout(t); rej(o.error); };
    o.onsuccess = () => {
      const db = o.result, tx = db.transaction('k', mode);
      fn(tx.objectStore('k'));
      tx.oncomplete = () => { clearTimeout(t); db.close(); res(); };
      tx.onerror = tx.onabort = () => { clearTimeout(t); db.close(); rej(tx.error); };
    };
  });
}
const garderAcces = () => base('readwrite', s => s.put({cle: jeton(), api: CFG.apiUrl}, 'acces'));
const oublierAcces = () => base('readwrite', s => s.delete('acces'));

/* ---------- abonnement ---------- */
const octets = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)), c => c.charCodeAt(0));
const memesOctets = (tampon, attendu) => { if (!tampon) return true; const a = new Uint8Array(tampon); return a.length === attendu.length && a.every((x, i) => x === attendu[i]); };
const appareil = () => (estIOS() ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Ordinateur') + (installee() ? ', appli installée' : '');

let PRET = null;   // {reg, cle} : préparé AVANT le toucher (iPhone : l'abonnement doit partir tout de suite du geste)
let SERVEUR_AVANT = false;
async function preparer() {
  if (PRET) return PRET;
  if (SERVEUR_AVANT) return null;
  try {
    const r = await api('alertes.cle');
    const reg = await navigator.serviceWorker.ready;
    return (PRET = {reg, cle: octets(r.cle)});
  } catch (e) { if (absente(e)) SERVEUR_AVANT = true; throw e; }
}
async function abonnement() {
  if (!sait()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
async function envoyerAbonnement(s) {
  await garderAcces();
  return api('alertes.abonner', {endpoint: s.endpoint, appareil: appareil(), sante: true, _ecriture: true});   // sante : ce téléphone sait afficher un appel santé
}
/* appelé DANS le toucher, avec PRET déjà là */
async function allumer() {
  const opts = {userVisibleOnly: true, applicationServerKey: PRET.cle};
  let s;
  try { s = await PRET.reg.pushManager.subscribe(opts); }
  catch (e) {
    if (permission() !== 'granted') throw e;
    const vieux = await PRET.reg.pushManager.getSubscription();   // abonné avec une autre clé : on recommence
    if (vieux) await vieux.unsubscribe();
    s = await PRET.reg.pushManager.subscribe(opts);
  }
  noter(VOULU, prenom()); noter(VUE, '1');
  return envoyerAbonnement(s);
}
async function couper() {
  const s = await abonnement();
  noter(VOULU, ''); noter(SUIVI, '');
  await oublierAcces().catch(() => {});
  if (!s) return;
  const endpoint = s.endpoint;
  await s.unsubscribe();
  if (jeton()) await api('alertes.couper', {endpoint, _ecriture: true});
}
/* déconnexion ou autre personne : plus de clé gardée, plus d'alertes (jamais abonner quelqu'un sans qu'il le demande) */
async function oublier() {
  noter(VOULU, ''); noter(SUIVI, '');
  await oublierAcces().catch(() => {});
  const s = await abonnement(); if (s) await s.unsubscribe();
}
/* à l'ouverture et au retour : l'abonnement et la clé sont remis à jour (une fois par jour au serveur) */
const SUIVI = 'arvorik_alertes_suivi_s';   // marque changée (santé) : chaque téléphone se réabonne une fois
const marqueDe = s => new Date().toDateString() + '|' + jeton().slice(-8) + '|' + s.endpoint.slice(-40);
async function suivre() {
  if (demo() || !lu(VOULU)) return;
  if (!jeton()) return oublier();
  const qui = prenom(); if (!qui) return;
  if (qui !== lu(VOULU)) return oublier();
  if (!sait() || permission() !== 'granted' || !navigator.onLine) return;
  await garderAcces();
  let s = await abonnement();
  if (s && marqueDe(s) === lu(SUIVI)) return;
  const p = await preparer(); if (!p) return;
  if (s && !memesOctets(s.options && s.options.applicationServerKey, p.cle)) { await s.unsubscribe(); s = null; }
  if (!s) { try { s = await p.reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: p.cle}); } catch (e) { return; } }
  await envoyerAbonnement(s);
  noter(SUIVI, marqueDe(s));
}
const suivreSansBruit = () => { suivre().catch(e => console.warn('Alertes :', e && e.message)); };

/* ---------- la carte ---------- */
const TITRE = '<h3>Changements de ration</h3>';
const BOUTON = (id, texte, principal) => `<button type="button" class="btn${principal ? ' p' : ''}" data-al="${id}">${texte}</button>`;
const TEXTE_IPHONE = `<p>Sur iPhone, il faut d'abord mettre l'appli sur l'écran d'accueil :</p>
  <ol><li>Dans Safari, touche <b>Partager</b>.</li><li>Puis <b>Sur l'écran d'accueil</b>.</li><li>Ouvre l'icône Arvorik, puis reviens ici.</li></ol>`;
const TEXTE_REFUS = '<p>Les alertes sont refusées sur ce téléphone. Pour les remettre : réglages du téléphone, puis Notifications.</p>';

/* remplit el ; petit = la carte de la Mélangeuse (avec « Pas maintenant ») */
async function dessiner(el, petit, message) {
  const c = cas(), fermer = petit ? BOUTON('fermer', 'Pas maintenant') : '';
  let h = '', allume = false;
  if (c === 'demo') h = '<p>En démo : pas d\'alertes.</p>';
  else if (c === 'iphone') h = TEXTE_IPHONE + fermer;
  else if (c === 'impossible') h = '<p>Ce téléphone ne sait pas recevoir d\'alertes' + (estIOS() ? ' : il faut iOS 16.4 ou plus' : '') + '. La ration est à jour dès que tu ouvres l\'appli.</p>';
  else if (c === 'refus') h = TEXTE_REFUS;
  else {
    allume = permission() === 'granted' && !!lu(VOULU) && !!(await abonnement().catch(() => null));
    if (allume) h = '<p>Les alertes sont <b>allumées</b> sur ce téléphone.</p>' + BOUTON('essai', 'Faire un essai', true) + BOUTON('couper', 'Ne plus recevoir');
    else {
      try { await preparer(); h = '<p>Quand la ration change, ce téléphone te prévient, même appli fermée.</p>' + BOUTON('allumer', 'Recevoir les changements de ration', true) + fermer; }
      catch (e) { h = '<p>' + (absente(e) ? 'Les alertes attendent la mise à jour du serveur.' : 'Pas de réseau ou serveur occupé : réessaie plus tard.') + '</p>' + (absente(e) ? '' : BOUTON('revoir', 'Réessayer')); }
      if (SERVEUR_AVANT) h = '<p>Les alertes attendent la mise à jour du serveur.</p>';
    }
  }
  el.innerHTML = TITRE + h + `<p class="mut" role="status" aria-live="polite">${message || ''}</p>`;
  el.dataset.petit = petit ? '1' : '';
  el.onclick = toucher;
}
async function toucher(e) {
  const b = e.target.closest('[data-al]'); if (!b) return;
  const el = e.currentTarget, petit = !!el.dataset.petit, quoi = b.dataset.al, dire = m => dessiner(el, petit, m);
  if (quoi === 'fermer') { noter(VUE, '1'); el.remove(); return; }
  b.disabled = true;
  try {
    if (quoi === 'revoir') await dire('');
    else if (quoi === 'allumer') {
      const r = await allumer();
      await dire(r && r.enAttente ? 'C\'est noté. Ce sera enregistré au retour du réseau.' : 'C\'est fait.');
    } else if (quoi === 'couper') { await couper(); await dire('Les alertes sont coupées.'); }
    else if (quoi === 'essai') {
      const s = await abonnement(); if (!s) return dire('');
      const r = await api('alertes.essai', {endpoint: s.endpoint});
      await dire(r.envoye ? 'Essai parti. La notification arrive en quelques secondes.' : 'Le service d\'alertes a refusé (code ' + Number(r.statut) + '). Dis-le à Kevin.');
    }
  } catch (x) {
    await dire(permission() === 'denied' ? '' : permission() === 'default' && quoi === 'allumer' ? 'Pas autorisé pour l\'instant. Touche le bouton, puis « Autoriser ».' : socle().ctx('alertes').esc(x.message));
  }
}

/* ---------- l'écran « Alertes » ---------- */
A.modules.alertes = {
  titre: 'Alertes ration',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>',
  groupe: 'plus',
  roles: ['chauffeur', 'salarie', 'kevin'],
  saisies: [],
  decrireSaisie: () => 'Alertes de ration (abonnement de ce téléphone)',
  tuile() { return null; },
  async rendre(sec) {
    sec.innerHTML = '<h2>Alertes ration</h2><div class="card al-carte"></div>';
    await dessiner(sec.querySelector('.al-carte'), false);
  }
};

/* ---------- carte sur « Cette appli » et, une fois, sur la Mélangeuse ---------- */
const occupee = () => { const m = socle() && socle().modules().melangeuse; try { return !!(m && typeof m.occupe === 'function' && m.occupe()); } catch (e) { return false; } };
const aLeDroit = () => !!socle() && !!prenom() && socle().visibles().includes('melangeuse');
function surAppli() {
  const v = document.getElementById('v-appli'); if (!v || v.classList.contains('hide')) return;
  let el = document.getElementById('alCetteAppli');
  if (!aLeDroit() || demo()) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'alCetteAppli'; el.className = 'card al-carte'; v.insertBefore(el, v.querySelector('.card')); }
  dessiner(el, false).catch(() => {});
}
let enCours = false, pasAvant = 0;      // après un échec : pas de nouvel essai avant 1 min (l'écran bouge à chaque seconde du chrono)
async function surMelangeuse() {
  const v = document.getElementById('v-module'); if (!v) return;
  const el = document.getElementById('alMelangeuse');
  const ici = !!v.querySelector('section[data-module="melangeuse"]') && !v.classList.contains('hide');
  const c = ici ? cas() : '';
  /* jamais pendant un chargement ; seulement si la personne peut encore choisir */
  const montrer = ici && !lu(VUE) && !lu(VOULU) && aLeDroit() && !occupee() && (c === 'iphone' || (c === 'ok' && permission() === 'default' && navigator.onLine));
  if (!montrer) { if (el && (!lu(VOULU) || occupee())) el.remove(); return; }
  if (el || enCours || Date.now() < pasAvant) return;
  enCours = true;
  try {
    if (c === 'ok') await preparer();     // serveur d'avant : pas de carte
    const sec = v.querySelector('section[data-module="melangeuse"]');
    if (!sec || lu(VUE) || occupee() || document.getElementById('alMelangeuse')) return;
    const n = document.createElement('div'); n.id = 'alMelangeuse'; n.className = 'card al-carte';
    await dessiner(n, true);
    v.insertBefore(n, sec);
  } catch (e) { pasAvant = Date.now() + 60000; }
  finally { enCours = false; }
}

function demarrer() {
  if (!self.MutationObserver) return;
  const vm = document.getElementById('v-module'), va = document.getElementById('v-appli'), vc = document.getElementById('v-cle');
  let t = 0;
  const maj = () => { if (!t) t = setTimeout(() => { t = 0; surMelangeuse(); }, 150); };
  if (vm) new MutationObserver(maj).observe(vm, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
  if (va) new MutationObserver(surAppli).observe(va, {attributes: true, attributeFilter: ['class']});
  if (vc) new MutationObserver(() => { if (!vc.classList.contains('hide') && !jeton() && lu(VOULU)) oublier().catch(() => {}); }).observe(vc, {attributes: true, attributeFilter: ['class']});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { suivreSansBruit(); surAppli(); } });
  window.addEventListener('online', suivreSansBruit);
  /* le profil n'est pas encore connu au chargement du module : on attend qu'il arrive */
  let essais = 0;
  const attendre = () => { if (prenom()) { suivreSansBruit(); surAppli(); maj(); } else if (++essais < 40) setTimeout(attendre, 500); };
  setTimeout(attendre, 500);
  if (!jeton()) oublier().catch(() => {});
}
/* toucher la notification alors que l'appli est ouverte : l'écran Mélangeuse, ou le lien santé (« sante_appel?id=… ») */
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  const m = /^([a-z0-9_]+)(?:\?([\w=&%.-]*))?$/.exec(String((e.data && e.data.arvorik) || ''));
  if (!m || !prenom()) return;
  const params = {}; new URLSearchParams(m[2] || '').forEach((v, k) => { params[k] = v; });
  socle().aller(m[1], params);
});
A.alertes = {oublier, cas};
demarrer();
})();
