/* Module « Matière sèche » – Ferme d'Arvorik. Peser un échantillon de fourrage : vide, frais, sec (R10).
   Repris de l'ancien onglet « MS » de la Mélangeuse : mêmes calculs, même 2e analyse au-delà de 2 points d'écart avec
   l'analyse officielle (moyenne des deux), même envoi (action melangeuse.ms, mêmes champs). Les fourrages viennent du
   plan de la mélangeuse ; un plan neuf n'efface jamais ce qui est tapé. Styles : modules/melangeuse.css (mg-*). */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

const esc0 = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const nombre = s => { const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
const aujourdhui = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const GARDE_TXT = 'Gardé sur le téléphone : ça partira tout seul au retour du réseau.';
const ECART_MS_2E = 2;   // points d'écart avec l'analyse officielle au-delà desquels une 2e analyse est obligatoire
const VIDES = () => ({vide: '0', frais: '', sec: '', vide2: '0', frais2: '', sec2: ''});

/* la pesée commencée reste là si l'écran est redessiné ou rouvert : même personne, même jour */
const M = {cle: '', code: '', f: null, v: VIDES(), photo: null, brouillon: null};
let VUE = null, ENVOI = false;
const vider = () => { M.code = ''; M.f = null; M.v = VIDES(); M.photo = null; M.brouillon = null; };
const affichee = () => !!(VUE && document.body.contains(VUE.el));
const q = s => VUE.el.querySelector(s);
function message(texte, niveau) {
  const z = affichee() && q('#mg-msg'); if (!z) return;
  z.innerHTML = texte ? `<div class="mg-note ${niveau || 'b'}" role="status">${esc0(texte)}</div>` : '';
  if (texte && z.scrollIntoView) z.scrollIntoView({block: 'nearest'});
}

const jours = () => String(VUE.ctx.reglage('melangeuse.ms_jours', '1,4')).split(/[,;]\s*/).map(Number).filter(x => x >= 0 && x <= 6);
const fourragesDe = P => ((P && P.ms) || {}).fourrages || [];

function entete() {
  const s = jours(), j = new Date().getDay(), jourMS = s.includes(j), prochain = s.map(x => (x - j + 7) % 7 || 7).sort((a, b) => a - b)[0];
  q('[data-tete]').innerHTML = `<div class="mg-tete"><div class="mg-mut">Des fourrages · ${s.map(x => JOURS[x]).join(' et ')}</div><h2>Matière sèche${jourMS ? " aujourd'hui" : ''}</h2></div>
    ${jourMS ? '<div class="mg-note w"><b>Jour de matière sèche.</b> Pèse un échantillon de chaque fourrage : récipient vide, avec le frais, puis après séchage.</div>'
      : prochain !== undefined ? `<div class="mg-note">Prochaine matière sèche : ${JOURS[(j + prochain) % 7]}. Tu peux quand même en noter une.</div>` : ''}`;
}

/* la liste seule est redessinée quand un plan arrive ; la pesée en cours, dessous, n'est pas touchée */
function liste() {
  const z = q('[data-liste]'), P = VUE.plan;
  if (!P) {
    z.innerHTML = VUE.erreur === null ? '<p class="mg-mut" role="status">Je cherche la liste des fourrages…</p>'
      : `<div class="mg-note w">La liste des fourrages n'est pas là : ${esc0(VUE.erreur)}</div><button type="button" class="mg-btn" data-encore>Réessayer</button>`;
    const b = z.querySelector('[data-encore]'); if (b) b.addEventListener('click', chercher);
    return;
  }
  const F = fourragesDe(P), faites = !P.date || P.date === aujourdhui() ? ((P.ms || {}).faites || {}) : {};
  z.innerHTML = F.map(f => { const fait = faites[f.code]; return `<div class="mg-carte"><div class="mg-q">${esc0(f.nom)}</div>
      <div class="mg-mut">Matière sèche en vigueur : ${f.ms ? f.ms.toLocaleString('fr-FR') + ' %' : '—'}${f.date ? ' (analyse du ' + esc0(f.date) + ')' : ''}${f.alerte ? ' · ' + esc0(f.alerte) : ''}</div>
      ${fait ? `<div class="mg-note ok">Fait aujourd'hui : ${fait.ms.toLocaleString('fr-FR')} % par ${esc0(fait.prenom)}.</div>` : `<button type="button" class="mg-btn" data-ms="${esc0(f.code)}">Faire la matière sèche</button>`}</div>`; }).join('')
    || '<div class="mg-note">Pas de fourrage lu dans la mélangeuse.</div>';
  z.querySelectorAll('[data-ms]').forEach(b => b.addEventListener('click', () => {
    const f = F.find(x => String(x.code) === b.dataset.ms); if (!f) return;
    if (M.code !== String(f.code)) { vider(); M.code = String(f.code); M.f = f; message(''); formulaire(); }
    const zf = q('#mg-msform'); if (zf.scrollIntoView) zf.scrollIntoView({block: 'start'});
  }));
}

function recevoir(P) {
  if (!affichee() || !P || !P.tournees) return;
  VUE.plan = P; VUE.erreur = null;
  liste();
  if (!M.code) return;
  const f = fourragesDe(P).find(x => String(x.code) === M.code); if (f) M.f = f;   // analyse officielle à jour
  if (q('#mg-msform .mg-carte')) calc(); else formulaire();
}

const msDe = (v, fr, se) => (fr === null || se === null || fr <= v || se < v || se > fr) ? null : Math.round((se - v) / (fr - v) * 1000) / 10;
/* lit les champs, montre le résultat, ouvre la 2e analyse, allume « Enregistrer » */
function calc() {
  const z = affichee() && q('#mg-msform'); if (!z || !M.f || !z.querySelector('.mg-carte')) return null;
  const f = M.f, val = k => nombre(z.querySelector(`[data-g="${k}"]`).value);
  const v = val('vide') || 0, fr = val('frais'), se = val('sec'), r = z.querySelector('#mg-msres'), ok = z.querySelector('#mg-msok');
  const ms = msDe(v, fr, se);
  if (ms === null) { r.className = 'mg-ecart'; r.textContent = fr !== null && se !== null ? 'Chiffres incohérents : vérifie les pesées.' : ''; ok.disabled = true; z.querySelector('#mg-ms2').classList.add('hide'); return null; }
  const ec = f.ms ? Math.round((ms - f.ms) * 10) / 10 : null, deux = ec !== null && Math.abs(ec) > ECART_MS_2E;
  r.className = 'mg-ecart ' + (deux ? 'ko' : 'ok');
  r.textContent = `Matière sèche ${ms.toLocaleString('fr-FR')} %${ec !== null ? ' · écart ' + (ec > 0 ? '+' : '') + ec.toLocaleString('fr-FR') + ' point(s) avec l\'analyse' : ''}`;
  z.querySelector('#mg-ms2').classList.toggle('hide', !deux);
  let ms2 = null, v2 = null, fr2 = null, se2 = null;
  if (deux) {
    v2 = val('vide2') || 0; fr2 = val('frais2'); se2 = val('sec2'); ms2 = msDe(v2, fr2, se2);
    const r2 = z.querySelector('#mg-msres2');
    r2.className = 'mg-ecart ' + (ms2 === null ? '' : 'ok');
    r2.textContent = ms2 === null ? (fr2 !== null && se2 !== null ? 'Chiffres incohérents : vérifie la 2e analyse.' : '') : `2e analyse : matière sèche ${ms2.toLocaleString('fr-FR')} % · moyenne ${(Math.round((ms + ms2) / 2 * 10) / 10).toLocaleString('fr-FR')} %`;
  }
  ok.disabled = ENVOI || !(M.photo || VUE.photos === 'non') || (deux && ms2 === null);
  return {v, fr, se, ms, ec, deux, v2, fr2, se2, ms2};
}

function etapePhoto() {
  const zone = q('#mg-msform [data-photo]'), ctx = VUE.ctx, code = M.code;
  zone.innerHTML = '';
  if (M.photo) {   // étape déjà finie avant le redessin
    zone.innerHTML = `<div class="mg-note ok">${M.photo.photo ? 'Photo prise.' : 'Sans photo : ' + esc0(M.photo.raison || 'non donnée')}</div><button class="mg-btn" type="button" data-refaire>Changer la photo</button>`;
    zone.querySelector('[data-refaire]').addEventListener('click', () => { M.photo = null; M.brouillon = null; etapePhoto(); calc(); });
    return;
  }
  const o = {envoyer: false, cle: 'ms_' + M.f.code, titre: 'Photo de la balance', aide: 'Le chiffre de la balance, bien lisible.', obligatoire: VUE.photos === 'non' ? 'non' : 'presque', lireChiffre: true, afficheur: '7seg', pas: 1, secours: true,
    surChange: r => { if (r && r.photo && M.code === code) M.brouillon = r.photo; }};
  if (M.brouillon) { o.photoInitiale = M.brouillon; o.dejaLue = true; }
  Promise.resolve(ctx.photoEtape(zone, o)).then(r => {
    if (M.code !== code || !zone.isConnected) return;                                       // autre fourrage choisi entre-temps
    M.photo = r || {photo: null, raison: 'Autre'}; M.brouillon = null;
    if (r && r.chiffreLu && r.chiffreLu.nombre !== null) { M.v.sec = String(r.chiffreLu.nombre); q('#mg-msform [data-g="sec"]').value = r.chiffreLu.nombre; }
    calc();
  }).catch(() => {});
}

function formulaire() {
  const z = q('#mg-msform'), f = M.f;
  if (!f) { z.innerHTML = ''; return; }
  const champ = (k, titre) => `<label class="mg-lab">${titre}<input class="mg-champ" inputmode="decimal" autocomplete="off" data-g="${k}" value="${esc0(M.v[k])}"></label>`;
  z.innerHTML = `<div class="mg-carte"><div class="mg-q">Matière sèche · ${esc0(f.nom)}</div>
    ${champ('vide', 'Récipient vide (g)')}${champ('frais', 'Récipient + fourrage frais (g)')}
    <div class="mg-mut">Photo de la balance avec le fourrage sec : le chiffre est lu tout seul.</div><div data-photo></div>
    ${champ('sec', 'Récipient + fourrage sec (g)')}
    <div class="mg-ecart" id="mg-msres"></div>
    <div id="mg-ms2" class="hide"><div class="mg-note w"><b>Plus de ${ECART_MS_2E} points d'écart avec l'analyse officielle :</b> fais une 2e analyse (un autre échantillon) pour valider. On garde la moyenne des deux.</div>
      ${champ('vide2', '2e analyse · récipient vide (g)')}${champ('frais2', '2e analyse · récipient + frais (g)')}${champ('sec2', '2e analyse · récipient + sec (g)')}
      <div class="mg-ecart" id="mg-msres2"></div></div>
    <button type="button" class="mg-grand" id="mg-msok" disabled>Enregistrer la matière sèche</button></div>`;
  z.querySelectorAll('[data-g]').forEach(i => i.addEventListener('input', () => { M.v[i.dataset.g] = i.value; calc(); }));
  z.querySelector('#mg-msok').addEventListener('click', envoyer);
  etapePhoto();
  calc();
}

async function envoyer() {
  if (ENVOI) return;
  const x = calc(); if (!x) return;
  if (x.deux && x.ms2 === null) { message('Fais la 2e analyse pour valider cette matière sèche.', 'w'); return; }
  const ctx = VUE.ctx, f = M.f, p = M.photo || {}, moy = x.ms2 === null ? x.ms : Math.round((x.ms + x.ms2) / 2 * 10) / 10;
  ENVOI = true; q('#mg-msok').disabled = true; message('');
  try {
    const r = await ctx.api('melangeuse.ms', {_ecriture: true, code: f.code, fourrage: f.nom, vide: x.v, frais: x.fr, sec: x.se, ms: x.ms, msVigueur: f.ms || '', ecart: x.ec, heure: hm(new Date()),
      vide2: x.ms2 === null ? '' : x.v2, frais2: x.ms2 === null ? '' : x.fr2, sec2: x.ms2 === null ? '' : x.se2,
      photo: p.photo || null, raison: p.raison || '', chiffreLu: p.chiffreLu ? p.chiffreLu.nombre : null});
    ENVOI = false; vider();
    if (r && r.tournees && A.melPont && A.melPont.poserPlan) A.melPont.poserPlan(r);
    if (!affichee()) return;
    formulaire();
    if (r && r.tournees) recevoir(r);
    if (r && r.enAttente) message('Matière sèche ' + f.nom + ' : ' + GARDE_TXT, 'w');
    else message(`Matière sèche ${f.nom} enregistrée : ${moy.toLocaleString('fr-FR')} %${x.ms2 === null ? '' : ' (moyenne des 2 analyses)'}.`, 'ok');
  } catch (e) { ENVOI = false; calc(); message(e.message); }   // les chiffres et la photo restent à l'écran
}

function chercher() {
  const vue = VUE;
  vue.erreur = null; liste();
  vue.ctx.api('melangeuse.plan', {}).then(P => {
    if (VUE !== vue) return;
    if (P && P.tournees) recevoir(P); else { vue.erreur = 'le plan est illisible.'; liste(); }
  }).catch(e => {
    if (VUE !== vue || vue.plan) return;
    const reseau = (vue.ctx.enLigne && !vue.ctx.enLigne()) || /r[ée]seau|fetch/i.test(String(e && e.message));
    vue.erreur = reseau ? 'pas de réseau.' : String((e && e.message) || e); liste();
  });
}

function rendre(el, ctx) {
  const cle = ((ctx.utilisateur || {}).prenom || '') + '|' + aujourdhui();
  if (M.cle !== cle) { M.cle = cle; vider(); }
  el.classList.add('mg');
  VUE = {el, ctx, plan: null, erreur: null, photos: String(ctx.reglage('melangeuse.photos', 'presque'))};
  el.innerHTML = '<div class="mg-corps"><div data-tete class="mg-corps"></div><div data-liste class="mg-corps"></div><div id="mg-msform"></div><div id="mg-msg"></div></div>';
  entete();
  chercher();
}

if (typeof document !== 'undefined' && document.addEventListener)
  document.addEventListener('arvorik:ration', e => recevoir(e.detail && e.detail.plan));

A.modules.matiere = {
  titre: 'Matière sèche',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v16M7 20h10M4 7h16M4 7l-2 6a2.5 2.5 0 0 0 4.9 0zM20 7l-2 6a2.5 2.5 0 0 0 4.9 0z"/></svg>',
  groupe: 'alim',
  roles: ['salarie', 'chauffeur', 'kevin'],
  saisies: [{titre: 'Matière sèche', sous: 'peser un fourrage'}],
  rendre
};
})();
