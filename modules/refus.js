/* Module « Refus » (v0.4) – Ferme d'Arvorik.
   Le matin, avant la mélangeuse : pour chaque lot, 2 photos de l'auge, les kg brut qui restent,
   « ça chauffe ou c'est très pailleux ? », auge grattée ?. L'appli affiche SEULEMENT des heures de ration :
   « il reste X h de ration (≈ Y kg brut) » (R2), puis la consigne exacte de Kevin (R5) et un message
   automatique au chauffeur du jour (qui vient du planning, R7). Grattage : 2 fois par semaine (R4).
   Les refus VL donnent l'heure de fin : la mélangeuse ajuste la ration toute seule (R13).
   Aucun prix ici. Aucune donnée de la ferme dans ce fichier : les vraies valeurs sont dans les réglages
   de la base. Les photos partent dans le Drive de la ferme (jamais sur GitHub).
   Maquettes : Refus_questions, Refus_consigne, Refus_regles.
   v0.5.3 (demande de Kevin du 07/12/2026) : le salarié dit pour combien d'HEURES de ration il reste (boutons) ; l'appli
   donne l'équivalent en kg brut et il confirme (« Oui » ou « À modifier ») ; nouvelle question « Les refus sont encore
   mangeables ? » ; si ça chauffe ou si c'est surtout de la paille : TOUT JETER (Bréhand : à la fumière de la métha,
   Kevin 01/01/2027 ; Plémy et Maguelo taries : jeter) ; plus mangeables sans chauffer : jeter seulement la partie abîmée (v0.5.5).
   v0.6.3 : une seule décision par lot (deciderLot) pour l'écran ET l'assistant vocal ; un brouillon par lot (réponses et photos)
   gardé sur le téléphone jusqu'à la validation ou la fin de la journée ; sans réseau, l'écran dit « Gardé sur le téléphone,
   pas encore parti » et le lot garde sa coche. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

/* ---------- lots (codes partagés avec la Partie Kevin et la mélangeuse) ---------- */
const LOTS = [
  {code: 'VL_BREHAND', nom: 'Vaches laitières', court: 'VL', tournee: 'VL'},
  {code: 'PREPA', nom: 'Prépa vêlage', court: 'Prépa vêlage', tournee: 'PREMIX'},
  {code: 'TAR_MAGUELO', nom: 'Maguelo taries', court: 'Maguelo taries', tournee: 'PREMIX'},
  {code: 'GEN_HANGAR', nom: 'Génisses hangar', court: 'Génisses hangar', tournee: 'PREMIX'},
  {code: 'GEN_PLEMY', nom: 'Génisses Plémy', court: 'Génisses Plémy', tournee: 'PLEMY'}
];
const lotDe = code => LOTS.find(l => l.code === code) || LOTS[0];

/* ---------- petits outils ---------- */
const esc0 = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
/* « 10:30 » → « 10 h 30 » */
const hFr = s => { if (!s) return '—'; const [h, m] = String(s).split(':'); return Number(h) + ' h ' + pad(Number(m) || 0); };
const minutesDe = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const versHHMM = min => { min = ((Math.round(min) % 1440) + 1440) % 1440; return pad(Math.floor(min / 60)) + ':' + pad(min % 60); };
const nombre = s => { const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
const kgFr = n => Math.round(n).toLocaleString('fr-FR');
const listeReglage = (v, d) => (Array.isArray(v) ? v : String(v ?? d).split(/[,;]\s*/)).map(x => String(x).trim()).filter(Boolean);

/* Heures de ration, arrondies au quart d'heure : 0 h 45, 1 h, 2 h 30 (R2 : on n'affiche que des heures). */
function heuresTxt(min) {
  const q = Math.max(0, Math.round(min / 15) * 15), h = Math.floor(q / 60), m = q % 60;
  return h + ' h' + (m ? ' ' + pad(m) : '');
}
/* La phrase unique de l'écran (R2). */
function phraseReste(min, kg) { return `il reste ${heuresTxt(min)} de ration` + (kg === null || kg === undefined || kg === '' ? '' : ` (≈ ${kgFr(kg)} kg brut)`); }
/* v0.5.3 : boutons des heures de ration qui restent (en minutes) */
const HEURES = [0, 30, 60, 90, 120, 150, 180, 240, 300, 360];

function reglages(ctx) {
  const r = (k, d) => (ctx && typeof ctx.reglage === 'function') ? ctx.reglage(k, d) : d;
  const n = (k, d) => { const v = Number(String(r(k, d)).replace(',', '.')); return isFinite(v) && v > 0 ? v : d; };
  const parSemaine = n('refus.grattage_par_semaine', 2);           // R4 : 2 fois par semaine
  const maxJours = Math.max(1, Math.ceil(7 / parSemaine));         // 2/semaine → au plus 4 jours entre deux grattages
  const conso = {};
  LOTS.forEach(l => { const v = Number(String(r('refus.conso_kg_h_' + l.code.toLowerCase(), 0)).replace(',', '.')); if (v > 0) conso[l.code] = v; });
  return {
    vide: n('refus.vide_h', 1) * 60,          // R1 : « vide » = moins de 1 h de ration
    seuil2: n('refus.seuil2_h', 2) * 60,      // R5 : moins de 2 h / plus de 2 h
    tempsDefaut: n('refus.temps_avant_distribution_min', 30),   // secours si la base n'a pas les médianes (R3)
    conso,                                     // kg brut / heure par lot, si Kevin l'impose (sinon ration du jour / 24)
    parSemaine, maxJours, rappel: Math.max(1, maxJours - 1),
    lotsGrattage: listeReglage(r('refus.grattage_lots', 'VL_BREHAND,PREPA')),
    lotsRegles: listeReglage(r('refus.lots_regles', 'VL_BREHAND,PREPA')),     // consigne imposée ; les autres : conseil
    lotsMessage: listeReglage(r('refus.lots_message', 'VL_BREHAND,PREPA')),
    photos: String(r('refus.photos', 'presque')),        // R6 : 2 photos presque obligatoires
    lots: listeReglage(r('refus.lots', LOTS.map(l => l.code).join(','))),
    lotsJeter: listeReglage(r('refus.lots_jeter', 'GEN_PLEMY,TAR_MAGUELO'))     // refus à jeter (v0.5.5 : + Maguelo taries) ; les autres lots : à la fumière de la métha (Bréhand)
  };
}

/* Consigne exacte de Kevin (R5), selon les heures de ration qui restent. */
/* v0.5.3 : ça chauffe ou c'est surtout de la paille → tout jeter (texte de Kevin du 07/12/2026).
   v0.5.5 (Kevin, 07/12) : plus mangeables SANS chauffer → jeter seulement la partie abîmée ; Maguelo taries : refus à jeter. */
function ouJeter(lotCode, s) {
  if (!s.lotsJeter.includes(lotCode)) return 'Mets-les dans la fumière de la métha.';
  return lotCode === 'GEN_PLEMY' ? 'Ici (Plémy), on les jette.' : 'Ces refus-là, on les jette.';
}
function consigneJeter(lotCode, raison, s) {
  return {titre: 'Jette tout', couleur: 'rouge',
    texte: `${raison} : jette tous les refus, directement. ` + ouJeter(lotCode, s) + " Nettoie toute la longueur de l'auge."};
}
function consigneAbimee(lotCode, s) {
  return {titre: 'Jette la partie abîmée', couleur: 'orange',
    texte: 'Les refus ne sont plus mangeables par endroits, sans chauffer : jette seulement la partie abîmée, repousse le reste. ' + ouJeter(lotCode, s).replace('Mets-les', 'Mets la partie abîmée').replace('Ces refus-là, on les jette', 'Cette partie-là, on la jette').replace('on les jette', 'on la jette')};
}
const CONSIGNES = {
  1: {titre: "Nettoie toute l'auge", couleur: 'rouge',
      texte: "Nettoie toute la longueur de l'auge. Jette tous les refus mauvais (chauds ou très pailleux). Repousse ce qui est bon sur le dernier cornadis."},
  2: {titre: 'Jette le mauvais, repousse le bon', couleur: 'orange',
      texte: 'Jette le mauvais. Repousse le bon sur les deux derniers cornadis.'},
  3: {titre: 'Laisse et repousse', couleur: 'vert',
      texte: 'Laisse les refus. Repousse pour que les vaches continuent à manger. Jette seulement les zones très pailleuses ou qui chauffent.'}
};

/* ---------- la décision ----------
   e = {kg (brut restant), consoH (kg brut/h), chauffe:'oui'|'non', maintenant:Date, nomLot, temps:{chargement, melange}}
   s = reglages()                                                                                  */
function decider(e, s) {
  const now = e.maintenant || new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const consoH = Number(e.consoH) || 0;
  /* v0.5.3 : le salarié donne les heures (e.resteMin) ; sinon les kg (consommation du lot connue) */
  const kg = e.kg === null || e.kg === undefined || e.kg === '' ? (e.resteMin !== undefined && e.resteMin !== null && consoH > 0 ? Math.round(e.resteMin / 60 * consoH) : null) : Math.max(0, Number(e.kg) || 0);
  if ((e.resteMin === undefined || e.resteMin === null) && !(consoH > 0)) return null;   // ni heures ni consommation : pas de décision
  const reste = e.resteMin !== undefined && e.resteMin !== null ? Math.max(0, Math.round(e.resteMin)) : Math.round(kg / consoH * 60);   // minutes de ration
  const cas = reste < s.vide ? 1 : reste < s.seuil2 ? 2 : 3;
  const c = CONSIGNES[cas], lot = e.nomLot || 'le lot';
  const t = e.temps || {}, avant = (Number(t.chargement) || 0) + (Number(t.melange) || 0) || s.tempsDefaut;
  const finMin = nowMin + reste, fin = versHHMM(finMin), pasAvantMin = finMin - avant;
  const d = {cas, reste, kg, consoH, fin, couleur: c.couleur, consigne: c.titre, detail: c.texte, phrase: phraseReste(reste, kg),
    tempsAvant: avant, grattage: false, chauffeur: {type: 'maintenant', heure: null}};
  /* v0.5.9 (Kevin, 10/12) : « Il reste de la ration jusqu'à 10 h 51 » (plus de « attends, ne charge pas avant… ») ;
     l'heure de la mélangeuse vient du planning des mélangeuses */
  if (reste <= 5) d.chauffeur.texte = `${lot} : il ne reste plus de ration. Prépare maintenant.`;
  else if (pasAvantMin <= nowMin + 5) d.chauffeur.texte = `${lot} : il reste de la ration jusqu'à ${hFr(fin)}. Prépare maintenant.`;
  else d.chauffeur = {type: 'pas_avant', heure: versHHMM(pasAvantMin), texte: `${lot} : il reste de la ration jusqu'à ${hFr(fin)}.`};
  /* v0.5.3 : ça chauffe / surtout de la paille → tout jeter ; v0.5.9 : deux questions séparées */
  const sj = s && s.lotsJeter ? s : {lotsJeter: ['GEN_PLEMY', 'TAR_MAGUELO']};
  const chauffe = e.chauffe === 'oui', paille = e.paille === 'oui';
  /* v0.5.6b (Kevin, 07/12) : VL et prépa vêlage : refus qui chauffent ou plus mangeables → les retirer ET gratter l'auge à la lame orange */
  const lame = ['VL_BREHAND', 'PREPA'].includes(e.lotCode) && (chauffe || paille || e.mangeable === 'non');
  if (chauffe || paille) {
    const raison = chauffe && paille ? "Ça chauffe et c'est surtout de la paille" : chauffe ? 'Ça chauffe' : "C'est surtout de la paille";
    const j = consigneJeter(e.lotCode, raison, sj);
    Object.assign(d, {couleur: j.couleur, consigne: j.titre, detail: j.texte, jete: true});
    d.chauffeur = {type: 'maintenant', heure: null, texte: `${lot} : refus jetés (${raison.toLowerCase()}). Prépare maintenant.`};
  } else if (e.mangeable === 'non') {
    /* v0.5.5 : plus mangeables sans chauffer → seulement la partie abîmée ; l'heure de la mélangeuse reste celle des heures de ration */
    const j = consigneAbimee(e.lotCode, sj);
    Object.assign(d, {couleur: j.couleur, consigne: j.titre, detail: j.texte, jete: 'partie'});
  }
  if (lame) { d.detail += " Une fois les refus retirés, gratte l'auge à la lame orange."; d.consigne += ' + lame orange'; d.grattage = true; d.lameOrange = true; }
  return d;
}

/* v0.6.3 : la décision complète d'un lot (consigne, imposée ou non, grattage dû, texte noté dans la base).
   SEULE source pour l'écran Refus et pour l'assistant vocal : la règle n'est écrite nulle part ailleurs.
   e = celui de decider() + lotCode, gratte ('oui' = auge déjà grattée ce matin) ; jour = réponse de refus.jour (grattages) */
function deciderLot(e, s, jour) {
  const d = decider(e, s); if (!d) return null;
  const g = (((jour && jour.lots) || {})[e.lotCode] || {}).grattage;
  d.impose = s.lotsRegles.includes(e.lotCode);
  /* grattage : au jour maximum, la consigne du jour devient « gratte l'auge » */
  const grattee = d.lameOrange || e.gratte === 'oui';
  d.gratt = s.lotsGrattage.includes(e.lotCode) ? etatGrattage(grattee ? 0 : g ? g.jours : null, (g ? g.sur7 : 0) + (grattee ? 1 : 0), s) : null;
  if (!d.lameOrange && d.gratt && d.gratt.niveau === 'consigne') { d.grattage = true; d.detail += " Puis gratte l'auge aujourd'hui, à la lame orange."; }
  d.consigneNotee = d.consigne + (d.jete === 'partie' ? ' (plus mangeables par endroits)' : !d.jete ? ''
    : e.chauffe === 'oui' && e.paille === 'oui' ? ' (ça chauffe et surtout de la paille)' : e.chauffe === 'oui' ? ' (ça chauffe)' : ' (surtout de la paille)');
  return d;
}

/* Grattage (R4 : 2 fois par semaine) : jours depuis le dernier (null = jamais noté), nombre sur 7 jours → état */
function etatGrattage(jours, sur7, s) {
  const nb = Number(sur7) || 0, suivi = ` (${nb} sur ${s.parSemaine} ces 7 derniers jours)`;
  if (jours === null || jours === undefined) return {niveau: 'inconnu', texte: 'Aucun grattage noté.'};
  if (jours >= s.maxJours) return {niveau: 'consigne', texte: `Dernier grattage il y a ${jours} jours : à gratter aujourd'hui${suivi}.`};
  if (jours >= s.rappel) return {niveau: 'rappel', texte: `Dernier grattage il y a ${jours} jours : à gratter demain au plus tard${suivi}.`};
  return {niveau: 'ok', texte: (jours === 0 ? "Gratté aujourd'hui" : `Dernier grattage il y a ${jours} jour${jours > 1 ? 's' : ''}`) + suivi + '.'};
}

/* ---------- photo : bloc du socle, ou petit secours si le socle ne l'a pas ---------- */
const RAISONS = ['Appareil en panne', 'Animal dangereux', 'Urgence', 'Autre'];
function photoEtape(ctx, el, o) {
  if (ctx && typeof ctx.photoEtape === 'function') return ctx.photoEtape(el, Object.assign({envoyer: false}, o));   // le module garde la photo
  return new Promise(res => {
    el.innerHTML = `<div class="rf-ph"><label class="rf-phb"><input type="file" accept="image/*" capture="environment" hidden>
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6l2-3h4l2 3"/></svg>Prendre la photo</label>
      <select class="rf-raison" aria-label="Pas de photo : pourquoi ?"><option value="">Pas de photo ? Choisis pourquoi</option>${RAISONS.map(r => `<option>${r}</option>`).join('')}</select></div>`;
    el.querySelector('input').addEventListener('change', async ev => {
      const f = ev.target.files[0]; if (!f) return;
      const p = ctx && ctx.photo ? await ctx.photo(ev.target) : {base64: '', type: f.type};
      el.querySelector('.rf-phb').classList.add('ok'); el.querySelector('.rf-phb').lastChild.textContent = 'Prise ' + hFr(hm(new Date()));
      res({photo: p, raison: null, choixExemple: null, chiffreLu: null});
    });
    el.querySelector('select').addEventListener('change', ev => { if (ev.target.value) res({photo: null, raison: ev.target.value, choixExemple: null, chiffreLu: null}); });
  });
}

/* ---------- le module ---------- */
const etat = {jour: null, onglet: 'refus', lot: null, vue: 'questions', rep: null, dec: null};
let CTX = null, EL = null;

function nouvellesReponses() { return {resteMin: null, kg: null, kgConfirme: false, modifier: false, mangeable: '', chauffe: '', paille: '', gratte: '', photos: {entree: null, fond: null}}; }
const api = (action, d) => CTX.api('refus.' + action, d || {});
const kevin = ctx => /^(kevin|admin)$/.test(((ctx && ctx.utilisateur) || {}).role || '');

/* ---------- v0.6.3 : gardé sur le téléphone ----------
   BR = brouillons du jour, un par lot : réponses dans localStorage, photos dans IndexedDB (trop lourdes pour localStorage).
   ATT = saisies du jour gardées dans la file d'attente du socle, pas encore reçues par la base : {refus: {lot: …}, gratt: {lot: …}}. */
const CLE_BR = 'arvorik_refus_brouillons', CLE_ATT = 'arvorik_refus_attente';
const isoJour = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const lireLS = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const ecrireLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const monPrenom = () => ((CTX && CTX.utilisateur) || (A.socle && A.socle.utilisateur && A.socle.utilisateur()) || {}).prenom || '';
const quiSuisJe = () => normPrenom(monPrenom());
const PHOTOS = (() => {
  let dbp = null;
  const ouvrir = () => dbp || (dbp = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('IndexedDB absent'));
    const q = indexedDB.open('arvorik_refus', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('photos', {keyPath: 'cle'});
    q.onsuccess = () => res(q.result); q.onerror = () => { dbp = null; rej(q.error); };
  }));
  const tx = async (mode, fn) => { const db = await ouvrir(); return new Promise((res, rej) => { const t = db.transaction('photos', mode), q = fn(t.objectStore('photos')); t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error); }); };
  return {tout: () => tx('readonly', o => o.getAll()), ecrire: v => tx('readwrite', o => o.put(v)), suppr: k => tx('readwrite', o => o.delete(k))};
})();
let BR = null, ATT = null;
function attente() {
  if (!ATT) ATT = lireLS(CLE_ATT);
  if (!ATT || ATT.date !== isoJour()) ATT = {date: isoJour(), refus: {}, gratt: {}};
  return ATT;
}
/* brouillon du jour de la personne ; celui des autres jours n'est pas repris */
function brouillons() {
  if (BR && BR.date === isoJour() && BR.qui === quiSuisJe()) return BR;
  BR = {date: isoJour(), qui: quiSuisJe(), lots: {}, photosLues: false};
  const l = lireLS(CLE_BR + '_' + BR.qui);
  if (l && l.date === BR.date) Object.keys(l.lots || {}).forEach(k => { BR.lots[k] = Object.assign(nouvellesReponses(), l.lots[k], {photos: {entree: null, fond: null}}); });
  return BR;
}
/* avant le premier affichage : remet les photos dans les brouillons ; efface celles des autres jours */
async function reprendrePhotos() {
  const b = brouillons(); if (b.photosLues) return;
  try {
    (await Promise.race([PHOTOS.tout(), new Promise(ok => setTimeout(() => ok([]), 3000))])).forEach(x => {
      if (x.date !== b.date || (x.qui === b.qui && !b.lots[x.lot])) { PHOTOS.suppr(x.cle).catch(() => {}); return; }
      if (x.qui !== b.qui || b.lots[x.lot].photos[x.cote]) return;
      const p = x.snap.photo;      // l'aperçu n'est pas gardé (il doublerait la taille) : on le refait
      if (p && p.base64) Object.defineProperty(p, 'dataUrl', {value: 'data:' + (p.type || 'image/jpeg') + ';base64,' + p.base64, enumerable: false, writable: true, configurable: true});
      b.lots[x.lot].photos[x.cote] = x.snap;
    });
  } catch (e) { /* pas d'IndexedDB : les photos restent en mémoire tant que l'appli est ouverte */ }
  b.photosLues = true;
}
function garderBrouillons() {
  const b = brouillons(), lots = {};
  Object.keys(b.lots).forEach(k => { lots[k] = Object.assign({}, b.lots[k], {photos: undefined}); });
  if (b.qui) ecrireLS(CLE_BR + '_' + b.qui, {date: b.date, lots});
}
const clePhoto = (lot, cote) => [quiSuisJe(), lot, cote].join('|');
/* une réponse ou une photo vient de changer : le brouillon du lot est gardé (cote : la photo à garder aussi) */
function garder(lot, rep, cote) {
  rep.valide = null; rep.n = (rep.n || 0) + 1; rep.heure = hm(new Date());
  brouillons().lots[lot] = rep; garderBrouillons();
  if (cote && rep.photos[cote]) PHOTOS.ecrire({cle: clePhoto(lot, cote), date: isoJour(), qui: quiSuisJe(), lot, cote, snap: rep.photos[cote]}).catch(() => {});
}
/* la base a reçu la saisie du lot : son brouillon ne sert plus */
function oublierBrouillon(lot) {
  const b = brouillons(); if (!b.lots[lot]) return;
  delete b.lots[lot]; garderBrouillons();
  ['entree', 'fond'].forEach(c => PHOTOS.suppr(clePhoto(lot, c)).catch(() => {}));
}
/* les lots tels que l'écran doit les montrer : la base + ce qui attend encore sur le téléphone (attente: true) */
function lotsVus() {
  const J = (etat.jour && etat.jour.lots) || {}, a = attente(), out = Object.assign({}, J);
  Object.keys(a.refus).forEach(k => { out[k] = Object.assign({}, out[k], {dernier: Object.assign({attente: true}, a.refus[k])}); });
  Object.keys(a.gratt).forEach(k => {
    const g = (out[k] && out[k].grattage) || {};
    out[k] = Object.assign({}, out[k], {grattage: {date: jjmm(), jours: 0, sur7: (g.sur7 || 0) + (g.jours === 0 ? 0 : 1), prenom: a.gratt[k].prenom, attente: true}});
  });
  return out;
}
const jjmm = () => { const d = new Date(); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); };
/* réponse d'une écriture : la base a répondu (on prend son état du jour) ou la saisie attend sur le téléphone.
   → true si elle est encore sur le téléphone. Appelé aussi par l'assistant vocal. */
function noterReponse(action, d, rep) {
  const a = attente();
  if (rep && rep.enAttente) {
    const x = {id: d.id || '', _id: rep._id || d._id, heure: d.heure, prenom: monPrenom()};
    if (action === 'enregistrer') a.refus[d.lot] = Object.assign(x, {kgRestant: d.kgRestant, resteMin: d.resteMin, chauffe: d.chauffe, paille: d.paille, mangeable: d.mangeable, fin: d.fin, cas: d.cas, consigne: d.consigne,
      photos: ['entree', 'fond'].filter(k => d.photos && d.photos[k]).length, raisons: Object.values(d.raisons || {}).filter(Boolean).join(', '), photoIds: [], fait: ''});
    else if (action === 'grattage' || (action === 'fait' && d.grattage)) a.gratt[d.lot] = x;
    ecrireLS(CLE_ATT, a); signaler();
    return true;
  }
  if (rep && rep.lots) etat.jour = rep;
  if (action === 'enregistrer' && a.refus[d.lot]) { delete a.refus[d.lot]; ecrireLS(CLE_ATT, a); }   // refait en ligne : c'est cette saisie qui compte
  signaler();
  return false;
}
/* la file du socle a envoyé (ou la base a refusé) une saisie gardée */
function fileATraite(ev) {
  if (ev.type === 'arvorik:abandon') {      // effacée par la personne : le lot n'est plus « noté »
    const a = attente(); let change = false;
    ['refus', 'gratt'].forEach(t => Object.keys(a[t]).forEach(lot => { if (a[t][lot]._id === (ev.detail || {})._id) { delete a[t][lot]; change = true; } }));
    if (change) { ecrireLS(CLE_ATT, a); signaler(); }
    return;
  }
  const x = ev.detail || {}, m = /^refus\.(enregistrer|fait|grattage)$/.exec(x.action || ''), refusee = ev.type === 'arvorik:refuse', d = etat.dec;
  if (x.action === 'messages.envoyer' && d && d.messageId === x._id) { d.messageId = null; if (refusee) d.messageErreur = x.erreur; else d.messageEnvoye = true; }
  else if (!m) return;
  else {
    const a = attente();
    if (x.reponse && x.reponse.lots) etat.jour = x.reponse;
    ['refus', 'gratt'].forEach(t => Object.keys(a[t]).forEach(lot => {
      if (a[t][lot]._id !== x._id) return;
      const id = a[t][lot].id; delete a[t][lot];
      if (t !== 'refus') return;
      if (d && d.id === id) d.envoi = refusee ? 'Pas envoyé : ' + x.erreur : 'ok';
      const b = brouillons().lots[lot]; if (!b || !b.valide || b.valide.id !== id) return;   // réponses changées depuis : on les garde
      if (refusee) { b.valide = null; b.refuse = x.erreur; garderBrouillons(); } else oublierBrouillon(lot);
    }));
    ecrireLS(CLE_ATT, a); signaler();
  }
  if (!EL || !EL.isConnected) return;
  if (etat.onglet === 'grattage' || (etat.onglet === 'refus' && etat.vue === 'consigne')) dessiner(); else majEtatLot();   // questions en cours : on ne redessine pas tout
}
if (typeof document !== 'undefined' && document.addEventListener) ['arvorik:envoye', 'arvorik:refuse', 'arvorik:abandon'].forEach(n => document.addEventListener(n, fileATraite));

async function charger() {
  try {
    etat.jour = await api('jour');
    const J = etat.jour, a = attente();
    /* sans réseau, le socle rend la dernière réponse gardée : celle d'hier ne coche pas les lots d'aujourd'hui */
    if (J && J.date && J.date !== isoJour() && J.lots) etat.jour = Object.assign({}, J, {vl: null, lots: Object.keys(J.lots).reduce((o, k) => { o[k] = Object.assign({}, J.lots[k], {dernier: null}); return o; }, {})});
    else if (J && J.lots) {     // parti pendant que cet écran était fermé
      Object.keys(a.refus).forEach(k => { const s = J.lots[k] && J.lots[k].dernier; if (!s || s.id !== a.refus[k].id) return;
        delete a.refus[k]; const b = brouillons().lots[k]; if (b && b.valide && b.valide.id === s.id) oublierBrouillon(k); });
      ecrireLS(CLE_ATT, a);
    }
  }
  catch (e) { if (CTX.bandeau) CTX.bandeau('Refus : ' + e.message); etat.jour = etat.jour || {lots: {}}; }
  signaler();
  return etat.jour;
}

/* prévient le socle que la tuile d'accueil peut changer (tuile() est synchrone) */
function signaler() { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'refus'}})); } catch (e) {} }

function lotsActifs(s) { return LOTS.filter(l => s.lots.includes(l.code)); }
function prochainLot(s) {
  const L = lotsActifs(s), J = lotsVus();
  return (L.find(l => !(J[l.code] && J[l.code].dernier)) || L[0]).code;
}
/* consommation horaire du lot : réglage de Kevin, sinon ration du jour / 24 (calculée par la base) */
function consoDe(code, s, jour = etat.jour) { return s.conso[code] || ((jour && jour.consoH) || {})[code] || null; }
function tempsDe(lot) { return ((etat.jour && etat.jour.tempsRef) || {})[lot.tournee] || null; }
function roleTxt(r) { return Array.isArray(r) ? r.join(', ') : (r || ''); }
/* prénoms comparés sans accents ni « h » ni lettres doublées (règle du socle : Mathéo = Matteo) */
const normPrenom = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/h/g, '').replace(/(.)\1+/g, '$1').trim();
function estMoi(prenom) { const moi = CTX && CTX.utilisateur && CTX.utilisateur.prenom; return !!(prenom && moi && normPrenom(prenom) === normPrenom(moi)); }

function rendre(el, ctx) {
  CTX = ctx;
  if (A.refusPage && A.refusPage.rendre) { EL = null; return A.refusPage.rendre(el, ctx); }   // lot 2 : la page unique ; sinon l'écran d'avant
  EL = el; el.classList.add('rf');
  const s = reglages(ctx);
  el.innerHTML = `<div class="rf-onglets" role="tablist">
      <button role="tab" data-o="refus">Refus</button><button role="tab" data-o="grattage">Grattage</button>${kevin(ctx) ? '<button role="tab" data-o="regles">Règles</button>' : ''}
    </div><div class="rf-corps"><p class="rf-mut">Chargement…</p></div>`;
  el.querySelector('.rf-onglets').addEventListener('click', e => { const b = e.target.closest('button[data-o]'); if (b) { etat.onglet = b.dataset.o; dessiner(); } });
  Promise.all([charger(), reprendrePhotos()]).then(() => { if (!etat.lot) etat.lot = prochainLot(s); dessiner(); });
}

function dessiner() {
  const s = reglages(CTX);
  EL.querySelectorAll('.rf-onglets button').forEach(b => b.setAttribute('aria-selected', b.dataset.o === etat.onglet));
  const c = EL.querySelector('.rf-corps');
  if (etat.onglet === 'grattage') return dessinerGrattage(c, s);
  if (etat.onglet === 'regles') return dessinerRegles(c, s);
  if (etat.vue === 'consigne') return dessinerConsigne(c, s);
  dessinerQuestions(c, s);
}

/* ---------- écran 1 : les questions ---------- */
function puces(s) {
  const J = lotsVus();
  return `<div class="rf-puces">${lotsActifs(s).map(l => `<button class="rf-puce${l.code === etat.lot ? ' on' : ''}${J[l.code] && J[l.code].dernier ? ' fait' : ''}" data-lot="${l.code}">${J[l.code] && J[l.code].dernier ? '✓ ' : ''}${esc0(l.court)}</button>`).join('')}</div>`;
}
/* ce que l'écran sait déjà du lot : reçu par la base, gardé sur le téléphone, refusé par la base, ou brouillon repris */
function etatLot() {
  const deja = (lotsVus()[etat.lot] || {}).dernier, b = brouillons().lots[etat.lot];
  if (b && b.refuse) return `<div class="rf-note b">Ta saisie n'est pas partie : ${esc0(String(b.refuse).replace(/[.\s]*$/, '.'))} Tes réponses et tes photos sont encore là : vérifie, puis touche « Voir la consigne ».</div>`;
  if (deja && deja.attente) return `<div class="rf-note w"><b>Gardé sur le téléphone, pas encore parti.</b> Saisi à ${hFr(deja.heure)} : « ${esc0(deja.consigne)} ». ${b && !b.valide ? 'Tu as changé des réponses depuis : touche « Voir la consigne » pour les envoyer.' : 'Ça partira tout seul avec le réseau : rien à refaire.'}</div>`;
  const reprise = b ? `<div class="rf-note ok">Tes réponses de ${hFr(b.heure)} sont encore là : continue.</div>` : '';
  return (deja ? `<div class="rf-info">Déjà fait ce matin par ${esc0(deja.prenom)} à ${hFr(deja.heure)} : « ${esc0(deja.consigne)} ». Tu peux le refaire si ça a changé.</div>` : '') + reprise;
}
function majEtatLot() {
  const p = EL && EL.querySelector('.rf-puces'), z = EL && EL.querySelector('.rf-etatlot'); if (!p || !z) return;
  const t = document.createElement('div'); t.innerHTML = puces(reglages(CTX));
  p.innerHTML = t.firstElementChild.innerHTML; z.innerHTML = etatLot();
}
function bouton2(q, v, txt) { return `<button class="rf-oui-non" data-q="${q}" data-v="${v}" aria-pressed="${!!etat.rep && etat.rep[q] === v}">${txt}</button>`; }

function dessinerQuestions(c, s) {
  const L = lotsActifs(s), i = L.findIndex(l => l.code === etat.lot), lot = lotDe(etat.lot);
  const info = lotsVus()[lot.code] || {};
  const rep = etat.rep = brouillons().lots[lot.code] || nouvellesReponses(); etat.dec = null;
  const g = etatGrattage(info.grattage ? info.grattage.jours : null, info.grattage ? info.grattage.sur7 : 0, s);
  const surveille = s.lotsGrattage.includes(lot.code);
  const consoH = consoDe(lot.code, s);
  const roles = (etat.jour && etat.jour.roles) || {};
  c.innerHTML = `<div class="rf-tete"><div class="rf-mut">Refus du matin · lot ${i + 1} sur ${L.length}${roles.refus ? ' · planning : ' + esc0(roleTxt(roles.refus)) : ''}</div><h2>${esc0(lot.nom)}</h2></div>
    ${puces(s)}
    <div class="rf-etatlot">${etatLot()}</div>
    <div class="rf-carte" data-bloc="q1"><div class="rf-q">1. Deux photos de l'auge</div>
      <div class="rf-aide">Une photo à chaque bout.${s.photos === 'non' ? ' Facultatives.' : ' Sans photo, choisis pourquoi.'}</div>
      <div class="rf-2 rf-photos"><div><div data-photo="entree"></div><div class="rf-leg">Côté entrée</div></div><div><div data-photo="fond"></div><div class="rf-leg">Côté fond</div></div></div></div>
    <div class="rf-carte" data-bloc="q2"><div class="rf-q">2. Il reste pour combien de temps de ration ?</div>
      <div class="rf-aide">Tout ce qui reste dans l'auge, bon ou mauvais. En heures, comme on en parle.</div>
      <div class="rf-heures">${HEURES.map(m => `<button class="rf-h" data-min="${m}" aria-pressed="false">${heuresTxt(m)}${m === HEURES[HEURES.length - 1] ? ' ou +' : ''}</button>`).join('')}</div>
      <div class="rf-kgl rf-fin"><button class="rf-pm" data-pasm="-15" aria-label="Moins 15 minutes">−15 min</button><b id="rf-hchoisi" class="rf-hval">—</b><button class="rf-pm" data-pasm="15" aria-label="Plus 15 minutes">+15 min</button></div>
      <div class="rf-conf" id="rf-conf" aria-live="polite"></div></div>
    <div class="rf-carte" data-bloc="q3"><div class="rf-q">3. Les refus sont encore mangeables ?</div>
      <div class="rf-2">${bouton2('mangeable', 'oui', 'Oui')}${bouton2('mangeable', 'non', 'Non')}</div></div>
    <div class="rf-carte" data-bloc="q3b"><div class="rf-q">4. Ça chauffe ?</div>
      <div class="rf-aide">Mets la main dedans : tiède ou chaud, ça chauffe. Oui = on jette tout.</div>
      <div class="rf-2">${bouton2('chauffe', 'oui', 'Oui')}${bouton2('chauffe', 'non', 'Non')}</div></div>
    <div class="rf-carte" data-bloc="q3c"><div class="rf-q">5. C'est surtout de la paille ?</div>
      <div class="rf-aide">Les vaches ont trié : il reste surtout de la paille ou du foin. Oui = on jette tout.</div>
      <div class="rf-2">${bouton2('paille', 'oui', 'Oui')}${bouton2('paille', 'non', 'Non')}</div></div>
    ${surveille || info.grattage ? `<div class="rf-note ${g.niveau === 'ok' ? 'ok' : g.niveau === 'inconnu' ? '' : 'w'}">Grattage : ${esc0(g.texte)} L'appli te dira quand gratter.</div>` : ''}
    ${consoH ? '' : `<div class="rf-note b">Consommation du lot inconnue : l'appli ne peut pas donner les kg. Écris-les à la question 2 ; Kevin règle « refus.conso_kg_h_${lot.code.toLowerCase()} ».</div>`}
    <button class="rf-grand" id="rf-voir" disabled>Voir la consigne <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
    <button class="rf-lien" id="rf-passer">Pas sur place : passer ce lot</button>`;

  c.querySelector('.rf-puces').addEventListener('click', e => { const b = e.target.closest('[data-lot]'); if (b) { etat.lot = b.dataset.lot; etat.vue = 'questions'; dessiner(); } });
  c.querySelectorAll('.rf-oui-non').forEach(b => b.addEventListener('click', () => {
    rep[b.dataset.q] = b.dataset.v; garder(lot.code, rep);
    c.querySelectorAll(`.rf-oui-non[data-q="${b.dataset.q}"]`).forEach(x => x.setAttribute('aria-pressed', x === b));
    majQuestions(c, s);
  }));
  /* v0.5.3 : heures de ration → kg brut à confirmer */
  const choisirMin = m => { const r = etat.rep; r.resteMin = Math.max(0, m); r.kg = null; r.kgConfirme = false; r.modifier = false; garder(lot.code, r); majQuestions(c, s); };
  c.querySelectorAll('.rf-h').forEach(b => b.addEventListener('click', () => choisirMin(Number(b.dataset.min))));
  c.querySelectorAll('[data-pasm]').forEach(b => b.addEventListener('click', () => choisirMin((etat.rep.resteMin === null ? 0 : etat.rep.resteMin) + Number(b.dataset.pasm))));
  c.querySelector('#rf-conf').addEventListener('click', e => {
    const b = e.target.closest('[data-conf]'); if (!b) return;
    const r = etat.rep, kg = Math.round(r.resteMin / 60 * consoDe(lotDe(etat.lot).code, s));
    if (b.dataset.conf === 'oui') { r.kg = r.kg === null ? kg : r.kg; r.kgConfirme = true; r.modifier = false; }
    else if (b.dataset.conf === 'modifier') { r.modifier = true; r.kgConfirme = false; if (r.kg === null) r.kg = kg; }
    else if (b.dataset.conf === 'pas') { r.kg = Math.max(0, (r.kg || 0) + Number(b.dataset.v)); recalcHeures(r, s); }
    else if (b.dataset.conf === 'bon') { r.kgConfirme = r.kg !== null; r.modifier = false; }
    garder(lot.code, r);
    majQuestions(c, s);
  });
  c.querySelector('#rf-conf').addEventListener('input', e => { if (e.target.id === 'rf-kg') { etat.rep.kg = nombre(e.target.value); recalcHeures(etat.rep, s); garder(lot.code, etat.rep); majQuestions(c, s, true); } });
  const obligatoire = s.photos === 'non' ? 'non' : s.photos === 'oui' ? 'oui' : 'presque';
  [['entree', "Côté entrée de l'auge"], ['fond', "Côté fond de l'auge"]].forEach(([cle, titre]) => {
    const zone = c.querySelector(`[data-photo="${cle}"]`);
    /* v0.6.3 : la photo va dans le brouillon de SON lot, même si l'écran a changé entre-temps */
    const poser = snap => { rep.photos[cle] = snap; garder(lot.code, rep, cle); if (etat.rep === rep && zone.isConnected) majQuestions(c, s); };
    const demander = () => photoEtape(CTX, zone, {cle: `refus_${lot.code}_${cle}`, titre, aide: "Toute la longueur de l'auge, refus bien visibles.", exemples: 'refus_auge', obligatoire, lireChiffre: false,
      /* v0.5.6b : la photo compte dès qu'elle est prise (plus rapide : pas besoin de toucher « Continuer ») */
      surChange: snap => { if (snap && (snap.photo || snap.raison)) poser(snap); }})
      .then(r => {
        poser(r || {photo: null, raison: 'Autre'});
        /* l'image de comparaison choisie peut remplir « ça chauffe » */
        const ex = r && r.choixExemple && r.choixExemple.reponse;
        if (etat.rep === rep && ex && /^(oui|non)$/.test(ex.chauffe || '') && !rep.chauffe) c.querySelector(`.rf-oui-non[data-q="chauffe"][data-v="${ex.chauffe}"]`)?.click();
      }).catch(() => {});
    const g0 = rep.photos[cle];
    if (!g0) { demander(); return; }
    /* photo (ou raison) déjà donnée : on la montre au lieu de la redemander */
    zone.innerHTML = `<div class="rf-garde">${g0.photo ? `<img alt="Photo déjà prise" src="${esc0(g0.photo.dataUrl || (g0.photo.base64 ? 'data:' + (g0.photo.type || 'image/jpeg') + ';base64,' + g0.photo.base64 : ''))}"><b>Photo prise ✓</b>` : `<b>Sans photo : ${esc0(g0.raison || 'Autre')}</b>`}
      <button class="rf-lien" type="button">${g0.photo ? 'Reprendre la photo' : 'Changer'}</button></div>`;
    zone.querySelector('button').addEventListener('click', () => { zone.innerHTML = ''; demander(); });
  });
  c.querySelector('#rf-voir').addEventListener('click', () => voirConsigne(s));
  c.querySelector('#rf-passer').addEventListener('click', () => { const L2 = lotsActifs(s), j = L2.findIndex(l => l.code === etat.lot); etat.lot = L2[(j + 1) % L2.length].code; dessiner(); });
  majQuestions(c, s);
}

/* les kg corrigés à la main redonnent les heures (consommation du lot) */
function recalcHeures(r, s) { const consoH = consoDe(lotDe(etat.lot).code, s); if (r.kg !== null && consoH) r.resteMin = Math.round(r.kg / consoH * 60); }
function majQuestions(c, s, saisieKg) {
  const r = etat.rep, lot = lotDe(etat.lot), consoH = consoDe(lot.code, s);
  c.querySelectorAll('.rf-h').forEach(b => b.setAttribute('aria-pressed', String(r.resteMin !== null && Number(b.dataset.min) === r.resteMin)));
  const hv = c.querySelector('#rf-hchoisi'); if (hv) hv.textContent = r.resteMin === null ? '—' : heuresTxt(r.resteMin);
  const z = c.querySelector('#rf-conf');
  if (z && !saisieKg) {
    if (r.resteMin === null) z.innerHTML = '';
    else if (!consoH) z.innerHTML = `<div class="rf-reste">Il reste ${heuresTxt(r.resteMin)} de ration.</div><label class="rf-aide" for="rf-kg">Combien de kg brut, à peu près ?</label>
      <div class="rf-kgl"><button class="rf-pm" data-conf="pas" data-v="-100">−100</button><input id="rf-kg" class="rf-heure" inputmode="numeric" autocomplete="off" placeholder="kg" value="${r.kg === null ? '' : r.kg}"><button class="rf-pm" data-conf="pas" data-v="100">+100</button></div>`;
    else {
      const kg = r.kg === null ? Math.round(r.resteMin / 60 * consoH) : r.kg, d = decider({resteMin: r.resteMin, kg, consoH, maintenant: new Date()}, s);
      z.innerHTML = `<div class="rf-reste ${d ? d.couleur : ''}">OK, il reste ${heuresTxt(r.resteMin)} de ration : ça fait ≈ ${kgFr(kg)} kg brut.</div>`
        + (r.modifier ? `<label class="rf-aide" for="rf-kg">Corrige les kg brut (les heures suivent) :</label>
          <div class="rf-kgl"><button class="rf-pm" data-conf="pas" data-v="-100">−100</button><input id="rf-kg" class="rf-heure" inputmode="numeric" autocomplete="off" value="${kg}"><button class="rf-pm" data-conf="pas" data-v="100">+100</button></div>
          <div class="rf-2"><button class="rf-oui-non" data-conf="bon" aria-pressed="false">C'est bon</button></div>`
        : r.kgConfirme ? `<div class="rf-note ok">Confirmé : ${kgFr(kg)} kg brut.</div><button class="rf-lien" data-conf="modifier">À modifier</button>`
        : `<div class="rf-aide">C'est bien ça ?</div><div class="rf-2"><button class="rf-oui-non" data-conf="oui" aria-pressed="false">Oui</button><button class="rf-oui-non" data-conf="modifier" aria-pressed="false">À modifier</button></div>`);
    }
  } else if (z && saisieKg && consoH && r.kg !== null) {
    const t = z.querySelector('.rf-reste'); if (t) t.textContent = `OK, il reste ${heuresTxt(r.resteMin)} de ration : ça fait ≈ ${kgFr(r.kg)} kg brut.`;
    if (hv) hv.textContent = heuresTxt(r.resteMin);
    c.querySelectorAll('.rf-h').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.min) === r.resteMin)));
  }
  const photosOk = s.photos === 'non' || (r.photos.entree && r.photos.fond);
  const qteOk = r.resteMin !== null && (consoH ? r.kgConfirme : (r.kg !== null && r.kg >= 0));
  const ok = qteOk && r.mangeable && r.chauffe && r.paille && photosOk;
  const b = c.querySelector('#rf-voir'); b.disabled = !ok;
  b.title = ok ? '' : (r.resteMin !== null && consoH && !r.kgConfirme ? 'Confirme les kg brut (Oui ou À modifier). ' : '') + 'Réponds aux questions' + (photosOk ? '' : ' et fais les 2 photos (ou choisis pourquoi pas)');
}

/* ---------- écran 2 : la consigne ---------- */
async function voirConsigne(s) {
  const lot = lotDe(etat.lot), r = etat.rep, now = new Date();
  /* déjà validé, rien changé, pas encore parti : on remontre la consigne, sans l'enregistrer une 2e fois */
  if (r.valide) { etat.dec = r.valide; etat.vue = 'consigne'; dessiner(); return; }
  const d = deciderLot({resteMin: r.resteMin, kg: r.kg, consoH: consoDe(lot.code, s), chauffe: r.chauffe, paille: r.paille, mangeable: r.mangeable, lotCode: lot.code, maintenant: now, nomLot: lot.nom, temps: tempsDe(lot)}, s, {lots: lotsVus()});
  if (!d) return;
  etat.dec = d; d.id = 'R' + now.getTime().toString(36) + '-' + lot.code; d.heure = hm(now); d.fait = false;
  const ph = r.photos;
  const donnees = {_ecriture: true, _id: d.id, id: d.id, lot: lot.code, nomLot: lot.nom, heure: hm(now),
    kgRestant: Math.round(d.kg || 0), consoKgH: Math.round(d.consoH * 10) / 10, resteMin: d.reste, fin: d.fin, chauffe: r.chauffe, paille: r.paille, gratte: '',
    cas: d.cas, consigne: d.consigneNotee, impose: d.impose || !!d.jete,
    mangeable: r.mangeable, message: d.chauffeur.texte, pasAvant: d.chauffeur.heure || '', typeChauffeur: d.chauffeur.type,
    photos: {entree: ph.entree && ph.entree.photo || null, fond: ph.fond && ph.fond.photo || null},
    raisons: {entree: ph.entree && ph.entree.raison || '', fond: ph.fond && ph.fond.raison || ''},
    exemples: {entree: ph.entree && ph.entree.choixExemple ? ph.entree.choixExemple.id : '', fond: ph.fond && ph.fond.choixExemple ? ph.fond.choixExemple.id : ''}};
  etat.vue = 'consigne'; d.envoi = 'en cours'; r.refuse = ''; dessiner();
  const n = r.n;       // si une réponse change pendant l'envoi, le brouillon reste
  /* le brouillon reste jusqu'à la réponse de la base : si elle refuse la saisie, rien n'est perdu */
  try {
    if (noterReponse('enregistrer', donnees, await api('enregistrer', donnees))) { d.envoi = 'attente'; if (r.n === n) r.valide = d; garderBrouillons(); }
    else { d.envoi = 'ok'; if (r.n === n && brouillons().lots[lot.code] === r) oublierBrouillon(lot.code); }
  } catch (e) { d.envoi = 'Pas envoyé : ' + e.message; r.refuse = e.message; garderBrouillons(); }
  d.messageEnvoye = false;
  /* v0.5 : la même personne fait les refus et la mélangeuse (ex. Kevin le mardi 08/12) : pas de message à soi-même,
     la consigne pour la mélangeuse s'affiche ici et dans le bandeau de la mélangeuse (lu dans la base). */
  d.chauffeurSoi = estMoi(etat.jour && etat.jour.chauffeur);
  if (s.lotsMessage.includes(lot.code) && !d.chauffeurSoi && CTX.messages && CTX.messages.envoyer) {
    /* chauffeur du jour : celui du planning (ou choisi dans l'appli) ; sinon le socle prévient « le chauffeur » */
    const ch = etat.jour && etat.jour.chauffeur, a = ch && !CTX.demo ? ch : 'chauffeur';
    try { const m = await CTX.messages.envoyer({a, texte: d.chauffeur.texte, lien: 'melangeuse'}); if (m && m.enAttente) d.messageId = m._id; else d.messageEnvoye = true; } catch (e) { d.messageErreur = e.message; }
  }
  if (r.valide === d) garderBrouillons();
  if (etat.vue === 'consigne' && etat.dec === d) dessiner(); else if (etat.vue === 'questions') majEtatLot();
}

function dessinerConsigne(c, s) {
  const lot = lotDe(etat.lot), d = etat.dec, r = etat.rep, L = lotsActifs(s);
  const j = L.findIndex(l => l.code === lot.code), suivant = L[j + 1];
  const nbPhotos = ['entree', 'fond'].filter(k => r.photos[k] && r.photos[k].photo).length;
  const raisons = ['entree', 'fond'].map(k => r.photos[k] && r.photos[k].raison).filter(Boolean);
  const qui = ((CTX.utilisateur || {}).prenom) || '';
  const chauffeur = (etat.jour && etat.jour.chauffeur) || 'le chauffeur';
  const nomAuge = lot.code === 'VL_BREHAND' ? 'des VL' : 'de la prépa';
  c.innerHTML = `<div class="rf-tete"><div class="rf-mut">Refus · ${esc0(lot.nom)}</div><h2>${esc0(d.phrase.charAt(0).toUpperCase() + d.phrase.slice(1))}</h2></div>
    <div class="rf-consigne ${d.couleur}">
      <div class="rf-cl">${d.impose || d.jete ? 'Consigne pour toi' : 'Conseil (rien d\'imposé pour ce lot : on note seulement)'}</div>
      <div class="rf-ct">${esc0(d.consigne)}</div>
      <div class="rf-cd">${esc0(d.detail)}</div>
      <button class="rf-fait" id="rf-fait" ${d.fait ? 'disabled' : ''}>${d.fait ? "C'est noté ✓" : "C'est fait"}</button>
    </div>
    ${lot.code === 'VL_BREHAND' ? `<div class="rf-note ok">${d.jete ? `Refus jetés. Ils représentaient ${heuresTxt(d.reste)} de ration. ` : `<b>Il reste de la ration jusqu'à ${hFr(d.fin)}.</b> `}${d.envoi === 'attente' ? 'Le planning des mélangeuses se recalculera quand ta saisie sera partie.' : 'Le planning des mélangeuses de la semaine se recalcule tout seul.'}</div>` + blocVL() : ''}
    ${s.lotsMessage.includes(lot.code) ? `<div class="rf-msg"><div class="rf-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1D4E89" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H8l-4 4z"/></svg></div>
      <div><div class="rf-mut">${d.chauffeurSoi ? 'Pour toi : c\'est toi qui charges la mélangeuse aujourd\'hui' : d.messageEnvoye ? 'Envoyé tout seul à ' + esc0(chauffeur) + ' (mélangeuse)' : d.messageId ? 'Message pour ' + esc0(chauffeur) + ' (mélangeuse) : gardé sur le téléphone, pas encore parti' : d.messageErreur ? 'Message pas parti : ' + esc0(d.messageErreur) : 'Message pour ' + esc0(chauffeur) + ' (mélangeuse)'}</div>
      <div class="rf-mt">${esc0(d.chauffeur.texte)}</div></div></div>` : ''}
    ${d.gratt && d.gratt.niveau !== 'ok' && d.gratt.niveau !== 'inconnu' ? `<div class="rf-alerte"><div class="rf-ic w"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l9 16H3z"/><path d="M12 10v4"/><path d="M12 17h.01"/></svg></div>
      <div><div class="rf-at">${d.gratt.niveau === 'consigne' ? `Auge ${nomAuge} à gratter aujourd'hui` : `Auge ${nomAuge} à gratter demain au plus tard`}</div>
      <div class="rf-ad">${esc0(d.gratt.texte)} Règle : ${s.parSemaine} fois par semaine pour les VL et la prépa vêlage.</div></div></div>` : ''}
    <div class="rf-carte"><div class="rf-q" style="font-size:15px">${d.envoi === 'ok' ? 'Ce qui est enregistré' : 'Ta saisie'}</div>
      <div class="rf-kv"><span>Reste</span><b>${heuresTxt(d.reste)} de ration</b><span>Soit</span><b>${d.kg === null || d.kg === undefined ? '—' : '≈ ' + kgFr(d.kg) + ' kg brut'}</b>
      <span>Encore mangeables</span><b>${r.mangeable === 'oui' ? 'Oui' : 'Non'}</b>
      <span>Ça chauffe</span><b>${r.chauffe === 'oui' ? 'Oui' : 'Non'}</b>
      <span>Surtout de la paille</span><b>${r.paille === 'oui' ? 'Oui' : 'Non'}</b>
      <span>Grattage</span><b>${d.grattage ? (d.lameOrange ? 'Lame orange, après avoir retiré les refus' : "Aujourd'hui, à la lame orange") : "Pas aujourd'hui"}</b>
      <span>Photos</span><b>${nbPhotos === 2 ? '2 (entrée, fond)' : nbPhotos + (raisons.length ? ' · sans photo : ' + esc0(raisons.join(', ')) : '')}</b>
      <span>Saisi par</span><b>${esc0(qui)}, ${hFr(d.heure)}</b>
      <span>Envoi</span><b class="${d.envoi === 'ok' ? 'ok' : d.envoi === 'en cours' ? '' : d.envoi === 'attente' ? 'att' : 'ko'}">${d.envoi === 'ok' ? 'enregistré' : d.envoi === 'en cours' ? 'en cours…' : d.envoi === 'attente' ? 'Gardé sur le téléphone, pas encore parti' : esc0(d.envoi)}</b></div></div>
    ${suivant ? `<button class="rf-grand noir" id="rf-suivant">Lot suivant : ${esc0(suivant.court.toLowerCase())} <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`
      : `<button class="rf-grand noir" id="rf-suivant">Tous les lots sont passés</button>`}
    <button class="rf-lien" id="rf-retour">Revenir aux questions</button>`;
  c.querySelector('#rf-fait').addEventListener('click', async () => {
    d.fait = true; if (r.valide === d) garderBrouillons(); dessiner();
    const x = {_ecriture: true, id: d.id, lot: lot.code, grattage: !!d.grattage, heure: hm(new Date())};
    try { noterReponse('fait', x, await api('fait', x)); } catch (e) { if (CTX.bandeau) CTX.bandeau(e.message); }
  });
  brancherVL(c);
  c.querySelector('#rf-suivant').addEventListener('click', () => { etat.vue = 'questions'; etat.lot = suivant ? suivant.code : prochainLot(s); if (!suivant && CTX.aller) { CTX.aller('accueil'); return; } dessiner(); });
  c.querySelector('#rf-retour').addEventListener('click', () => { etat.vue = 'questions'; dessiner(); });
}

/* ---------- v0.5.9 : après les refus VL, le tableau de décision et le planning des mélangeuses (Kevin, 10/12) ---------- */
function blocVL() {
  const V = etat.jour && etat.jour.vl;
  const envoi = etat.dec && etat.dec.envoi;
  if (envoi === 'attente') return '';      // le planning gardé date d'avant cette saisie
  if (envoi === 'en cours') return '<div class="rf-note">Calcul du planning des mélangeuses…</div>';
  if (!V) return '';
  if (V.erreur) return `<div class="rf-note w">Planning des mélangeuses pas calculé : ${esc0(V.erreur)}</div>`;
  const U = A.vlUI;
  if (!U) return `<div class="rf-note">Mélangeuses du jour : ${(V.melangeuses || []).map(m => (m.heure ? m.heure + ' : ' : '') + Math.round(m.total) + ' kg').join(' · ')}.</div>`;
  if (etat.ajustDate !== V.date || etat.ajust === undefined) { etat.ajust = Number(V.ajustH) || 0; etat.ajustDate = V.date; }
  const d = (Number(etat.ajust) || 0) - (Number(V.ajustH) || 0);
  return `<div class="rf-carte mg-vl rf-vl">${U.tableau(V, etat.ajust, {aide: 'Touche « Garder ce réglage » : la mélangeuse et le reste de la semaine se recalculent.'})}
    ${d ? `<button class="rf-grand" id="rf-ajok" type="button">Garder ce réglage (${(etat.ajust > 0 ? '+' : '') + etat.ajust} h)</button>` : ''}
    ${U.semaine(V)}
    ${V.mode === 'semaine' && CTX.aller ? '<button class="rf-grand" id="rf-avant" type="button">Avant la mélangeuse ›</button>' : ''}</div>`;
}
function brancherVL(c) {
  /* v0.6.1 (Kevin, 20/12) : après les refus, la page « Avant la mélangeuse » (vaches, heures, refus visés, prépa), avant le chargement */
  c.querySelector('#rf-avant')?.addEventListener('click', () => CTX.aller('melangeuse', {page: 'avant', t: Date.now()}));
  c.querySelectorAll('[data-ajh]').forEach(b => b.addEventListener('click', () => { const x = Number(b.dataset.ajh); etat.ajust = x === 0 ? 0 : Math.max(-6, Math.min(12, (Number(etat.ajust) || 0) + x)); dessiner(); }));
  c.querySelector('#rf-ajok')?.addEventListener('click', async ev => {
    ev.target.disabled = true; ev.target.textContent = 'Recalcul…';
    try { const j = await api('ajuster', {_ecriture: true, ajustH: etat.ajust === 0 ? 'auto' : etat.ajust}); if (j && j.enAttente && CTX.bandeau) CTX.bandeau('Réglage gardé sur le téléphone, pas encore parti.'); if (j && j.lots) etat.jour = j; etat.ajustDate = null; }
    catch (e) { if (CTX.bandeau) CTX.bandeau('Réglage pas enregistré : ' + e.message); }
    dessiner();
  });
}

/* ---------- onglet Grattage ---------- */
function dessinerGrattage(c, s) {
  const J = lotsVus();
  c.innerHTML = `<div class="rf-tete"><div class="rf-mut">Grattage des auges</div><h2>Auges grattées</h2></div>
    <p class="rf-aide">VL et prépa vêlage : ${s.parSemaine} fois par semaine. Rappel au ${s.rappel}e jour, consigne au ${s.maxJours}e. Les autres lots : on note seulement.</p>
    ${lotsActifs(s).map(l => {
      const g = J[l.code] && J[l.code].grattage, jours = g ? g.jours : null, suivi = s.lotsGrattage.includes(l.code);
      const e = etatGrattage(jours, g ? g.sur7 : 0, s), cl = !suivi ? '' : e.niveau === 'consigne' ? 'b' : e.niveau === 'rappel' ? 'w' : e.niveau === 'ok' ? 'ok' : '';
      return `<div class="rf-ligne ${cl}"><div><b>${esc0(l.nom)}</b><small>${g ? 'le ' + esc0(g.date) + (g.prenom ? ' par ' + esc0(g.prenom) : '') + ' · ' : ''}${esc0(e.texte)}${suivi ? '' : ' (pas de règle)'}${g && g.attente ? ' <b>Gardé sur le téléphone, pas encore parti.</b>' : ''}</small></div>
        <button class="rf-btn" data-gratte="${l.code}">Grattée</button></div>`;
    }).join('')}
    <div id="rf-gmsg"></div>`;
  c.querySelectorAll('[data-gratte]').forEach(b => b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = '…';
    const x = {_ecriture: true, lot: b.dataset.gratte, heure: hm(new Date())};
    try { noterReponse('grattage', x, await api('grattage', x)); dessiner(); }
    catch (e) { c.querySelector('#rf-gmsg').innerHTML = `<div class="rf-note b">${esc0(e.message)}</div>`; b.disabled = false; b.textContent = 'Grattée'; }
  }));
}

/* ---------- onglet Règles (Kevin) : le tableau de décision et le matin en cours ---------- */
function dessinerRegles(c, s) {
  const J = lotsVus();
  c.innerHTML = `<div class="rf-tete"><div class="rf-mut">Réservé à Kevin</div><h2>Comment l'appli décide</h2></div>
    <div class="rf-carte"><div class="rf-q" style="font-size:15px">Ce matin</div>
    ${lotsActifs(s).map(l => { const x = J[l.code] && J[l.code].dernier; return `<div class="rf-ligne"><div><b>${esc0(l.nom)}</b><small>${x ? `${esc0(x.prenom)} à ${hFr(x.heure)} · ${x.resteMin !== undefined && x.resteMin !== '' ? esc0(phraseReste(x.resteMin, x.kgRestant || 0)) + ' · ' : ''}« ${esc0(x.consigne)} »${x.fait ? ' · fait à ' + hFr(x.fait) : ''}${x.attente ? ' · <b>gardé sur le téléphone, pas encore parti</b>' : ''}<br>Photos : ${x.photos || 0}${x.raisons ? ' · sans photo : ' + esc0(x.raisons) : ''}` : 'pas encore fait'}</small></div>
      ${x && x.photoIds && x.photoIds.length ? `<button class="rf-btn" data-voir="${esc0(x.photoIds.join(','))}">Voir</button>` : ''}</div>`; }).join('')}
    <div id="rf-vue"></div></div>
    ${reglesHtml(CTX, etat.jour)}`;
  c.querySelectorAll('[data-voir]').forEach(b => b.addEventListener('click', async () => {
    const z = c.querySelector('#rf-vue'); z.innerHTML = '<p class="rf-mut">Chargement des photos…</p>';
    try {
      const ids = b.dataset.voir.split(','), imgs = [];
      for (const id of ids) { const r = await api('photo', {id}); if (r && r.base64) imgs.push(`<img alt="Photo des refus" src="data:${esc0(r.type || 'image/jpeg')};base64,${r.base64}">`); }
      z.innerHTML = imgs.length ? `<div class="rf-2 rf-imgs">${imgs.join('')}</div>` : '<p class="rf-mut">Pas de photo disponible (mode démo).</p>';
    } catch (e) { z.innerHTML = `<div class="rf-note b">${esc0(e.message)}</div>`; }
  }));
}

/* le tableau de décision et comment il se calcule (aussi montré à Kevin par la page Refus) */
function reglesHtml(ctx, jour) {
  const s = reglages(ctx), T = (jour && jour.tempsRef) || {}, roles = (jour && jour.roles) || {};
  const ligne = (reste, k, ch) => `<tr><td>${reste}</td><td class="${CONSIGNES[k].couleur === 'rouge' ? 'r' : CONSIGNES[k].couleur === 'orange' ? 'o' : 'v'}">${esc0(CONSIGNES[k].texte)}</td><td>${ch}</td></tr>`;
  const h1 = heuresTxt(s.vide), h2 = heuresTxt(s.seuil2);
  return `<div class="rf-tab"><table><thead><tr><th>Ration qui reste</th><th>Consigne au salarié</th><th>Message au chauffeur</th></tr></thead><tbody>
      ${ligne('moins de ' + h1, 1, 'Il reste de la ration jusqu\'à … (ou « prépare maintenant » si l\'auge est vide)')}
      ${ligne(`de ${h1} à ${h2}`, 2, 'Il reste de la ration jusqu\'à … (heure de la mélangeuse : planning)')}
      ${ligne(h2 + ' ou plus', 3, 'Il reste de la ration jusqu\'à … (heure de la mélangeuse : planning)')}
    </tbody></table></div>
    <div class="rf-carte rf-aide">Heures de ration = kg brut restants ÷ consommation horaire du lot (ration du jour ÷ 24, ou réglage « refus.conso_kg_h_&lt;lot&gt; »).
      Consommation retenue : ${lotsActifs(s).map(l => `${esc0(l.court)} ${consoDe(l.code, s, jour) ? kgFr(consoDe(l.code, s, jour)) + ' kg/h' : 'inconnue'}`).join(' · ')}.
      Chargement + mélange (médiane des temps réels, 10 % haut et bas retirés) : ${Object.keys(T).map(k => `${esc0(k)} ${T[k].chargement} + ${T[k].melange} min${T[k].source ? ' (' + esc0(T[k].source) + ')' : ''}`).join(' · ') || s.tempsDefaut + ' min (défaut)'}.
      Grattage : ${s.parSemaine} fois par semaine (${s.lotsGrattage.map(x => lotDe(x).court).join(', ')}). Consigne imposée pour : ${s.lotsRegles.map(x => lotDe(x).court).join(', ')} ; les autres lots : on note seulement.
      ${Object.keys(roles).length ? `<br>Rôles du jour (${esc0((jour && jour.rolesSource) || 'planning')}) : ${Object.keys(roles).map(k => esc0(k) + ' = ' + esc0(roleTxt(roles[k]))).join(' · ')}.` : ''}</div>`;
}

/* ---------- tuile d'accueil ---------- */
function tuile(ctx) {
  const s = reglages(ctx), lu = !!(etat.jour && etat.jour.lots);
  /* page unique : les vaches notées sur ce téléphone comptent, même avant d'avoir relu la base */
  const notees = A.refusPage && A.refusPage.vachesNotees ? A.refusPage.vachesNotees(ctx) : null;
  const J = lu || notees || (A.refusPage && attente().refus.VL_BREHAND) ? lotsVus() : null;
  if (!lu && ctx && !etat.chargementTuile) { CTX = CTX || ctx; etat.chargementTuile = true; charger().catch(() => {}); }
  if (!J) return {titre: 'Refus des lots', sous: 'avant de charger la mélangeuse', etat: 'a_faire'};
  /* lot 2 (page unique) : la tâche est faite dès que les vaches sont notées aujourd'hui, même si ce n'est pas encore parti */
  /* auge par auge : nord et sud notés sur ce téléphone comptent, même avant que la base ait écrit la ligne des vaches */
  const vl = (J.VL_BREHAND || {}).dernier || (notees ? {attente: notees.attente} : null);
  if (A.refusPage && vl) {
    const du = s.lotsGrattage.filter(c => { const g = J[c] && J[c].grattage; return g && g.jours >= s.maxJours; });
    return {titre: 'Refus', sous: 'vaches notées' + (vl.attente ? ', pas encore parti' : '') + (du.length ? ' · gratter : ' + du.map(c => lotDe(c).court).join(', ') : ''), etat: 'ok'};
  }
  const L = lotsActifs(s), faits = L.filter(l => J[l.code] && J[l.code].dernier).length;
  const nAtt = L.filter(l => J[l.code] && J[l.code].dernier && J[l.code].dernier.attente).length, pasPartis = nAtt ? `, ${nAtt} pas encore parti${nAtt > 1 ? 's' : ''}` : '';
  const aGratter = s.lotsGrattage.filter(c => { const g = J[c] && J[c].grattage; return g && g.jours >= s.maxJours; });
  if (aGratter.length) return {titre: 'Refus des lots', sous: 'Gratter : ' + aGratter.map(c => lotDe(c).court).join(', '), etat: 'alerte', badge: L.length - faits || '!'};
  if (faits >= L.length) return {titre: 'Refus des lots', sous: 'faits pour les ' + L.length + ' lots' + pasPartis, etat: nAtt ? 'a_faire' : 'ok'};
  return {titre: 'Refus des lots', sous: faits ? `${faits} lot${faits > 1 ? 's' : ''} sur ${L.length} faits${pasPartis}` : 'avant de charger la mélangeuse', etat: 'a_faire', badge: L.length - faits};
}

/* ---------- mode démo (rien n'est enregistré ; état partagé avec la mélangeuse ; valeurs FICTIVES) ---------- */
const D = A.demoAlim = A.demoAlim || {};
function demoJour() {
  if (!D.refus) {
    const ilYa = j => { const d = new Date(); d.setDate(d.getDate() - j); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1); };
    /* D.planning (facultatif, posé par une page de test) : rôles du jour de la démo, ex. {melangeuse: ['Kevin'], refus: ['Kevin']} */
    const roles = D.planning || {melangeuse: ['Léa'], refus: ['Paul'], vaches: ['Paul']};
    D.refus = {chauffeur: (roles.melangeuse || [''])[0], chauffeurSource: 'planning', rolesSource: 'planning (démo)', roles,
      consoH: {VL_BREHAND: 250, PREPA: 30, TAR_MAGUELO: 40, GEN_HANGAR: 90, GEN_PLEMY: 60},
      tempsRef: {VL: {chargement: 20, melange: 6, source: 'démo'}, PREMIX: {chargement: 15, melange: 6, source: 'démo'}, PLEMY: {chargement: 10, melange: 5, source: 'démo'}},
      lots: {
        VL_BREHAND: {dernier: null, grattage: {date: ilYa(3), jours: 3, sur7: 1, prenom: 'Paul'}},
        PREPA: {dernier: null, grattage: {date: ilYa(1), jours: 1, sur7: 2, prenom: 'Paul'}},
        TAR_MAGUELO: {dernier: null, grattage: {date: ilYa(9), jours: 9, sur7: 0, prenom: 'Paul'}},
        GEN_HANGAR: {dernier: null, grattage: null},
        GEN_PLEMY: {dernier: null, grattage: {date: ilYa(12), jours: 12, sur7: 0, prenom: 'Léa'}}}};
  }
  return D.refus;
}
const copie = o => JSON.parse(JSON.stringify(o));
/* auge par auge : valeurs FICTIVES, rien n'est enregistré */
const demoAuges = J => Object.assign(J, {date: J.date || isoJour(), passages: J.passages || [], jetes: [], conso: null,
  consoAuge: {vaches_nord: 110, vaches_sud: 110, box2: 12, box3: 18, hangar: 90, maguelo: 40, plemy: 60}});
const demo = {
  jour: () => copie(demoAuges(demoJour())),
  passage: d => {
    const J = demoAuges(demoJour());
    J.passages = J.passages.filter(x => x.id !== d.id && x.id !== d.corrige).concat({id: d.id, auge: d.auge, heure: d.heure, prenom: monPrenom(), heures: d.heures, kgEstime: d.kgEstime, kgConfirme: d.kgConfirme,
      chauffe: d.chauffe, jeteKg: d.auge === 'godet' ? d.kgConfirme : d.jeteKg, nbGodets: d.nbGodets, provenance: d.provenance, lie_a: d.lie_a, raisons: d.raisons, photos: [], vu_a: '', corrige: d.corrige});
    return copie(J);
  },
  passage_photo: () => ({recu: true}),
  enregistrer: d => {
    const J = demoJour(), np = ['entree', 'fond'].filter(k => d.photos && d.photos[k]).length;
    J.lots[d.lot].dernier = {id: d.id, prenom: (CTX && CTX.utilisateur && CTX.utilisateur.prenom) || 'démo', heure: d.heure, kgRestant: d.kgRestant, resteMin: d.resteMin, chauffe: d.chauffe,
      fin: d.fin, cas: d.cas, consigne: d.consigne, message: d.message, pasAvant: d.pasAvant, typeChauffeur: d.typeChauffeur, impose: d.impose,
      photos: np, raisons: Object.values(d.raisons || {}).filter(Boolean).join(', '), photoIds: [], fait: ''};
    if (d.gratte === 'oui') J.lots[d.lot].grattage = {date: 'auj.', jours: 0, sur7: ((J.lots[d.lot].grattage || {}).sur7 || 0) + 1, prenom: J.lots[d.lot].dernier.prenom};
    J.lots[d.lot].dernier.paille = d.paille; J.lots[d.lot].dernier.mangeable = d.mangeable;
    const r = copie(J); if (d.lot === 'VL_BREHAND' && D.vlSemaine) r.vl = D.vlSemaine();   // v0.5.9 : planning de démo (fictif)
    return r;
  },
  ajuster: d => { const r = copie(demoJour()); if (D.mel) { D.mel.vlParams = D.mel.vlParams || {}; if (d.ajustH === 'auto') delete D.mel.vlParams.ajustH; else D.mel.vlParams.ajustH = Number(d.ajustH); } if (D.vlSemaine) r.vl = D.vlSemaine(); return r; },
  fait: d => { const J = demoJour(), x = J.lots[d.lot] && J.lots[d.lot].dernier; if (x) x.fait = d.heure; if (d.grattage) J.lots[d.lot].grattage = {date: 'auj.', jours: 0, sur7: ((J.lots[d.lot].grattage || {}).sur7 || 0) + 1, prenom: x ? x.prenom : ''}; return copie(J); },
  grattage: d => { const J = demoJour(); J.lots[d.lot].grattage = {date: 'auj.', jours: 0, sur7: ((J.lots[d.lot].grattage || {}).sur7 || 0) + 1, prenom: (CTX && CTX.utilisateur && CTX.utilisateur.prenom) || 'démo'}; return copie(J); },
  photo: () => ({base64: '', type: ''})
};

A.modules.refus = {
  titre: 'Refus',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17h18"/><path d="M5 17l2-6h10l2 6"/><path d="M9 11V8M15 11V8M12 11V6"/></svg>',
  groupe: 'alim',
  roles: ['salarie', 'chauffeur', 'kevin'],
  saisies: [{titre: 'Refus', sous: 'ce qui reste et ce qu\'on a jeté'}],
  reglages: {
    'refus.vide_h': {defaut: 1, titre: 'Refus : « vide » = moins de X h de ration (R1)'},
    'refus.seuil2_h': {defaut: 2, titre: 'Refus : seuil des 2 derniers cornadis, en heures (R5)'},
    'refus.grattage_par_semaine': {defaut: 2, titre: 'Refus : grattages par semaine (R4)'},
    'refus.temps_avant_distribution_min': {defaut: 30, titre: 'Refus : chargement + mélange si la base n\'a pas de médiane (min)'}
  },
  tuile, rendre, demo,
  /* pour les tests et pour la mélangeuse */
  decider, deciderLot, noterReponse, reglesHtml, photosGardees: () => PHOTOS.tout(), etatGrattage, reglagesDe: reglages, heuresTxt, phraseReste, CONSIGNES, LOTS, normPrenom
};
})();
