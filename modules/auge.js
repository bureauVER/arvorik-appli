/* Module « Auge 6 h » (v0.6.8) – Ferme d'Arvorik.
   Chaque matin vers 6 h, celui qui fait les refus prend 4 photos de l'auge des vaches laitières, dit d'un toucher ce qu'il reste
   (vide / un peu / beaucoup / plus) et si ça chauffe. Kevin voit les photos et l'état sur le même écran (« Ce matin »).
   - « Envoyer » : la saisie part tout de suite (refus.auge6h), les photos ensuite, une par une (refus.auge_photo). Tout passe par la
     file du socle : le téléphone garde, reprend au retour du réseau, et le même numéro n'est jamais compté deux fois.
   - Brouillon gardé (réponses : localStorage ; photos : coffre du socle) si le téléphone se ferme.
   - La consigne vient de deciderLot (modules/refus.js), seule source de la règle. « Tu peux repousser » n'est écrit que si cette
     règle laisse les refus à l'auge : jamais quand ça chauffe.
   - Deux réglages pour Kevin : refus.auge_plus (la 4e réponse « Plus ») et refus.auge_court (parcours court : 5 touchers au lieu de 7).
   - Aucune photo n'est lue par Claude ici. Aucun prix. Aucune donnée de la ferme : les noms des repères sont un réglage.
   Voir docs/auge.md. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

const REPERES = ['Couloir sud, entrée (est)', 'Couloir sud, fond (ouest)', 'Couloir nord, entrée (est)', 'Couloir nord, fond (ouest)'];   // Kevin, 26/12/2026
const COTES = ['1', '2', '3', '4'];
/* minutes de ration : estimation à l'œil, les mêmes que AUGE_RESTES dans Refus.gs */
const RESTES = {vide: {titre: 'Vide', sous: 'plus rien', min: 0}, peu: {titre: 'Un peu', sous: 'environ 1 h', min: 60}, beaucoup: {titre: 'Beaucoup', sous: 'environ 3 h', min: 180}, plus: {titre: 'Plus', sous: 'environ 5 h', min: 300}};
const DELAI = 8;         // parcours court : secondes pour relire avant l'envoi
const LARGEUR = 1200, LOT = 'VL_BREHAND', CLE = 'arvorik_auge';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const hFr = s => { const m = /(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? Number(m[1]) + '\u00a0h\u00a0' + m[2] : '—'; };
const jjmm = s => String(s).slice(8, 10) + '/' + String(s).slice(5, 7);
const pluriel = (n, un, des) => n + ' ' + (n > 1 ? des : un);
const urlDe = p => 'data:' + (p.type || 'image/jpeg') + ';base64,' + p.base64;
const nomme = s => A.modules.refus && A.modules.refus.normPrenom ? A.modules.refus.normPrenom(s) : String(s || '').toLowerCase();

let CTX = null, EL = null, JOUR = null, ONGLET = null, BR = null, erreurLecture = '', refaire = false;
const IMG = {};          // photos en mémoire : {numéro:repère → {base64, type}}
const VUES = {};         // photos lues dans le Drive (Kevin) : {id Drive → adresse à afficher}
const contexte = () => CTX || (A.socle && A.socle.ctx && A.socle.ctx('auge'));
const moi = () => ((contexte() || {}).utilisateur || {}).prenom || '';
const estKevin = () => /^(kevin|admin)$/.test(((contexte() || {}).utilisateur || {}).role || '');

const restes = () => Object.keys(RESTES).filter(k => k !== 'plus' || reglageOui('refus.auge_plus', true));
const court = () => reglageOui('refus.auge_court', false);
function reglageOui(cle, defaut) { const c = contexte(); return c && c.reglage ? c.reglage(cle, defaut) !== false : defaut; }

function reperes(ctx) {
  const l = ctx && ctx.reglage ? ctx.reglage('refus.auge_reperes', REPERES) : REPERES;
  return REPERES.map((d, i) => String((Array.isArray(l) ? l : [])[i] || '').trim() || d);
}

/* ---------- la consigne : la règle est dans modules/refus.js (deciderLot), nulle part ailleurs ---------- */
function consigneAuge(reste, chauffe, o) {
  o = o || {};
  const R = A.modules.refus, code = o.lot || LOT;
  if (!RESTES[reste] || !['oui', 'non'].includes(chauffe)) return null;
  const s = R && R.deciderLot && R.reglagesDe ? R.reglagesDe(o.ctx) : null, lot = s && (R.LOTS || []).find(l => l.code === code);
  const d = s && R.deciderLot({resteMin: RESTES[reste].min, kg: null, chauffe, paille: 'non', mangeable: 'oui', lotCode: code, nomLot: lot ? lot.nom : '', maintenant: o.maintenant || new Date()}, s, o.jour);
  if (!d) return {titre: 'Demande à Kevin', detail: 'L\'appli n\'a pas pu calculer la consigne.' + (chauffe === 'oui' ? ' Ça chauffe : ne repousse rien.' : ''), couleur: 'orange', notee: '', repousser: false};
  return {titre: d.consigne, detail: d.detail, couleur: d.couleur, notee: d.consigneNotee, repousser: chauffe === 'non' && !d.jete && d.cas === 3};
}

/* ---------- brouillons : tous ceux du téléphone pour cette personne ; le dernier d'aujourd'hui est à l'écran ----------
   {id, date, heure, cree (instant de « Envoyer »), reste, chauffe, envoi: ''|'attente'|'parti'|'refuse', erreur, consigne, photos: {1: {prise_a, galerie, repere, etat}}}
   etat d'une photo : 'prise' (sur le téléphone), 'attente' (dans la file), 'parti', 'refuse', 'perdue' */
const cleLS = () => CLE + '_' + nomme(moi());
function liste() {
  if (BR && BR.qui === cleLS()) return BR.liste;
  let l = []; try { l = JSON.parse(localStorage.getItem(cleLS()) || '[]'); } catch (e) {}
  BR = {qui: cleLS(), liste: Array.isArray(l) ? l : []};
  return BR.liste;
}
function garder() { liste(); if (!moi()) return; try { localStorage.setItem(BR.qui, JSON.stringify(BR.liste)); } catch (e) {} }
function nouveau() {
  const d = {id: 'A' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), date: iso(new Date()), heure: '', reste: '', chauffe: '', envoi: '', erreur: '', photos: {}};
  liste().push(d); garder();
  return d;
}
const courant = () => liste().filter(d => d.date === iso(new Date())).pop() || null;
const brouillon = () => courant() || nouveau();
const clePhoto = (d, c) => d.id + ':' + c;
const idPhoto = (d, c) => d.id + '-p' + c;

async function lirePhoto(d, c) {
  const k = clePhoto(d, c); if (IMG[k]) return IMG[k];
  try { const p = await contexte().coffre.lire(k); if (p && p.base64) return (IMG[k] = p); } catch (e) {}
  return null;
}
async function poserPhoto(d, c, source, galerie) {
  const ctx = contexte();
  let p; try { p = await ctx.photo(source, LARGEUR); } catch (e) { ctx.bandeau(e.message); return; }
  if (!p || (d.photos[c] && !['prise', 'perdue'].includes(d.photos[c].etat))) return;
  const quand = galerie && source.lastModified ? new Date(source.lastModified) : new Date();
  const x = IMG[clePhoto(d, c)] = {base64: p.base64, type: p.type};
  try { await ctx.coffre.ecrire(clePhoto(d, c), x); }
  catch (e) { ctx.bandeau('Le téléphone ne peut pas garder la photo : ne ferme pas l\'appli avant de l\'avoir envoyée.', 'w'); }
  d.photos[c] = {prise_a: iso(quand) + ' ' + hm(quand), galerie: !!galerie, repere: reperes(ctx)[c - 1], etat: 'prise'};
  garder(); redessiner();
  if (d.envoi) expedier();
}
/* « fichier » reste dans la page : l'écran peut se redessiner pendant que l'appareil photo est ouvert */
function choisir(c, galerie) {
  const d = brouillon(), i = document.createElement('input');
  i.type = 'file'; i.accept = 'image/*'; i.className = 'ag-fichier'; if (!galerie) i.setAttribute('capture', 'environment');
  document.querySelectorAll('.ag-fichier').forEach(x => x.remove());
  document.body.appendChild(i);
  i.addEventListener('change', () => { const f = i.files && i.files[0]; i.remove(); if (f) poserPhoto(d, c, f, galerie); });
  i.click();
}

/* ---------- envoi ----------
   Un seul chemin, pour « Envoyer », pour une photo ajoutée après et pour la reprise : tout ce qui n'est ni dans la base ni dans la
   file du téléphone est remis dans la file, la saisie d'abord, puis les photos une par une. */
let enCours = null, encore = false;
function expedier() {
  if (enCours) { encore = true; return enCours; }
  enCours = (async () => { do { encore = false; await expedier1(); } while (encore); })().catch(e => console.warn('Auge 6 h :', e)).finally(() => { enCours = null; redessiner(); });
  return enCours;
}
async function expedier1() {
  const ctx = contexte(), auj = iso(new Date()); if (!moi() || !ctx) return;
  const L = liste(), file = {};
  (await ctx.saisiesGardees()).forEach(x => { file[x._id] = x; });
  for (const d of L.slice()) {
    if (d.envoi) {
      const srv = augesDuJour().find(a => a.id === d.id);
      const enFile = (x, id) => { if (!file[id]) return false; if (file[id].refus) { x.erreur = file[id].refus; return 'refuse'; } return (x.envoi || x.etat) === 'refuse' ? 'refuse' : 'attente'; };
      if (srv && srv.reste) d.envoi = 'parti';
      if (d.envoi !== 'parti') {
        d.envoi = enFile(d, d.id) || await mettre(d, 'refus.auge6h', {_id: d.id, _cree: d.cree, id: d.id, heure: d.heure, reste: d.reste, chauffe: d.chauffe, consigne: d.consigne ? d.consigne.notee : ''});
      }
      garder();
      for (const c of COTES) {
        const x = d.photos[c]; if (!x || x.etat === 'parti' || x.etat === 'perdue') continue;
        if (srv && srv.photos.some(p => p.cote === c)) { x.etat = 'parti'; continue; }
        const deja = enFile(x, idPhoto(d, c)); if (deja) { x.etat = deja; continue; }
        const photo = await lirePhoto(d, c); if (!photo) { x.etat = 'perdue'; garder(); continue; }
        x.etat = await mettre(x, 'refus.auge_photo', {_id: idPhoto(d, c), _cree: d.cree, id: d.id, cote: c, prise_a: x.prise_a, repere: x.repere, galerie: x.galerie, photo}, 'prise');
        garder();
      }
    }
    /* autre jour : la file a déjà sa copie, le brouillon ne sert plus */
    if (d.date !== auj && (!d.envoi || (!d.erreur && COTES.every(c => !d.photos[c] || d.photos[c].etat !== 'prise')))) {
      L.splice(L.indexOf(d), 1);
      COTES.forEach(c => { delete IMG[clePhoto(d, c)]; if (d.photos[c]) ctx.coffre.effacer(clePhoto(d, c)).catch(() => {}); });
    }
  }
  garder();
}
/* _file : la saisie est d'abord écrite sur le téléphone, puis envoyée tout de suite */
async function mettre(x, action, donnees, siErreur) {
  try { const r = await contexte().api(action, Object.assign({_ecriture: true, _file: true}, donnees)); x.erreur = ''; return r && r.enAttente ? 'attente' : 'parti'; }
  catch (e) { x.erreur = e.message; return siErreur || 'attente'; }
}
function envoyer() {
  const d = brouillon(); if (d.envoi || !d.reste || !d.chauffe) return;
  arreterCompte();
  const m = new Date(); d.heure = hm(m); d.cree = m.getTime();      // cree : si l'appli meurt ici et rouvre le lendemain, l'auge reste rangée au bon jour
  d.consigne = consigneAuge(d.reste, d.chauffe, {ctx: contexte(), jour: JOUR}); d.envoi = 'attente';
  garder(); redessiner();
  if (EL && EL.isConnected) scrollTo(0, 0);        // la consigne est en haut
  expedier();
}
/* parcours court (réglage refus.auge_court) : les 4 photos et la réponse sont là → l'écran montre ce qui va partir, et ça part seul
   après DELAI secondes. « Corriger » ou une photo refaite arrête tout : il faut alors toucher « Envoyer ». Appli quittée : ça part tout de suite. */
let COMPTE = null;
const nbPhotos = d => COTES.filter(c => d.photos[c] && d.photos[c].etat !== 'perdue').length;
const aRelire = d => !!d && court() && !d.envoi && !d.corrige && !!d.reste && !!d.chauffe && nbPhotos(d) === 4;
function arreterCompte() { if (COMPTE) clearInterval(COMPTE.minuterie); COMPTE = null; }
function compter(d) {
  if (COMPTE && COMPTE.id === d.id) return;
  arreterCompte();
  COMPTE = {id: d.id, fin: Date.now() + DELAI * 1000, minuterie: setInterval(() => {
    const x = courant(); if (!x || x.id !== COMPTE.id || !aRelire(x)) { arreterCompte(); return; }
    if (Date.now() >= COMPTE.fin) { envoyer(); return; }
    const z = EL && EL.querySelector('.ag-sec'); if (z) z.textContent = secondes();
  }, 250)};
}
const secondes = () => String(Math.max(1, Math.ceil((COMPTE.fin - Date.now()) / 1000)));
function partirSiQuitte() { if (COMPTE && aRelire(courant())) envoyer(); }
/* la file du socle a envoyé, essuyé un refus, ou la personne a effacé la saisie */
function suivreFile(ev) {
  const x = ev.detail || {}; if (!/^refus\.(auge6h|auge_photo)$/.test(x.action || '')) return;
  const etat = {'arvorik:envoye': 'parti', 'arvorik:refuse': 'refuse', 'arvorik:reessai': 'attente', 'arvorik:abandon': 'abandon'}[ev.type];
  if (x.reponse && x.reponse.auges) JOUR = x.reponse;
  liste().forEach(d => {
    if (x._id === d.id) { d.envoi = etat === 'abandon' ? '' : etat; d.erreur = x.erreur || ''; }
    COTES.forEach(c => { const p = d.photos[c]; if (!p || x._id !== idPhoto(d, c)) return; if (etat === 'abandon') delete d.photos[c]; else { p.etat = etat; p.erreur = x.erreur || ''; } });
  });
  garder(); redessiner(); signaler();
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', () => { if (document.hidden) partirSiQuitte(); });
  if (window.addEventListener) window.addEventListener('pagehide', partirSiQuitte);
  ['arvorik:envoye', 'arvorik:refuse', 'arvorik:reessai', 'arvorik:abandon'].forEach(n => document.addEventListener(n, suivreFile));
}
const signaler = () => { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'auge'}})); } catch (e) {} };

/* ---------- lecture ---------- */
async function charger(ctx, frais) {
  brancherDemo();
  try { JOUR = await ctx.api('refus.jour', frais ? {_frais: Date.now()} : {}); erreurLecture = ''; } catch (e) { erreurLecture = e.message; }
  return JOUR;
}
/* sans réseau, le socle rend la dernière réponse gardée : celle d'hier ne compte pas pour aujourd'hui */
const augesDuJour = () => (JOUR && JOUR.date === iso(new Date()) && Array.isArray(JOUR.auges)) ? JOUR.auges : [];
const serveurVieux = () => !!JOUR && !Array.isArray(JOUR.auges);

/* ---------- écran ---------- */
async function rendre(el, ctx) {
  CTX = ctx; EL = el; el.classList.add('ag'); if (!ctx.redessin) refaire = false;
  if (ctx.voit && !ctx.voit('refus')) { el.innerHTML = '<div class="card"><p>Cet écran va avec les refus. Demande à Kevin de t\'ouvrir les refus.</p></div>'; return; }
  if (!ONGLET || ctx.params.onglet) ONGLET = ctx.params.onglet || (estKevin() ? 'vue' : 'saisie');
  if (!estKevin()) ONGLET = 'saisie';
  dessiner();
  await charger(ctx);
  const d = courant(); if (d) await Promise.all(COTES.filter(c => d.photos[c]).map(c => lirePhoto(d, c)));
  dessiner();
  await expedier();
}
function redessiner() { if (EL && EL.isConnected) dessiner(); }
function dessiner() {
  const onglets = estKevin() ? `<div class="ag-onglets" role="tablist"><button type="button" role="tab" data-o="vue" aria-selected="${ONGLET === 'vue'}">Ce matin</button><button type="button" role="tab" data-o="saisie" aria-selected="${ONGLET === 'saisie'}">Je fais l'auge</button></div>` : '';
  if (ONGLET !== 'vue') { const d = courant(); if (aRelire(d)) compter(d); else arreterCompte(); }
  EL.innerHTML = onglets + (ONGLET === 'vue' ? htmlVue() : htmlSaisie());
  EL.onclick = clic;
  if (ONGLET === 'vue') montrerPhotos();
}
function clic(ev) {
  const b = ev.target.closest('button'); if (!b || b.disabled) return;
  const x = b.dataset;
  if (x.o) { ONGLET = x.o; dessiner(); return; }
  if ((x.photo || x.galerie || x.a === 'corriger') && COMPTE) { brouillon().corrige = true; garder(); dessiner(); if (x.a === 'corriger') return; }
  if (x.photo) return choisir(x.photo, false);
  if (x.galerie) return choisir(x.galerie, true);
  if (x.r) { const d = brouillon(); if (d.envoi) return; d.reste = x.r; d.chauffe = x.c; garder(); dessiner(); if (COMPTE) scrollTo(0, 0); return; }
  if (x.q) { const d = brouillon(); if (d.envoi) return; d[x.q] = x.v; garder(); dessiner(); return; }
  if (x.a === 'envoyer') return envoyer();
  if (x.a === 'refaire') { refaire = true; dessiner(); return; }
  if (x.a === 'refaire-non') { refaire = false; dessiner(); return; }
  if (x.a === 'refaire-oui') { refaire = false; nouveau(); dessiner(); scrollTo(0, 0); return; }
  if (x.a === 'actualiser') { b.disabled = true; charger(CTX, true).then(() => { if (erreurLecture) CTX.bandeau(erreurLecture); dessiner(); }); return; }
  if (x.vu) return noterVu(x.vu, b);
}

const APPAREIL = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.6"/></svg>';
const ETAT_PHOTO = {prise: 'Prise ✓', attente: 'Prise ✓ · attend', parti: 'Partie ✓', refuse: 'À corriger', perdue: 'Perdue : reprends-la'};
function caseP(d, c, nom) {
  const p = d.photos[c], img = IMG[clePhoto(d, c)], libre = !p || ['prise', 'perdue'].includes(p.etat);
  const vieille = p && p.galerie && p.prise_a.slice(0, 10) !== d.date ? `<span class="ag-vieille">Photo du ${esc(jjmm(p.prise_a))} ?</span>` : '';
  return `<div class="ag-case${p && p.etat !== 'perdue' ? ' ok' : ''}">
    <button type="button" class="ag-prendre" data-photo="${c}" ${libre ? '' : 'disabled'} aria-label="${esc((p ? 'Reprendre la photo : ' : 'Prendre la photo : ') + nom)}">
      ${p && img ? `<img alt="" src="${urlDe(img)}">` : APPAREIL}<b>${esc(nom)}</b>${p ? `<small>${esc(ETAT_PHOTO[p.etat] || '')}</small>` : ''}${vieille}</button>
    ${!p || p.etat === 'perdue' || (libre && p.galerie) ? `<button type="button" class="ag-galerie" data-galerie="${c}" aria-label="${esc('Choisir dans la galerie : ' + nom)}">Galerie</button>` : ''}</div>`;
}
function htmlSaisie() {
  const ctx = contexte(), d = courant() || {photos: {}, date: iso(new Date()), reste: '', chauffe: '', envoi: ''}, noms = reperes(ctx);
  const n = nbPhotos(d);
  const autre = augesDuJour().filter(a => a.reste && !liste().some(x => x.id === a.id)).pop();
  const tete = `<div class="ag-tete"><h2>Auge 6 h</h2><p class="mut">Vaches laitières</p></div>`;
  const cases = `<div class="ag-cases">${COTES.map((c, i) => caseP(d, c, noms[i])).join('')}</div>`;
  if (d.envoi) return tete + htmlConsigne(d.consigne) + htmlEtat(d, n) + (n < 4 ? `<p class="ag-aide">Il manque ${pluriel(4 - n, 'photo', 'photos')} : tu peux encore ${n === 3 ? 'l\'ajouter' : 'les ajouter'}.</p>` : '') + cases
    + (refaire ? '<div class="ag-carte" role="alertdialog" aria-label="Refaire l\'auge de ce matin ?"><h3>Refaire l\'auge de ce matin ?</h3><div class="ag-2"><button type="button" class="ag-opt" data-a="refaire-oui"><b>Oui</b></button><button type="button" class="ag-opt" data-a="refaire-non"><b>Non</b></button></div></div>'
      : '<button type="button" class="ag-lien" data-a="refaire">Je me suis trompé : refaire</button>');
  const opt = (q, v, t, s) => `<button type="button" class="ag-opt" data-q="${q}" data-v="${v}" aria-pressed="${d[q] === v}"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</button>`;
  const pret = d.reste && d.chauffe;
  if (COMPTE && COMPTE.id === d.id) return tete + `<div class="ag-carte ag-relire" role="status"><h3>${esc(RESTES[d.reste].titre)} · ${d.chauffe === 'oui' ? 'ça chauffe' : 'ça ne chauffe pas'} · 4 photos</h3><p>C'est juste ? Ça part tout seul dans <b class="ag-sec">${secondes()}</b> s.</p>
    <div class="ag-2"><button type="button" class="ag-opt" data-a="corriger"><b>Corriger</b></button><button type="button" class="ag-opt" data-a="envoyer"><b>Envoyer</b></button></div></div>` + cases;
  const deja = autre ? `<div class="ag-note bleu">Déjà fait ce matin par ${esc(autre.prenom)} à ${hFr(autre.heure)}. Tu peux le refaire si ça a changé.</div>` : '';
  const env = `<button type="button" class="ag-envoyer" data-a="envoyer" ${pret ? '' : 'disabled'}>Envoyer${n < 4 ? ` <small>(${pluriel(n, 'photo', 'photos')} sur 4)</small>` : ''}</button>`;
  if (court()) return tete + deja + cases + `<div class="ag-carte"><h3>Il en reste ? Ça chauffe ?</h3>${restes().map(k => `<div class="ag-ligne"><span><b>${RESTES[k].titre}</b><small>${RESTES[k].sous}</small></span>${
    ['non', 'oui'].map(v => `<button type="button" class="ag-opt" data-r="${k}" data-c="${v}" data-v="${v}" aria-pressed="${d.reste === k && d.chauffe === v}" aria-label="${RESTES[k].titre}, ${v === 'oui' ? 'ça chauffe' : 'ça ne chauffe pas'}"><b>${v === 'oui' ? 'Ça chauffe' : 'Ne chauffe pas'}</b></button>`).join('')}</div>`).join('')}</div>`
    + (pret ? env : `<p class="ag-aide">Touche une seule case : ça part après les 4 photos.</p>`);
  return tete + deja + cases
    + `<div class="ag-carte"><h3>Il en reste ?</h3><div class="ag-${restes().length}">${restes().map(k => opt('reste', k, RESTES[k].titre, RESTES[k].sous)).join('')}</div></div>
    <div class="ag-carte"><h3>Ça chauffe ?</h3><div class="ag-2">${opt('chauffe', 'non', 'Non')}${opt('chauffe', 'oui', 'Ça chauffe')}</div></div>
    ${env}
    ${pret ? '' : `<p class="ag-aide">${d.reste ? 'Dis si ça chauffe.' : 'Dis ce qu\'il en reste' + (d.chauffe ? '.' : ', et si ça chauffe.')}</p>`}`;
}
function htmlConsigne(k) {
  if (!k) return '';
  return `<div class="ag-consigne ${esc(k.couleur)}" role="status">${k.repousser ? '<div class="ag-ct">Tu peux repousser</div>' : `<div class="ag-ct">${esc(k.titre)}</div>`}<p>${esc(k.detail)}</p></div>`;
}
function htmlEtat(d, n) {
  const srv = augesDuJour().find(a => a.id === d.id), parties = COTES.filter(c => d.photos[c] && d.photos[c].etat === 'parti').length;
  const refusees = COTES.filter(c => d.photos[c] && d.photos[c].etat === 'refuse');
  let t, cl;
  if (d.envoi === 'refuse') { t = `À corriger : ${esc(d.erreur)} Rien n'est perdu : ouvre « Cette appli » pour la renvoyer.`; cl = 'rouge'; }
  else if (d.envoi === 'parti') { t = srv && srv.vu_a ? `Vu par Kevin à ${hFr(srv.vu_a)}` : 'Parti. Kevin peut le voir.'; cl = 'vert'; }
  else if (serveurVieux()) { t = 'Gardé sur le téléphone. Le serveur n\'est pas à jour : ça partira tout seul après sa mise à jour.'; cl = 'orange'; }
  else { t = 'Gardé sur le téléphone, pas encore parti.' + (d.erreur ? ' ' + esc(d.erreur) : ''); cl = 'gris'; }
  return `<div class="ag-note ${cl}" data-etat="${esc(d.envoi)}"><b>${t}</b><br>${esc(RESTES[d.reste].titre)} · ${d.chauffe === 'oui' ? 'ça chauffe' : 'ça ne chauffe pas'} · ${hFr(d.heure)}${n ? `<br>Photos parties : ${parties} sur ${n}` : ''}${
    refusees.length ? `<br>Photo à corriger : ${esc(d.photos[refusees[0]].erreur)} Ouvre « Cette appli ».` : ''}</div>`;
}

/* ---------- Kevin : l'auge de ce matin ---------- */
function htmlVue() {
  const l = augesDuJour().slice().reverse(), noms = reperes(contexte());
  const tete = `<div class="ag-tete"><h2>Auge de ce matin</h2><button type="button" class="ag-petit" data-a="actualiser">Actualiser</button></div>`;
  if (serveurVieux()) return tete + '<div class="ag-note orange">Le serveur n\'est pas à jour : l\'auge de 6 h n\'arrive pas encore ici.</div>';
  if (!l.length) return tete + `<div class="ag-note gris">${JOUR ? 'Pas encore fait ce matin.' : erreurLecture ? esc(erreurLecture) : 'Chargement…'}</div>`;
  return tete + l.map((a, i) => `<div class="ag-carte" data-auge="${esc(a.id)}">${i ? '<p class="mut">Avant :</p>' : ''}
    <div class="ag-qui"><b>${esc(a.prenom)}</b> à <b>${hFr(a.heure)}</b></div>
    ${a.reste ? `<div class="ag-etats"><span class="ag-et">${esc((RESTES[a.reste] || {titre: a.reste}).titre)}${a.resteMin ? ` <small>(${a.resteMin / 60} h, estimé)</small>` : ''}</span><span class="ag-et ${a.chauffe === 'oui' ? 'rouge' : 'vert'}">${a.chauffe === 'oui' ? 'Ça chauffe' : 'Ne chauffe pas'}</span></div>
      ${a.consigne ? `<p>Consigne donnée : <b>${esc(a.consigne)}</b></p>` : ''}` : '<p>La réponse n\'est pas encore arrivée.</p>'}
    <div class="ag-cases">${COTES.map((c, k) => { const p = a.photos.find(x => x.cote === c); return `<figure class="ag-fig">${p ? `<span class="ag-img" data-id="${esc(p.id || '')}">Photo…</span>` : '<span class="ag-img vide">Pas de photo</span>'}<figcaption>${esc((p && p.repere) || noms[k])}${p && p.prise_a ? ' · ' + (p.prise_a.slice(0, 10) === JOUR.date ? '' : 'le ' + esc(jjmm(p.prise_a)) + ' à ') + hFr(p.prise_a) : ''}${p && p.galerie ? ' (galerie)' : ''}</figcaption></figure>`; }).join('')}</div>
    ${a.vu_a ? `<div class="ag-note vert">Vu à ${hFr(a.vu_a)}</div>` : `<button type="button" class="ag-envoyer" data-vu="${esc(a.id)}">Vu</button>`}</div>`).join('');
}
/* photos lues une par une dans le Drive, gardées seulement en mémoire */
let lecture = false;
async function montrerPhotos() {
  const poser = z => { z.innerHTML = `<img alt="Photo de l'auge" src="${VUES[z.dataset.id]}">`; };
  EL.querySelectorAll('.ag-img[data-id]').forEach(z => { if (VUES[z.dataset.id]) poser(z); });
  if (lecture) return;
  lecture = true;
  try {
    let z;
    while (EL && EL.isConnected && ONGLET === 'vue' && (z = [...EL.querySelectorAll('.ag-img[data-id]')].find(x => !x.firstElementChild && !x.dataset.rate))) {
      const id = z.dataset.id;
      try { const r = id && await contexte().api('refus.photo', {id}); if (r && r.base64) VUES[id] = urlDe(r); } catch (e) {}
      EL.querySelectorAll('.ag-img[data-id]').forEach(x => { if (x.dataset.id !== id) return; if (VUES[id]) poser(x); else { x.dataset.rate = '1'; x.textContent = 'Photo pas lue'; } });
    }
  } finally { lecture = false; }
}
async function noterVu(id, b) {
  b.disabled = true;
  try {
    const r = await CTX.api('refus.auge_vue', {_ecriture: true, _id: 'vu-' + id, id}), a = augesDuJour().find(x => x.id === id);
    if (a) a.vu_a = (r && r.vu_a) || hm(new Date());
    if (r && r.enAttente) CTX.bandeau('« Vu » est gardé sur le téléphone, pas encore parti.', 'w');
    dessiner(); signaler();
  } catch (e) { CTX.bandeau(e.message); b.disabled = false; }
}

/* ---------- tuile d'accueil ---------- */
function resume(a) { return (RESTES[a.reste] || {titre: '?'}).titre.toLowerCase() + (a.chauffe === 'oui' ? ', ça chauffe' : ''); }
async function tuile(ctx) {
  if (ctx.voit && !ctx.voit('refus')) return null;
  if (!CTX) CTX = ctx;
  await charger(ctx);
  expedier();                       // une saisie coupée par la fermeture de l'appli repart d'ici aussi
  const titre = 'Auge 6 h', l = augesDuJour().filter(a => a.reste), a = l[l.length - 1], d = courant();
  if (estKevin() && a && nomme(a.prenom) !== nomme(moi())) return   /* sa propre auge : faite dès l'envoi */ {titre, sous: `${a.prenom} à ${hFr(a.heure)} : ${resume(a)}`, etat: a.vu_a ? 'ok' : a.chauffe === 'oui' ? 'alerte' : 'a_faire', badge: a.vu_a ? 'Vu' : 'À voir'};
  if (d && d.envoi && d.envoi !== 'parti') return {titre, sous: d.envoi === 'refuse' ? 'à corriger' : 'gardé sur le téléphone, pas encore parti', etat: d.envoi === 'refuse' ? 'alerte' : 'a_faire'};
  if (a) { const n = Math.max(a.photos.length, d && d.id === a.id ? COTES.filter(c => d.photos[c]).length : 0); return {titre, sous: `fait par ${a.prenom} à ${hFr(a.heure)}` + (n < 4 ? ` · ${pluriel(n, 'photo', 'photos')} sur 4` : ''), etat: 'ok'}; }
  const r = ctx.rolesDuJour && ctx.rolesDuJour(), refus = [].concat((r && r.roles && r.roles.refus) || []).map(nomme);
  return {titre, sous: '4 photos, ce qu\'il reste, et si ça chauffe', etat: refus.includes(nomme(moi())) ? 'a_faire' : ''};
}

/* ---------- démo : rien n'est enregistré ; les actions s'ajoutent à la démo des refus (même préfixe « refus. ») ---------- */
const DEMO = [];
function brancherDemo() {
  const R = A.modules.refus && A.modules.refus.demo; if (!R || R.auge6h) return;
  const jour = R.jour, trouver = d => { let a = DEMO.find(x => x.id === d.id); if (!a) { a = {id: d.id, prenom: moi(), heure: hm(new Date()), reste: '', resteMin: '', estime: true, chauffe: '', consigne: '', photos: [], vu_a: ''}; DEMO.push(a); } return a; };
  const J = () => Object.assign(jour(), {date: iso(new Date()), auges: JSON.parse(JSON.stringify(DEMO))}), images = {}, photo = R.photo;
  R.jour = J;
  R.auge6h = d => { Object.assign(trouver(d), {heure: d.heure, reste: d.reste, resteMin: RESTES[d.reste].min, chauffe: d.chauffe, consigne: d.consigne}); return J(); };
  R.auge_photo = d => { const a = trouver(d), id = d.id + d.cote; if (!images[id]) { images[id] = d.photo; a.photos.push({cote: d.cote, repere: d.repere, prise_a: d.prise_a, galerie: d.galerie, id}); } return {recu: true}; };
  R.auge_vue = d => ({vu_a: (trouver(d).vu_a = hm(new Date()))});
  R.photo = d => images[d.id] || photo(d);
}

A.modules.auge = {
  titre: 'Auge 6 h',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.6"/></svg>',
  groupe: 'alim',
  roles: ['salarie', 'chauffeur', 'kevin'],
  ouvertPour: c => c.reglage('refus.auge6h', true),
  reglages: {
    'refus.auge6h': {defaut: true, titre: 'Auge 6 h : écran ouvert (oui / non)'},
    'refus.auge_plus': {defaut: true, titre: 'Auge 6 h : 4e réponse « Plus », environ 5 h (oui / non)'},
    'refus.auge_court': {defaut: false, titre: 'Auge 6 h : parcours court, 5 touchers au lieu de 7, l\'envoi part seul après relecture (oui / non)'},
    'refus.auge_reperes': {defaut: REPERES, titre: 'Auge 6 h : noms des 4 photos, dans l\'ordre, séparés par « ; »'}
  },
  enAttendant: 'note les refus dans l\'écran « Refus ».',
  tuile, rendre,
  /* pour la page Refus : finir les envois coupés (toujours avec le contexte et le coffre de l'auge), et la démo */
  reprendre: expedier, _calc: {brancher: brancherDemo},
  /* pour les tests */
  consigneAuge, RESTES, REPERES
};
})();
