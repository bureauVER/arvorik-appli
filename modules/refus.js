/* Module « Refus » (v0.4) – Ferme d'Arvorik.
   Le matin, avant la mélangeuse : pour chaque lot, 2 photos de l'auge, les kg brut qui restent,
   « ça chauffe ou c'est très pailleux ? », auge grattée ?. L'appli affiche SEULEMENT des heures de ration :
   « il reste X h de ration (≈ Y kg brut) » (R2), puis la consigne exacte de Kevin (R5) et un message
   automatique au chauffeur du jour (qui vient du planning, R7). Grattage : 2 fois par semaine (R4).
   Les refus VL donnent l'heure de fin : la mélangeuse ajuste la ration toute seule (R13).
   Aucun prix ici. Aucune donnée de la ferme dans ce fichier : les vraies valeurs sont dans les réglages
   de la base. Les photos partent dans le Drive de la ferme (jamais sur GitHub).
   Maquettes : Refus_questions, Refus_consigne, Refus_regles. */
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
function phraseReste(min, kg) { return `il reste ${heuresTxt(min)} de ration (≈ ${kgFr(kg)} kg brut)`; }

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
    lots: listeReglage(r('refus.lots', LOTS.map(l => l.code).join(',')))
  };
}

/* Consigne exacte de Kevin (R5), selon les heures de ration qui restent. */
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
  const kg = Math.max(0, Number(e.kg) || 0), consoH = Number(e.consoH) || 0;
  if (!(consoH > 0)) return null;                       // consommation du lot inconnue : pas de décision
  const reste = Math.round(kg / consoH * 60);           // minutes de ration
  const cas = reste < s.vide ? 1 : reste < s.seuil2 ? 2 : 3;
  const c = CONSIGNES[cas], lot = e.nomLot || 'le lot';
  const t = e.temps || {}, avant = (Number(t.chargement) || 0) + (Number(t.melange) || 0) || s.tempsDefaut;
  const finMin = nowMin + reste, fin = versHHMM(finMin), pasAvantMin = finMin - avant;
  const d = {cas, reste, kg, consoH, fin, couleur: c.couleur, consigne: c.titre, detail: c.texte, phrase: phraseReste(reste, kg),
    tempsAvant: avant, grattage: false, chauffeur: {type: 'maintenant', heure: null}};
  if (pasAvantMin <= nowMin + 5) d.chauffeur.texte = `Prépare maintenant : ${lot}, ${phraseReste(reste, kg)}.`;
  else d.chauffeur = {type: 'pas_avant', heure: versHHMM(pasAvantMin), texte: `Ne charge pas avant ${hFr(versHHMM(pasAvantMin))}. ${lot} : ${phraseReste(reste, kg)} (fin vers ${hFr(fin)}).`};
  if (e.chauffe === 'oui' && cas === 3) d.detail += ' Ici, une partie chauffe ou est très pailleuse : jette-la.';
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
const etat = {jour: null, onglet: 'refus', lot: null, vue: 'questions', rep: null, dec: null, envoi: null, id: null, fait: false};
let CTX = null, EL = null;

function nouvellesReponses() { return {kg: null, chauffe: '', gratte: '', photos: {entree: null, fond: null}}; }
const api = (action, d) => CTX.api('refus.' + action, d || {});
const kevin = ctx => /^(kevin|admin)$/.test(((ctx && ctx.utilisateur) || {}).role || '');

async function charger() {
  try { etat.jour = await api('jour'); }
  catch (e) { if (CTX.bandeau) CTX.bandeau('Refus : ' + e.message); etat.jour = etat.jour || {lots: {}}; }
  signaler();
  return etat.jour;
}

/* prévient le socle que la tuile d'accueil peut changer (tuile() est synchrone) */
function signaler() { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'refus'}})); } catch (e) {} }

function lotsActifs(s) { return LOTS.filter(l => s.lots.includes(l.code)); }
function prochainLot(s) {
  const L = lotsActifs(s), J = (etat.jour && etat.jour.lots) || {};
  return (L.find(l => !(J[l.code] && J[l.code].dernier)) || L[0]).code;
}
/* consommation horaire du lot : réglage de Kevin, sinon ration du jour / 24 (calculée par la base) */
function consoDe(code, s) { return s.conso[code] || ((etat.jour && etat.jour.consoH) || {})[code] || null; }
function tempsDe(lot) { return ((etat.jour && etat.jour.tempsRef) || {})[lot.tournee] || null; }
function roleTxt(r) { return Array.isArray(r) ? r.join(', ') : (r || ''); }
/* prénoms comparés sans accents ni « h » ni lettres doublées (règle du socle : Mathéo = Matteo) */
const normPrenom = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/h/g, '').replace(/(.)\1+/g, '$1').trim();
function estMoi(prenom) { const moi = CTX && CTX.utilisateur && CTX.utilisateur.prenom; return !!(prenom && moi && normPrenom(prenom) === normPrenom(moi)); }

function rendre(el, ctx) {
  CTX = ctx; EL = el; el.classList.add('rf');
  const s = reglages(ctx);
  el.innerHTML = `<div class="rf-onglets" role="tablist">
      <button role="tab" data-o="refus">Refus</button><button role="tab" data-o="grattage">Grattage</button>${kevin(ctx) ? '<button role="tab" data-o="regles">Règles</button>' : ''}
    </div><div class="rf-corps"><p class="rf-mut">Chargement…</p></div>`;
  el.querySelector('.rf-onglets').addEventListener('click', e => { const b = e.target.closest('button[data-o]'); if (b) { etat.onglet = b.dataset.o; dessiner(); } });
  charger().then(() => { if (!etat.lot) etat.lot = prochainLot(s); dessiner(); });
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
  const J = (etat.jour && etat.jour.lots) || {};
  return `<div class="rf-puces">${lotsActifs(s).map(l => `<button class="rf-puce${l.code === etat.lot ? ' on' : ''}${J[l.code] && J[l.code].dernier ? ' fait' : ''}" data-lot="${l.code}">${J[l.code] && J[l.code].dernier ? '✓ ' : ''}${esc0(l.court)}</button>`).join('')}</div>`;
}
function bouton2(q, v, txt) { return `<button class="rf-oui-non" data-q="${q}" data-v="${v}" aria-pressed="false">${txt}</button>`; }

function dessinerQuestions(c, s) {
  const L = lotsActifs(s), i = L.findIndex(l => l.code === etat.lot), lot = lotDe(etat.lot);
  const info = ((etat.jour && etat.jour.lots) || {})[lot.code] || {};
  etat.rep = nouvellesReponses(); etat.dec = null;
  const g = etatGrattage(info.grattage ? info.grattage.jours : null, info.grattage ? info.grattage.sur7 : 0, s);
  const surveille = s.lotsGrattage.includes(lot.code);
  const deja = info.dernier, consoH = consoDe(lot.code, s);
  const roles = (etat.jour && etat.jour.roles) || {};
  c.innerHTML = `<div class="rf-tete"><div class="rf-mut">Refus du matin · lot ${i + 1} sur ${L.length}${roles.refus ? ' · planning : ' + esc0(roleTxt(roles.refus)) : ''}</div><h2>${esc0(lot.nom)}</h2></div>
    ${puces(s)}
    ${deja ? `<div class="rf-info">Déjà fait ce matin par ${esc0(deja.prenom)} à ${hFr(deja.heure)} : « ${esc0(deja.consigne)} ». Tu peux le refaire si ça a changé.</div>` : ''}
    <div class="rf-carte" data-bloc="q1"><div class="rf-q">1. Deux photos de l'auge</div>
      <div class="rf-aide">Une photo à chaque bout.${s.photos === 'non' ? ' Facultatives.' : ' Sans photo, choisis pourquoi.'}</div>
      <div class="rf-2 rf-photos"><div><div data-photo="entree"></div><div class="rf-leg">Côté entrée</div></div><div><div data-photo="fond"></div><div class="rf-leg">Côté fond</div></div></div></div>
    <div class="rf-carte" data-bloc="q2"><label class="rf-q" for="rf-kg">2. Combien reste-t-il dans l'auge ? (kg brut)</label>
      <div class="rf-aide">Tout ce qui reste, bon ou mauvais. Une estimation suffit.</div>
      <div class="rf-kgl"><button class="rf-pm" data-pas="-100" aria-label="Moins 100 kg">−100</button>
        <input id="rf-kg" class="rf-heure" inputmode="numeric" autocomplete="off" placeholder="kg">
        <button class="rf-pm" data-pas="100" aria-label="Plus 100 kg">+100</button></div>
      <div class="rf-reste" id="rf-reste" aria-live="polite"></div></div>
    <div class="rf-carte" data-bloc="q3"><div class="rf-q">3. Une partie chauffe ou est très pailleuse ?</div>
      <div class="rf-aide">Mets la main dedans : tiède ou chaud, ça chauffe.</div>
      <div class="rf-2">${bouton2('chauffe', 'oui', 'Oui')}${bouton2('chauffe', 'non', 'Non')}</div></div>
    <div class="rf-carte" data-bloc="q4"><div class="rf-q">4. Auge grattée ce matin ?</div>
      <div class="rf-2">${bouton2('gratte', 'oui', 'Oui')}${bouton2('gratte', 'non', 'Non')}</div>
      ${surveille || info.grattage ? `<div class="rf-note ${g.niveau === 'ok' ? 'ok' : g.niveau === 'inconnu' ? '' : 'w'}">${esc0(g.texte)}</div>` : ''}</div>
    ${consoH ? '' : `<div class="rf-note b">Consommation du lot inconnue : l'appli ne peut pas compter les heures. Kevin règle « refus.conso_kg_h_${lot.code.toLowerCase()} ».</div>`}
    <button class="rf-grand" id="rf-voir" disabled>Voir la consigne <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
    <button class="rf-lien" id="rf-passer">Pas sur place : passer ce lot</button>`;

  c.querySelector('.rf-puces').addEventListener('click', e => { const b = e.target.closest('[data-lot]'); if (b) { etat.lot = b.dataset.lot; etat.vue = 'questions'; dessiner(); } });
  c.querySelectorAll('.rf-oui-non').forEach(b => b.addEventListener('click', () => {
    etat.rep[b.dataset.q] = b.dataset.v;
    c.querySelectorAll(`.rf-oui-non[data-q="${b.dataset.q}"]`).forEach(x => x.setAttribute('aria-pressed', x === b));
    majQuestions(c, s);
  }));
  const kgIn = c.querySelector('#rf-kg');
  kgIn.addEventListener('input', () => { etat.rep.kg = nombre(kgIn.value); majQuestions(c, s); });
  c.querySelectorAll('[data-pas]').forEach(b => b.addEventListener('click', () => {
    const v = Math.max(0, (nombre(kgIn.value) || 0) + Number(b.dataset.pas)); kgIn.value = v; etat.rep.kg = v; majQuestions(c, s);
  }));
  const obligatoire = s.photos === 'non' ? 'non' : s.photos === 'oui' ? 'oui' : 'presque';
  [['entree', "Côté entrée de l'auge"], ['fond', "Côté fond de l'auge"]].forEach(([cle, titre]) => {
    const zone = c.querySelector(`[data-photo="${cle}"]`), lotPhoto = etat.lot;
    photoEtape(CTX, zone, {cle: `refus_${lot.code}_${cle}`, titre, aide: "Toute la longueur de l'auge, refus bien visibles.", exemples: 'refus_auge', obligatoire, lireChiffre: false})
      .then(r => {
        if (etat.lot !== lotPhoto || !etat.rep) return;
        etat.rep.photos[cle] = r || {photo: null, raison: 'Autre'};
        /* l'image de comparaison choisie peut remplir « ça chauffe » */
        const rep = r && r.choixExemple && r.choixExemple.reponse;
        if (rep && /^(oui|non)$/.test(rep.chauffe || '') && !etat.rep.chauffe) c.querySelector(`.rf-oui-non[data-q="chauffe"][data-v="${rep.chauffe}"]`)?.click();
        majQuestions(c, s);
      }).catch(() => {});
  });
  c.querySelector('#rf-voir').addEventListener('click', () => voirConsigne(s));
  c.querySelector('#rf-passer').addEventListener('click', () => { const L2 = lotsActifs(s), j = L2.findIndex(l => l.code === etat.lot); etat.lot = L2[(j + 1) % L2.length].code; dessiner(); });
  majQuestions(c, s);
}

function majQuestions(c, s) {
  const r = etat.rep, lot = lotDe(etat.lot), consoH = consoDe(lot.code, s), z = c.querySelector('#rf-reste');
  if (r.kg !== null && consoH) {
    const d = decider({kg: r.kg, consoH, maintenant: new Date()}, s);
    z.className = 'rf-reste ' + d.couleur; z.textContent = d.phrase.charAt(0).toUpperCase() + d.phrase.slice(1) + '.';
  } else { z.className = 'rf-reste'; z.textContent = ''; }
  const photosOk = s.photos === 'non' || (r.photos.entree && r.photos.fond);
  const ok = r.kg !== null && r.kg >= 0 && !!consoH && r.chauffe && r.gratte && photosOk;
  const b = c.querySelector('#rf-voir'); b.disabled = !ok;
  b.title = ok ? '' : 'Réponds aux questions' + (photosOk ? '' : ' et fais les 2 photos (ou choisis pourquoi pas)');
}

/* ---------- écran 2 : la consigne ---------- */
async function voirConsigne(s) {
  const lot = lotDe(etat.lot), r = etat.rep, now = new Date();
  const info = ((etat.jour && etat.jour.lots) || {})[lot.code] || {};
  const d = decider({kg: r.kg, consoH: consoDe(lot.code, s), chauffe: r.chauffe, maintenant: now, nomLot: lot.nom, temps: tempsDe(lot)}, s);
  if (!d) return;
  d.impose = s.lotsRegles.includes(lot.code);
  /* grattage : au jour maximum, la consigne du jour devient « gratte l'auge » */
  const jours = r.gratte === 'oui' ? 0 : (info.grattage ? info.grattage.jours : null);
  d.gratt = s.lotsGrattage.includes(lot.code) ? etatGrattage(jours, (info.grattage ? info.grattage.sur7 : 0) + (r.gratte === 'oui' ? 1 : 0), s) : null;
  if (d.gratt && d.gratt.niveau === 'consigne') { d.grattage = true; d.detail += " Puis gratte l'auge aujourd'hui."; }
  etat.dec = d; etat.id = 'R' + now.getTime().toString(36) + '-' + lot.code; etat.fait = false;
  const ph = r.photos;
  const donnees = {_ecriture: true, id: etat.id, lot: lot.code, nomLot: lot.nom, heure: hm(now),
    kgRestant: Math.round(r.kg), consoKgH: Math.round(d.consoH * 10) / 10, resteMin: d.reste, fin: d.fin, chauffe: r.chauffe, gratte: r.gratte,
    cas: d.cas, consigne: d.consigne, impose: d.impose, message: d.chauffeur.texte, pasAvant: d.chauffeur.heure || '', typeChauffeur: d.chauffeur.type,
    photos: {entree: ph.entree && ph.entree.photo || null, fond: ph.fond && ph.fond.photo || null},
    raisons: {entree: ph.entree && ph.entree.raison || '', fond: ph.fond && ph.fond.raison || ''},
    exemples: {entree: ph.entree && ph.entree.choixExemple ? ph.entree.choixExemple.id : '', fond: ph.fond && ph.fond.choixExemple ? ph.fond.choixExemple.id : ''}};
  etat.vue = 'consigne'; etat.envoi = 'en cours'; dessiner();
  try {
    etat.jour = await api('enregistrer', donnees) || etat.jour; etat.envoi = 'ok'; signaler();
  } catch (e) { etat.envoi = 'Pas envoyé : ' + e.message; }
  d.messageEnvoye = false;
  /* v0.5 : la même personne fait les refus et la mélangeuse (ex. Kevin le mardi 08/12) : pas de message à soi-même,
     la consigne pour la mélangeuse s'affiche ici et dans le bandeau de la mélangeuse (lu dans la base). */
  d.chauffeurSoi = estMoi(etat.jour && etat.jour.chauffeur);
  if (s.lotsMessage.includes(lot.code) && !d.chauffeurSoi && CTX.messages && CTX.messages.envoyer) {
    /* chauffeur du jour : celui du planning (ou choisi dans l'appli) ; sinon le socle prévient « le chauffeur » */
    const ch = etat.jour && etat.jour.chauffeur, a = ch && !CTX.demo ? ch : 'chauffeur';
    try { await CTX.messages.envoyer({a, texte: d.chauffeur.texte, lien: 'melangeuse'}); d.messageEnvoye = true; } catch (e) { d.messageErreur = e.message; }
  }
  if (etat.vue === 'consigne' && etat.dec === d) dessiner();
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
      <div class="rf-cl">${d.impose ? 'Consigne pour toi' : 'Conseil (rien d\'imposé pour ce lot : on note seulement)'}</div>
      <div class="rf-ct">${esc0(d.consigne)}</div>
      <div class="rf-cd">${esc0(d.detail)}</div>
      <button class="rf-fait" id="rf-fait" ${etat.fait ? 'disabled' : ''}>${etat.fait ? "C'est noté ✓" : "C'est fait"}</button>
    </div>
    ${lot.code === 'VL_BREHAND' ? `<div class="rf-note ok">Fin des refus vers ${hFr(d.fin)} : la ration de la mélangeuse s'ajuste toute seule.</div>` : ''}
    ${s.lotsMessage.includes(lot.code) ? `<div class="rf-msg"><div class="rf-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1D4E89" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H8l-4 4z"/></svg></div>
      <div><div class="rf-mut">${d.chauffeurSoi ? 'Pour toi : c\'est toi qui charges la mélangeuse aujourd\'hui' : d.messageEnvoye ? 'Envoyé tout seul à ' + esc0(chauffeur) + ' (mélangeuse)' : d.messageErreur ? 'Message pas parti : ' + esc0(d.messageErreur) : 'Message pour ' + esc0(chauffeur) + ' (mélangeuse)'}</div>
      <div class="rf-mt">${esc0(d.chauffeur.texte)}</div></div></div>` : ''}
    ${d.gratt && d.gratt.niveau !== 'ok' && d.gratt.niveau !== 'inconnu' ? `<div class="rf-alerte"><div class="rf-ic w"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l9 16H3z"/><path d="M12 10v4"/><path d="M12 17h.01"/></svg></div>
      <div><div class="rf-at">${d.gratt.niveau === 'consigne' ? `Auge ${nomAuge} à gratter aujourd'hui` : `Auge ${nomAuge} à gratter demain au plus tard`}</div>
      <div class="rf-ad">${esc0(d.gratt.texte)} Règle : ${s.parSemaine} fois par semaine pour les VL et la prépa vêlage.</div></div></div>` : ''}
    <div class="rf-carte"><div class="rf-q" style="font-size:15px">Ce qui est enregistré</div>
      <div class="rf-kv"><span>Reste</span><b>${heuresTxt(d.reste)} de ration</b><span>Soit</span><b>≈ ${kgFr(d.kg)} kg brut</b>
      <span>Chauffe / très pailleux</span><b>${r.chauffe === 'oui' ? 'Oui' : 'Non'}</b>
      <span>Auge grattée</span><b>${r.gratte === 'oui' ? 'Oui' : 'Non'}</b>
      <span>Photos</span><b>${nbPhotos === 2 ? '2 (entrée, fond)' : nbPhotos + (raisons.length ? ' · sans photo : ' + esc0(raisons.join(', ')) : '')}</b>
      <span>Saisi par</span><b>${esc0(qui)}, ${hFr(hm(new Date()))}</b>
      <span>Envoi</span><b class="${etat.envoi === 'ok' ? 'ok' : etat.envoi === 'en cours' ? '' : 'ko'}">${etat.envoi === 'ok' ? 'enregistré' : etat.envoi === 'en cours' ? 'en cours…' : esc0(etat.envoi)}</b></div></div>
    ${suivant ? `<button class="rf-grand noir" id="rf-suivant">Lot suivant : ${esc0(suivant.court.toLowerCase())} <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`
      : `<button class="rf-grand noir" id="rf-suivant">Tous les lots sont passés</button>`}
    <button class="rf-lien" id="rf-retour">Revenir aux questions</button>`;
  c.querySelector('#rf-fait').addEventListener('click', async () => {
    etat.fait = true; dessiner();
    try { etat.jour = await api('fait', {_ecriture: true, id: etat.id, lot: lot.code, grattage: !!d.grattage, heure: hm(new Date())}) || etat.jour; } catch (e) { if (CTX.bandeau) CTX.bandeau(e.message); }
  });
  c.querySelector('#rf-suivant').addEventListener('click', () => { etat.vue = 'questions'; etat.lot = suivant ? suivant.code : prochainLot(s); if (!suivant && CTX.aller) { CTX.aller('accueil'); return; } dessiner(); });
  c.querySelector('#rf-retour').addEventListener('click', () => { etat.vue = 'questions'; dessiner(); });
}

/* ---------- onglet Grattage ---------- */
function dessinerGrattage(c, s) {
  const J = (etat.jour && etat.jour.lots) || {};
  c.innerHTML = `<div class="rf-tete"><div class="rf-mut">Grattage des auges</div><h2>Auges grattées</h2></div>
    <p class="rf-aide">VL et prépa vêlage : ${s.parSemaine} fois par semaine. Rappel au ${s.rappel}e jour, consigne au ${s.maxJours}e. Les autres lots : on note seulement.</p>
    ${lotsActifs(s).map(l => {
      const g = J[l.code] && J[l.code].grattage, jours = g ? g.jours : null, suivi = s.lotsGrattage.includes(l.code);
      const e = etatGrattage(jours, g ? g.sur7 : 0, s), cl = !suivi ? '' : e.niveau === 'consigne' ? 'b' : e.niveau === 'rappel' ? 'w' : e.niveau === 'ok' ? 'ok' : '';
      return `<div class="rf-ligne ${cl}"><div><b>${esc0(l.nom)}</b><small>${g ? 'le ' + esc0(g.date) + (g.prenom ? ' par ' + esc0(g.prenom) : '') + ' · ' : ''}${esc0(e.texte)}${suivi ? '' : ' (pas de règle)'}</small></div>
        <button class="rf-btn" data-gratte="${l.code}">Grattée</button></div>`;
    }).join('')}
    <div id="rf-gmsg"></div>`;
  c.querySelectorAll('[data-gratte]').forEach(b => b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = '…';
    try { etat.jour = await api('grattage', {_ecriture: true, lot: b.dataset.gratte, heure: hm(new Date())}) || etat.jour; dessiner(); }
    catch (e) { c.querySelector('#rf-gmsg').innerHTML = `<div class="rf-note b">${esc0(e.message)}</div>`; b.disabled = false; b.textContent = 'Grattée'; }
  }));
}

/* ---------- onglet Règles (Kevin) : le tableau de décision et le matin en cours ---------- */
function dessinerRegles(c, s) {
  const J = (etat.jour && etat.jour.lots) || {}, T = (etat.jour && etat.jour.tempsRef) || {}, roles = (etat.jour && etat.jour.roles) || {};
  const ligne = (reste, k, ch) => `<tr><td>${reste}</td><td class="${CONSIGNES[k].couleur === 'rouge' ? 'r' : CONSIGNES[k].couleur === 'orange' ? 'o' : 'v'}">${esc0(CONSIGNES[k].texte)}</td><td>${ch}</td></tr>`;
  const h1 = heuresTxt(s.vide), h2 = heuresTxt(s.seuil2);
  c.innerHTML = `<div class="rf-tete"><div class="rf-mut">Réservé à Kevin</div><h2>Comment l'appli décide</h2></div>
    <div class="rf-carte"><div class="rf-q" style="font-size:15px">Ce matin</div>
    ${lotsActifs(s).map(l => { const x = J[l.code] && J[l.code].dernier; return `<div class="rf-ligne"><div><b>${esc0(l.nom)}</b><small>${x ? `${esc0(x.prenom)} à ${hFr(x.heure)} · ${x.resteMin !== undefined && x.resteMin !== '' ? esc0(phraseReste(x.resteMin, x.kgRestant || 0)) + ' · ' : ''}« ${esc0(x.consigne)} »${x.fait ? ' · fait à ' + hFr(x.fait) : ''}<br>Photos : ${x.photos || 0}${x.raisons ? ' · sans photo : ' + esc0(x.raisons) : ''}` : 'pas encore fait'}</small></div>
      ${x && x.photoIds && x.photoIds.length ? `<button class="rf-btn" data-voir="${esc0(x.photoIds.join(','))}">Voir</button>` : ''}</div>`; }).join('')}
    <div id="rf-vue"></div></div>
    <div class="rf-tab"><table><thead><tr><th>Ration qui reste</th><th>Consigne au salarié</th><th>Message au chauffeur</th></tr></thead><tbody>
      ${ligne('moins de ' + h1, 1, 'Prépare maintenant (ou « pas avant » si le temps le permet)')}
      ${ligne(`de ${h1} à ${h2}`, 2, 'Ne charge pas avant : fin des refus − chargement − mélange')}
      ${ligne(h2 + ' ou plus', 3, 'Ne charge pas avant : fin des refus − chargement − mélange')}
    </tbody></table></div>
    <div class="rf-carte rf-aide">Heures de ration = kg brut restants ÷ consommation horaire du lot (ration du jour ÷ 24, ou réglage « refus.conso_kg_h_&lt;lot&gt; »).
      Consommation retenue : ${lotsActifs(s).map(l => `${esc0(l.court)} ${consoDe(l.code, s) ? kgFr(consoDe(l.code, s)) + ' kg/h' : 'inconnue'}`).join(' · ')}.
      Chargement + mélange (médiane des temps réels, 10 % haut et bas retirés) : ${Object.keys(T).map(k => `${esc0(k)} ${T[k].chargement} + ${T[k].melange} min${T[k].source ? ' (' + esc0(T[k].source) + ')' : ''}`).join(' · ') || s.tempsDefaut + ' min (défaut)'}.
      Grattage : ${s.parSemaine} fois par semaine (${s.lotsGrattage.map(x => lotDe(x).court).join(', ')}). Consigne imposée pour : ${s.lotsRegles.map(x => lotDe(x).court).join(', ')} ; les autres lots : on note seulement.
      ${Object.keys(roles).length ? `<br>Rôles du jour (${esc0((etat.jour && etat.jour.rolesSource) || 'planning')}) : ${Object.keys(roles).map(k => esc0(k) + ' = ' + esc0(roleTxt(roles[k]))).join(' · ')}.` : ''}</div>`;
  c.querySelectorAll('[data-voir]').forEach(b => b.addEventListener('click', async () => {
    const z = c.querySelector('#rf-vue'); z.innerHTML = '<p class="rf-mut">Chargement des photos…</p>';
    try {
      const ids = b.dataset.voir.split(','), imgs = [];
      for (const id of ids) { const r = await api('photo', {id}); if (r && r.base64) imgs.push(`<img alt="Photo des refus" src="data:${esc0(r.type || 'image/jpeg')};base64,${r.base64}">`); }
      z.innerHTML = imgs.length ? `<div class="rf-2 rf-imgs">${imgs.join('')}</div>` : '<p class="rf-mut">Pas de photo disponible (mode démo).</p>';
    } catch (e) { z.innerHTML = `<div class="rf-note b">${esc0(e.message)}</div>`; }
  }));
}

/* ---------- tuile d'accueil ---------- */
function tuile(ctx) {
  const s = reglages(ctx), J = (etat.jour && etat.jour.lots) || null;
  if (!J) { if (ctx && !etat.chargementTuile) { CTX = CTX || ctx; etat.chargementTuile = true; charger().catch(() => {}); } return {titre: 'Refus des lots', sous: 'avant de charger la mélangeuse', etat: 'a_faire'}; }
  const L = lotsActifs(s), faits = L.filter(l => J[l.code] && J[l.code].dernier).length;
  const aGratter = s.lotsGrattage.filter(c => { const g = J[c] && J[c].grattage; return g && g.jours >= s.maxJours; });
  if (aGratter.length) return {titre: 'Refus des lots', sous: 'Gratter : ' + aGratter.map(c => lotDe(c).court).join(', '), etat: 'alerte', badge: L.length - faits || '!'};
  if (faits >= L.length) return {titre: 'Refus des lots', sous: 'faits pour les ' + L.length + ' lots', etat: 'ok'};
  return {titre: 'Refus des lots', sous: faits ? `${faits} lot${faits > 1 ? 's' : ''} sur ${L.length} faits` : 'avant de charger la mélangeuse', etat: 'a_faire', badge: L.length - faits};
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
const demo = {
  jour: () => copie(demoJour()),
  enregistrer: d => {
    const J = demoJour(), np = ['entree', 'fond'].filter(k => d.photos && d.photos[k]).length;
    J.lots[d.lot].dernier = {id: d.id, prenom: (CTX && CTX.utilisateur && CTX.utilisateur.prenom) || 'démo', heure: d.heure, kgRestant: d.kgRestant, resteMin: d.resteMin, chauffe: d.chauffe,
      fin: d.fin, cas: d.cas, consigne: d.consigne, message: d.message, pasAvant: d.pasAvant, typeChauffeur: d.typeChauffeur, impose: d.impose,
      photos: np, raisons: Object.values(d.raisons || {}).filter(Boolean).join(', '), photoIds: [], fait: ''};
    if (d.gratte === 'oui') J.lots[d.lot].grattage = {date: 'auj.', jours: 0, sur7: ((J.lots[d.lot].grattage || {}).sur7 || 0) + 1, prenom: J.lots[d.lot].dernier.prenom};
    return copie(J);
  },
  fait: d => { const J = demoJour(), x = J.lots[d.lot] && J.lots[d.lot].dernier; if (x) x.fait = d.heure; if (d.grattage) J.lots[d.lot].grattage = {date: 'auj.', jours: 0, sur7: ((J.lots[d.lot].grattage || {}).sur7 || 0) + 1, prenom: x ? x.prenom : ''}; return copie(J); },
  grattage: d => { const J = demoJour(); J.lots[d.lot].grattage = {date: 'auj.', jours: 0, sur7: ((J.lots[d.lot].grattage || {}).sur7 || 0) + 1, prenom: (CTX && CTX.utilisateur && CTX.utilisateur.prenom) || 'démo'}; return copie(J); },
  photo: () => ({base64: '', type: ''})
};

A.modules.refus = {
  titre: 'Refus',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17h18"/><path d="M5 17l2-6h10l2 6"/><path d="M9 11V8M15 11V8M12 11V6"/></svg>',
  groupe: 'alim',
  roles: ['salarie', 'chauffeur', 'kevin'],
  reglages: {
    'refus.vide_h': {defaut: 1, titre: 'Refus : « vide » = moins de X h de ration (R1)'},
    'refus.seuil2_h': {defaut: 2, titre: 'Refus : seuil des 2 derniers cornadis, en heures (R5)'},
    'refus.grattage_par_semaine': {defaut: 2, titre: 'Refus : grattages par semaine (R4)'},
    'refus.temps_avant_distribution_min': {defaut: 30, titre: 'Refus : chargement + mélange si la base n\'a pas de médiane (min)'}
  },
  tuile, rendre, demo,
  /* pour les tests et pour la mélangeuse */
  decider, etatGrattage, reglagesDe: reglages, heuresTxt, phraseReste, CONSIGNES, LOTS, normPrenom
};
})();
