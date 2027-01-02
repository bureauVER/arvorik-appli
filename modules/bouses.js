/* Module « Bouses » – Ferme d'Arvorik. Noter les bouses des vaches laitières, le matin, avant de charger (R14).
   Repris de l'ancien onglet « Bouses » de la Mélangeuse : mêmes textes, même photo, mêmes 3 réponses, même envoi
   (action melangeuse.bouses, mêmes champs). Le plan de la mélangeuse sert seulement à dire qui doit les noter et si
   c'est déjà fait : l'écran n'attend pas après lui, et on peut noter sans réseau. Styles : modules/melangeuse.css (mg-*). */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

const esc0 = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const hFr = s => { if (!s) return '—'; const [h, m] = String(s).split(':'); return Number(h) + ' h ' + pad(Number(m) || 0); };
const roleTxt = r => Array.isArray(r) ? r.join(', ') : (r || '');
const aujourdhui = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const GARDE_TXT = 'Gardé sur le téléphone : ça partira tout seul au retour du réseau.';
const LOT = 'VL_BREHAND';
const NIVEAUX = [['liquides', 'Liquides'], ['normales', 'Normales'], ['dures', 'Dures']];

/* ce qui est commencé reste là si l'écran est redessiné (chiffres frais) ou rouvert : même personne, même jour */
const B = {cle: '', niveau: '', photo: null, brouillon: null};
let VUE = null, ENVOI = false;
const vider = () => { B.niveau = ''; B.photo = null; B.brouillon = null; };
const affichee = () => !!(VUE && document.body.contains(VUE.el));
function message(texte, niveau) {
  const z = affichee() && VUE.el.querySelector('#mg-msg'); if (!z) return;
  z.innerHTML = texte ? `<div class="mg-note ${niveau || 'b'}" role="status">${esc0(texte)}</div>` : '';
  if (texte && z.scrollIntoView) z.scrollIntoView({block: 'nearest'});
}

/* les deux lignes venues du plan : rien d'autre n'est redessiné */
function infos(P) {
  if (!affichee() || !P || !P.tournees) return;
  const duJour = !P.date || P.date === aujourdhui(), vaches = duJour ? roleTxt((P.roles || {}).vaches) : '', faites = duJour ? (P.bouses || {})[LOT] : null;
  VUE.el.querySelector('[data-qui]').innerHTML = vaches ? '<b>' + esc0(vaches) + '</b> (salarié des vaches)' : 'le salarié des vaches';
  VUE.el.querySelector('[data-deja]').innerHTML = faites ? `<div class="mg-note ok">Déjà noté ce matin : <b>${esc0(faites.niveau)}</b> par ${esc0(faites.prenom)} à ${hFr(faites.heure)}.</div>` : '';
}

const pret = () => !!(B.niveau && (B.photo || VUE.photos === 'non'));
function maj() {
  if (!affichee()) return;
  VUE.el.querySelector('#mg-bok').disabled = ENVOI || !pret();
  VUE.el.querySelectorAll('.mg-choix').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === B.niveau));
}

function etapePhoto() {
  const zone = VUE.el.querySelector('[data-photo]'), ctx = VUE.ctx;
  zone.innerHTML = '';
  if (B.photo) {   // étape déjà finie avant le redessin
    zone.innerHTML = `<div class="mg-note ok">${B.photo.photo ? 'Photo prise.' : 'Sans photo : ' + esc0(B.photo.raison || 'non donnée')}</div><button class="mg-btn" type="button" data-refaire>Changer la photo</button>`;
    zone.querySelector('[data-refaire]').addEventListener('click', () => { B.photo = null; B.brouillon = null; etapePhoto(); maj(); });
    return;
  }
  const o = {envoyer: false, cle: 'bouses_' + LOT, titre: 'Photo des bouses', aide: 'Une bouse fraîche, de près.', exemples: 'bouses', obligatoire: VUE.photos === 'non' ? 'non' : 'presque', lireChiffre: false,
    surChange: r => { if (r && r.photo) B.brouillon = r.photo; }};
  if (B.brouillon) { o.photoInitiale = B.brouillon; o.dejaLue = true; }
  Promise.resolve(ctx.photoEtape(zone, o)).then(r => {
    B.photo = r || {photo: null, raison: 'Autre'}; B.brouillon = null;
    const v = r && r.choixExemple && r.choixExemple.reponse && r.choixExemple.reponse.bouses;
    if (v && /^(liquides|normales|dures)$/.test(v)) B.niveau = v;
    maj();
  }).catch(() => {});
}

async function envoyer() {
  if (ENVOI || !pret()) return;
  const ctx = VUE.ctx, p = B.photo || {};
  ENVOI = true; maj(); message('');
  try {
    const r = await ctx.api('melangeuse.bouses', {_ecriture: true, lot: LOT, niveau: B.niveau, heure: hm(new Date()), photo: p.photo || null, raison: p.raison || '', exemple: p.choixExemple ? p.choixExemple.id : ''});
    ENVOI = false; vider();
    if (r && r.tournees) { if (A.melPont && A.melPont.poserPlan) A.melPont.poserPlan(r); if (VUE) VUE.plan = r; }
    if (affichee()) { dessiner(); message(r && r.enAttente ? GARDE_TXT : 'Bouses enregistrées. Merci.', r && r.enAttente ? 'w' : 'ok'); }
  } catch (e) { ENVOI = false; maj(); message(e.message); }   // la réponse et la photo restent à l'écran
}

function dessiner() {
  const el = VUE.el;
  el.innerHTML = `<div class="mg-corps"><div class="mg-tete"><div class="mg-mut">Le matin, avant de charger</div><h2>Bouses</h2></div>
    <div class="mg-note i">À noter par <span data-qui>le salarié des vaches</span>. S'il ne l'a pas encore fait, le chauffeur de la mélangeuse le fait.</div>
    <div class="mg-mut">Vaches laitières seulement : les bouses des autres lots ne se notent pas.</div>
    <div data-deja></div>
    <div class="mg-carte"><div class="mg-q">1. Photo des bouses</div><div class="mg-mut">Touche l'image qui ressemble le plus : elle remplit la réponse.</div><div data-photo></div></div>
    <div class="mg-carte"><div class="mg-q">2. Les bouses sont</div>
      <div class="mg-3">${NIVEAUX.map(([v, t]) => `<button type="button" class="mg-choix" data-v="${v}" aria-pressed="false">${t}</button>`).join('')}</div></div>
    <button type="button" class="mg-grand" id="mg-bok" disabled>Enregistrer</button><div id="mg-msg"></div></div>`;
  el.querySelectorAll('.mg-choix').forEach(b => b.addEventListener('click', () => { B.niveau = b.dataset.v; maj(); }));
  el.querySelector('#mg-bok').addEventListener('click', envoyer);
  infos(VUE.plan);
  etapePhoto();
  maj();
}

function rendre(el, ctx) {
  const cle = ((ctx.utilisateur || {}).prenom || '') + '|' + aujourdhui();
  if (B.cle !== cle) { B.cle = cle; vider(); }
  el.classList.add('mg');
  const vue = VUE = {el, ctx, plan: null, photos: String(ctx.reglage('melangeuse.photos', 'presque'))};
  dessiner();
  /* pas de plan (pas de réseau, serveur muet) : on note quand même */
  ctx.api('melangeuse.plan', {}).then(P => { if (VUE === vue && P && P.tournees) { vue.plan = P; infos(P); } }).catch(() => {});
}

if (typeof document !== 'undefined' && document.addEventListener)
  document.addEventListener('arvorik:ration', e => { const P = e.detail && e.detail.plan; if (P && P.tournees && affichee()) { VUE.plan = P; infos(P); } });

A.modules.bouses = {
  titre: 'Bouses',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20h14a3 3 0 0 0-1-6 3 3 0 0 0-2-5c-1-2-2-3-4-5 0 2-1 3-3 4a3 3 0 0 0-1 6 3 3 0 0 0-3 6z"/></svg>',
  groupe: 'sante',
  roles: ['salarie', 'chauffeur', 'kevin'],
  saisies: [{titre: 'Bouses', sous: 'le matin, avant de charger'}],
  rendre
};
})();
