/* Refus : la page unique (lot 2) – Ferme d'Arvorik.
   Une page, aucun onglet, un seul bouton. Vert : encore bon, on repousse au fond. Rouge : plus bon, fumière de la métha.
   Rien n'est calculé ni envoyé ici : A.refusEnvoi (modules/refus_envoi.js) dit ce qui manque, estime le poids et envoie.
   La page ne se reconstruit jamais pendant qu'on s'en sert : « squelette » la pose une fois, « maj » ne change que les valeurs.
   Voir docs/refus.md. Aucun prix, aucune donnée de la ferme dans ce fichier. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};

const COTES = ['1', '2', '3', '4'];
const HEURES = [[0, '0'], [0.5, '½'], [1, '1'], [2, '2'], [3, '3'], [4, '4']];
const COULOIRS = [['nord', 'Nord'], ['sud', 'Sud']];
const UNITES = {godet: {titre: 'Godet', pas: 1}, heure: {titre: 'Heures', pas: 0.5}, m3: {titre: 'm³', pas: 0.5}, kg: {titre: 'kg', pas: 50}};
const POURQUOI = [['chauffe', 'Ça chauffe'], ['paille', 'Trop de paille, pas mangé']];
const GEN = 'GEN_HANGAR', AUTRES = ['PREPA', 'TAR_MAGUELO', 'GEN_PLEMY'];
const LARGEUR = 1200;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const auj = () => iso(new Date());
const hFr = s => { const m = /(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? Number(m[1]) + '\u00a0h\u00a0' + m[2] : ''; };
const jjmm = s => String(s).slice(8, 10) + '/' + String(s).slice(5, 7);
const estLundi = s => new Date(s + 'T12:00:00').getDay() === 1;
const nb = n => Number(n).toLocaleString('fr-FR', {maximumFractionDigits: 2});
/* null = rien d'écrit (ou illisible : la phrase de « manque » le dit) */
const num = v => { const t = String(v ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : null; };
const urlDe = p => 'data:' + (p.type || 'image/jpeg') + ';base64,' + p.base64;

const S = () => A.refusEnvoi;
const R = () => A.modules.refus;

let CTX = null, EL = null, E = null, F = null, QUI = '', DU = '';   // DU : le jour de la saisie à l'écran
let AVANT = null;          // la saisie mise de côté pendant une correction
let FAIT = null;           // ce qui vient d'être envoyé
let NOTE = '';             // « Ce que tu avais commencé… »
let VEILLE = null;         // la saisie d'un jour d'avant, pas partie : redit tant qu'on n'a rien touché {qui, jour, texte}
let LIGNES = [], tour = 0, occupe = false, touche = false, changer = false, chargee = false, blocVu = null;
const VUES = {}, OUVERTES = new Set();
let GRATTES = {};

const estKevin = () => /^(kevin|admin)$/.test(((CTX || {}).utilisateur || {}).role || '');
const voit = n => !CTX.voit || CTX.voit(n);
const passe = () => !!F.date && F.date < auj();
const reglages = () => R().reglagesDe(CTX);
const lotDe = code => R().LOTS.find(l => l.code === code);
const lotActif = code => reglages().lots.includes(code);
const coffre = () => ((A.socle && A.socle.ctx && A.socle.ctx('refus')) || CTX).coffre;

/* ---------- brouillon : par personne et par jour ; les photos dans le coffre du téléphone ---------- */
const qui = () => (CTX.demo ? 'demo_' : '') + R().normPrenom((CTX.utilisateur || {}).prenom || '');
const cle = () => 'arvorik_refus_page_' + QUI;
const clePhoto = c => 'rp:' + QUI + ':' + c;
const lire = () => { try { return JSON.parse(localStorage.getItem(cle()) || 'null'); } catch (e) { return null; } };
const vide = f => !f.lundi && !f.motifLundi && !f.date && !f.heure && !f.corrige && f.reste.nord === null && f.reste.sud === null && !f.poids
  && f.jete.nord === null && f.jete.sud === null && !f.etat && !Object.keys(f.lots).length && !Object.keys(f.photos).length;
function garder() {
  if (!F) return;
  const photos = {};
  Object.keys(F.photos).forEach(c => { photos[c] = Object.assign({}, F.photos[c], {base64: undefined}); });
  try {
    if (vide(F)) localStorage.removeItem(cle());
    else localStorage.setItem(cle(), JSON.stringify({jour: auj(), F: Object.assign({}, F, {photos})}));
  } catch (e) {}
}
const garderPhoto = c => coffre().ecrire(clePhoto(c), {base64: F.photos[c].base64, type: F.photos[c].type})
  .catch(() => CTX.bandeau('Le téléphone ne peut pas garder la photo : enregistre avant de fermer l\'appli.', 'w'));
const oublierPhoto = c => { try { coffre().effacer(clePhoto(c)).catch(() => {}); } catch (e) {} };

function neuve() { return S().neuve(new Date(), E); }
/* → le brouillon du jour, sans ses photos (reprises ensuite) ; celui d'un autre jour n'est jamais envoyé */
function reprendreBrouillon() {
  const x = lire(); AVANT = null;
  NOTE = VEILLE && VEILLE.qui === QUI && VEILLE.jour === auj() ? VEILLE.texte : '';
  if (x && x.F && x.jour === auj()) return Object.assign(neuve(), x.F);
  if (x && x.F) {
    const f = x.F, det = [];
    COULOIRS.forEach(([c, n]) => { if (num(f.reste[c]) !== null) det.push('reste au ' + n.toLowerCase() + ' ' + nb(num(f.reste[c])) + ' h'); });
    COULOIRS.forEach(([c, n]) => { if (num(f.jete[c]) > 0) det.push('jeté au ' + n.toLowerCase() + ' ' + nb(num(f.jete[c])) + ' ' + UNITES[f.jete.unite].titre.toLowerCase()); });
    NOTE = 'Ce que tu avais commencé le ' + jjmm(x.jour) + ' n\'est pas parti' + (det.length ? ' (' + det.join(', ') + ')' : '') + '.';
    VEILLE = {qui: QUI, jour: auj(), texte: NOTE};
    try { localStorage.removeItem(cle()); } catch (e) {}
    COTES.forEach(oublierPhoto);
  }
  return neuve();
}
async function reprendrePhotos(f) {
  for (const c of Object.keys(f.photos)) {
    if (f.photos[c].base64) continue;
    let p = null; try { p = await coffre().lire(clePhoto(c)); } catch (e) {}
    if (p && p.base64) f.photos[c].base64 = p.base64; else delete f.photos[c];
  }
}
async function reprendreAncien(f) {
  let vieux = null; try { vieux = await S().ancienBrouillon(CTX); } catch (e) { console.warn('Refus, ancien brouillon :', e); }
  if (!vieux || F !== f || !vide(F)) return;
  F = vieux; NOTE = 'Ce que tu avais commencé est là.' + (F.avis ? ' ' + F.avis : '');
  Object.keys(F.photos).forEach(garderPhoto);
  garder();
}

/* ---------- ce qui part : sur un jour passé ou pour le reste de lundi, seules les vaches ---------- */
function pour() {
  if (F.motifLundi) return Object.assign({}, F, {lots: {}, photos: {}, jete: {nord: null, sud: null, unite: F.jete.unite}});
  return passe() ? Object.assign({}, F, {lots: {}, photos: {}}) : F;
}
const resteDit = f => num(f.reste.nord) !== null && num(f.reste.sud) !== null;
const photosPartent = () => resteDit(F) && !passe() && !F.motifLundi && voit('auge');
function poidsVu() {
  if (!resteDit(F)) return null;
  const p = num(F.poids); if (p !== null) return p;
  return num(F.reste.nord) + num(F.reste.sud) === 0 ? 0 : S().estime(F, E);
}

/* ---------- le squelette ---------- */
const pas = (k, nom, zero) => `<span class="rp-pas"><button type="button" data-pas="${k}" data-s="-1" aria-label="${esc(nom)} : moins">−</button><output data-val="${k}">${zero}</output>`
  + `<button type="button" data-pas="${k}" data-s="1" aria-label="${esc(nom)} : plus">+</button></span>`;
const choix = (k, nom) => `<div class="rp-choix" role="group" aria-label="${esc(nom)} : heures qui restent">${HEURES.map(([v, t]) => `<button type="button" data-h="${k}" data-v="${v}" aria-label="${esc(nom)} : ${t} h" aria-pressed="false">${t}</button>`).join('')}</div>`;
const pourquoi = (k, nom) => `<div class="rp-pourquoi" data-pourquoi="${k}" role="group" aria-label="${esc(nom)} : pourquoi as-tu jeté ?" hidden><span class="rp-petit">Pourquoi ?</span>${
  POURQUOI.map(([v, t]) => `<button type="button" data-etat="${k}" data-v="${v}" aria-pressed="false">${t}</button>`).join('')}</div>`;
const heuresDe = (k, nom, zero) => choix(k, nom) + `<div class="rp-ajuste"><span class="rp-petit">± ½ h</span>${pas(k, nom, zero)}</div>`;

function htmlAutre(code) {
  const l = lotDe(code);
  return `<div class="rp-lot" data-lot="${code}"><h4>${esc(l.nom)}</h4>
    <div class="rp-ajuste"><span>Encore bon</span>${pas('bon-' + code, l.nom + ', encore bon', '—')}</div>
    <label class="rp-champ" data-kgc="${code}" hidden>Kg qui restent, à peu près<input type="text" inputmode="decimal" autocomplete="off" data-kg="${code}"></label>
    <div class="rp-ajuste rp-jete-l"><span>Plus bon, jeté</span>${pas('jete-' + code, l.nom + ', jeté', '0 h')}</div>
    ${pourquoi(code, l.nom)}</div>`;
}
function squelette() {
  const gen = lotActif(GEN), autres = AUTRES.filter(lotActif);
  EL.innerHTML = `<div class="rp-tete"><h2>Refus</h2><span data-quand></span><button type="button" class="rp-lien" data-a="changer">(changer)</button></div>
    <div class="rp-carte rp-date" data-z="date" hidden>
      ${estKevin() ? '<label class="rp-champ">Date<input type="date" data-champ="date"></label>' : ''}
      <label class="rp-champ">Heure<input type="time" data-champ="heure"></label></div>
    <div data-z="messages" aria-live="polite"></div>
    <div data-z="fait" role="status"></div>
    <div data-z="notes"></div>
    <div data-z="lundiq"></div>
    <div class="rp-form">
    <label class="rp-lundi" data-z="lundi" hidden><input type="checkbox" data-champ="lundi"><span>Grand nettoyage du lundi</span></label>
    <section class="rp-bon" aria-label="Encore bon : on repousse au fond">
      <h3>Encore bon : on repousse au fond</h3>
      <h4>Vaches</h4>
      ${COULOIRS.map(([c, n]) => `<div class="rp-couloir"><b>${n}</b>${heuresDe('reste-' + c, 'Vaches ' + n.toLowerCase(), '—')}</div>`).join('')}
      <p class="rp-env" data-env aria-live="polite"></p>
      <label class="rp-champ"><span data-poidst>Pas juste ? Écris le bon poids</span> (kg)<input type="text" inputmode="decimal" autocomplete="off" data-champ="poids"></label>
      ${gen ? `<div data-z="gen-bon" class="rp-gen"><h4>Génisses</h4>${heuresDe('bon-' + GEN, 'Génisses, encore bon', '—')}
        <label class="rp-champ" data-kgc="${GEN}" hidden>Kg qui restent aux génisses, à peu près<input type="text" inputmode="decimal" autocomplete="off" data-kg="${GEN}"></label></div>` : ''}
    </section>
    <section class="rp-jete" data-z="rouge" aria-label="Plus bon : fumière de la métha">
      <h3>Plus bon : fumière de la métha</h3>
      ${voit('auge_jete') ? `<div data-z="vaches-jete"><h4>Vaches</h4>
        ${COULOIRS.map(([c, n]) => `<div class="rp-qte"><b>${n}</b><button type="button" data-pas="jete-${c}" data-s="-1" aria-label="Jeté au ${n.toLowerCase()} : moins">−</button>
          <input type="text" inputmode="decimal" autocomplete="off" data-jete="${c}" aria-label="Quantité jetée au ${n.toLowerCase()}">
          <button type="button" data-pas="jete-${c}" data-s="1" aria-label="Jeté au ${n.toLowerCase()} : plus">+</button></div>`).join('')}
        <div class="rp-unites" role="group" aria-label="Unité">${Object.keys(UNITES).map(u => `<button type="button" data-u="${u}" aria-pressed="false">${UNITES[u].titre}</button>`).join('')}</div>
        ${pourquoi('vaches', 'Vaches')}</div>` : ''}
      ${gen ? `<div data-z="gen-jete" class="rp-gen"><h4>Génisses</h4><div class="rp-ajuste"><span class="rp-petit">en heures</span>${pas('jete-' + GEN, 'Génisses, jeté', '0 h')}</div>${pourquoi(GEN, 'Génisses')}</div>` : ''}
    </section>
    <details class="rp-carte" data-z="photos"><summary>Photos de l'auge <span data-nbph></span></summary><div class="rp-photos"></div><p class="rp-petit" data-photosdit></p></details>
    <section data-place="autres-lots">${autres.length ? `<details class="rp-carte" data-z="autres"><summary>Autres lots (${autres.map(c => esc(lotDe(c).court)).join(', ')})</summary>${autres.map(htmlAutre).join('')}</details>` : ''}</section>
    <p class="rp-du" data-du hidden></p>
    <details class="rp-carte" data-z="gratter"><summary>Gratter l'auge</summary><div data-grattage></div></details>
    ${estKevin() ? `<details class="rp-carte" data-z="kevin"><summary>Kevin : poids du godet et du m³, comment l'appli décide</summary>
      <div class="rp-conv"><div class="rp-unites rp-deux"><button type="button" data-conv="godet" aria-pressed="true">Godet</button><button type="button" data-conv="m3" aria-pressed="false">m³</button></div>
        <p class="rp-petit" data-convactuel></p>
        <label class="rp-champ">Poids (kg)<input type="text" inputmode="decimal" autocomplete="off" data-convc="kg"></label>
        <label class="rp-champ">Depuis quand<input type="date" data-convc="du"></label>
        <label class="rp-champ">Comment tu l'as pesé<input type="text" maxlength="120" data-convc="methode"></label>
        <button type="button" class="rp-b" data-a="peser">Enregistrer le poids</button></div>
      <div class="rf" data-regles></div></details>` : ''}
    <div class="rp-bas"><button type="button" class="rp-env-b" data-a="envoyer">Enregistrer</button><p data-manque aria-live="polite"></p></div>
    </div>`;
  const ph = EL.querySelector('[data-z="photos"]');
  ph.open = new Date().getHours() < 9;
  EL.onclick = clic; EL.oninput = saisie; EL.onchange = change;
}

/* ---------- les valeurs, sans rien reconstruire ---------- */
const q = s => EL.querySelector(s);
const tous = s => EL.querySelectorAll(s);
const ecrire = (el, v) => { if (el && el !== document.activeElement) el.value = v === null || v === undefined ? '' : String(v); };
const montrer = (s, oui) => { const x = q(s); if (x) x.hidden = !oui; };
const texte = (s, t) => { const x = q(s); if (x && x.textContent !== t) x.textContent = t; };
const presse = (el, oui) => el.setAttribute('aria-pressed', String(!!oui));
function valeurDe(k) {
  const [quoi, ou] = k.split('-');
  if (quoi === 'reste') return num(F.reste[ou]);
  return num((F.lots[ou] || {})[quoi]);
}
function consoDe(code) { return reglages().conso[code] || Number(((E.jour || {}).consoH || {})[code]) || null; }

function maj() {
  if (!EL || !EL.isConnected || !F) return;
  const ancien = passe(), lundiq = !!F.motifLundi, date = F.date || auj();
  texte('[data-quand]', ancien ? 'Noté au ' + jjmm(F.date) + (F.heure ? ' à ' + hFr(F.heure) : '') : 'Fait à ' + hFr(F.heure || hm(new Date())));
  montrer('[data-z="date"]', changer);
  const cd = q('[data-champ="date"]'); if (cd) { cd.max = auj(); ecrire(cd, date); }
  ecrire(q('[data-champ="heure"]'), F.heure || (ancien ? '' : hm(new Date())));

  const msgs = [];
  if (CTX.enLigne && !CTX.enLigne()) msgs.push(['w', 'Pas de réseau : ce que tu notes est gardé sur le téléphone et partira tout seul.']);
  else if (chargee && E.erreur && !E.jour && !E.auge) msgs.push(['w', E.erreur]);
  if (NOTE) msgs.push(['i', NOTE]);
  if (F.corrige) msgs.push(['i', 'Tu corriges la saisie de ' + (F.heure ? hFr(F.heure) : 'tout à l\'heure') + '.', 'annuler-corr', 'Ne pas corriger']);
  if (ancien) msgs.push(['i', 'Jour passé : seules les vaches sont notées.']);
  if (lundiq) msgs.push(['i', 'Tu notes ce qui restait lundi ' + jjmm(date) + ' avant la première mélangeuse.', 'annuler-corr', 'Laisser tomber']);
  const hm0 = msgs.map(([c, t, a, lib]) => `<div class="rp-note ${c}">${esc(t)}${a ? ` <button type="button" class="rp-lien" data-a="${a}">${lib}</button>` : ''}</div>`).join('');
  const zm = q('[data-z="messages"]'); if (zm.dataset.h !== hm0) { zm.innerHTML = hm0; zm.dataset.h = hm0; }

  const lo = E.lundiOublie;
  const hq = estKevin() && lo && !lundiq ? `<div class="rp-note w">Lundi, pas de nettoyage noté. Combien restait-il avant la première mélangeuse ?
    <button type="button" class="rp-b" data-a="lundiq">Le noter</button></div>` : '';
  const zq = q('[data-z="lundiq"]'); if (zq.dataset.h !== hq) { zq.innerHTML = hq; zq.dataset.h = hq; }

  montrer('[data-z="lundi"]', !lundiq && (estLundi(date) || F.lundi));
  q('[data-champ="lundi"]').checked = !!F.lundi;

  tous('[data-h]').forEach(b => presse(b, valeurDe(b.dataset.h) === Number(b.dataset.v)));
  tous('[data-val]').forEach(o => {
    const k = o.dataset.val, v = valeurDe(k);
    o.textContent = v === null ? (k.startsWith('jete-') ? '0 h' : '—') : nb(v) + ' h';
  });

  /* le poids : la phrase garde toujours sa place, pour ne pas faire bouger les boutons */
  const kg = poidsVu(), taux = S().estime(Object.assign({}, F, {reste: {nord: 1, sud: 1}}), E);
  texte('[data-env]', !resteDit(F) ? 'Dis ce qui reste au nord et au sud.' : num(F.poids) !== null ? 'Poids noté : ' + nb(kg) + ' kg.'
    : kg !== null ? 'Environ ' + nb(kg) + ' kg en tout.' : !chargee ? 'Chargement…' : 'Poids pas encore connu.');
  texte('[data-poidst]', chargee && taux === null ? 'Écris le poids, à peu près' : 'Pas juste ? Écris le bon poids');
  ecrire(q('[data-champ="poids"]'), F.poids);

  montrer('[data-z="gen-bon"]', !ancien && !lundiq);
  montrer('[data-z="rouge"]', !lundiq && (voit('auge_jete') || (lotActif(GEN) && !ancien)));
  montrer('[data-z="gen-jete"]', !ancien);
  COULOIRS.forEach(([c]) => ecrire(q(`[data-jete="${c}"]`), F.jete[c]));
  tous('[data-u]').forEach(b => presse(b, F.jete.unite === b.dataset.u));
  montrer('[data-pourquoi="vaches"]', COULOIRS.some(([c]) => num(F.jete[c]) > 0));
  tous('[data-etat]').forEach(b => presse(b, (b.dataset.etat === 'vaches' ? F.etat : (F.lots[b.dataset.etat] || {}).etat) === b.dataset.v));
  [GEN, ...AUTRES].forEach(code => {
    const x = F.lots[code] || {};
    montrer(`[data-pourquoi="${code}"]`, num(x.jete) > 0);
    montrer(`[data-kgc="${code}"]`, num(x.kg) !== null || (chargee && num(x.bon) > 0 && !consoDe(code)));
    ecrire(q(`[data-kg="${code}"]`), x.kg);
  });
  montrer('[data-z="autres"]', !ancien && !lundiq);
  montrer('[data-z="photos"]', !ancien && !lundiq && voit('auge'));
  majPhotos();
  majGrattage();
  majKevin();

  const manque = S().manque(pour(), E, CTX), b = q('[data-a="envoyer"]');
  b.textContent = kg !== null ? 'Enregistrer · ' + nb(kg) + ' kg à l\'auge' : 'Enregistrer';
  b.disabled = !!manque || occupe;
  texte('[data-manque]', occupe ? 'Envoi…' : !chargee && manque === 'Écris le poids, à peu près.' ? 'Chargement…' : manque);
}

const reperes = () => { const d = (A.modules.auge && A.modules.auge.REPERES) || [], l = CTX.reglage('refus.auge_reperes', d);
  return COTES.map((c, i) => String((Array.isArray(l) ? l : [])[i] || '').trim() || d[i] || 'Photo ' + c); };
function majPhotos() {
  const z = q('.rp-photos'), noms = reperes(), n = Object.keys(F.photos).length;
  const signe = COTES.map(c => { const p = F.photos[c]; return p && p.base64 ? c + p.prise_a + p.base64.length : ''; }).join('|') + '#' + noms.join('|');
  texte('[data-nbph]', n ? '(' + n + ' sur 4)' : '');
  texte('[data-photosdit]', n && !photosPartent() ? 'Les photos partent avec ce qui reste : dis le nord et le sud.' : '');
  if (z.dataset.s === signe) return;
  z.dataset.s = signe;
  z.innerHTML = COTES.map((c, i) => {
    const p = F.photos[c], img = p && p.base64;
    return `<div class="rp-case${img ? ' ok' : ''}"><button type="button" class="rp-prendre" data-photo="${c}" aria-label="${esc((img ? 'Reprendre la photo : ' : 'Prendre la photo : ') + noms[i])}">
      ${img ? `<img alt="" src="${urlDe(p)}">` : '<span aria-hidden="true">📷</span>'}<b>${esc(noms[i])}</b>${img ? '<small>Prise ✓</small>' : ''}</button>
      <button type="button" class="rp-gal" data-galerie="${c}" aria-label="${esc('Choisir dans la galerie : ' + noms[i])}">Galerie</button></div>`;
  }).join('');
}
function choisirPhoto(c, galerie) {
  const f = F, i = document.createElement('input');
  i.type = 'file'; i.accept = 'image/*'; i.className = 'rp-fichier'; i.hidden = true; if (!galerie) i.setAttribute('capture', 'environment');
  document.querySelectorAll('.rp-fichier').forEach(x => x.remove());
  document.body.appendChild(i);
  i.addEventListener('change', async () => {
    const fichier = i.files && i.files[0]; i.remove(); if (!fichier) return;
    let p; try { p = await CTX.photo(fichier, LARGEUR); } catch (e) { CTX.bandeau(e.message); return; }
    if (!p || F !== f) return;
    const quand = galerie && fichier.lastModified ? new Date(fichier.lastModified) : new Date();
    F.photos[c] = {base64: p.base64, type: p.type || 'image/jpeg', prise_a: iso(quand) + ' ' + hm(quand), galerie, repere: reperes()[c - 1]};
    garderPhoto(c); garder(); maj();
  });
  i.click();
}

/* ---------- grattage ---------- */
function grattes() {
  const out = Object.assign({}, GRATTES);
  try { const a = JSON.parse(localStorage.getItem('arvorik_refus_attente') || 'null'); if (a && a.date === auj()) Object.keys(a.gratt || {}).forEach(k => { out[k] = 'attente'; }); } catch (e) {}
  return out;
}
function majGrattage() {
  const s = reglages(), J = (E.jour || {}).lots || {}, faits = grattes(), du = [];
  const l = s.lots.filter(lotDe).map(code => {
    const g = (J[code] || {}).grattage, fait = faits[code];
    const e = R().etatGrattage(fait ? 0 : g ? g.jours : null, g ? g.sur7 : 0, s);
    if (!fait && s.lotsGrattage.includes(code) && e.niveau === 'consigne') du.push(lotDe(code).court);
    const dit = fait ? 'Gratté aujourd\'hui' + (fait === 'attente' ? ' (gardé sur le téléphone, pas encore parti)' : '') + '.' : e.texte;
    return `<div class="rp-ligne"><div><b>${esc(lotDe(code).court)}</b><small>${esc(chargee ? dit : 'Chargement…')}</small></div>
      <button type="button" class="rp-b" data-gratte="${code}" aria-label="${esc('Grattée : ' + lotDe(code).court)}">Grattée</button></div>`;
  }).join('');
  const z = q('[data-grattage]'); if (z.dataset.h !== l) { z.innerHTML = l; z.dataset.h = l; }
  montrer('[data-du]', du.length > 0);
  texte('[data-du]', du.length ? 'Auge à gratter aujourd\'hui : ' + du.join(', ') + '.' : '');
}
async function gratter(code, b) {
  b.disabled = true;
  const x = {_ecriture: true, lot: code, heure: hm(new Date())};
  try {
    const rep = await CTX.api('refus.grattage', x);
    R().noterReponse('grattage', x, rep);
    GRATTES[code] = rep && rep.enAttente ? 'attente' : 'parti';
  } catch (e) { CTX.bandeau(e.message); b.disabled = false; }
  maj();
}

/* ---------- Kevin ---------- */
let CONV = 'godet';
function majKevin() {
  const z = q('[data-z="kevin"]'); if (!z) return;
  const l = (E.conversions || []).filter(c => c.unite === CONV).sort((a, b) => String(a.du).localeCompare(String(b.du))), x = l[l.length - 1];
  texte('[data-convactuel]', x ? 'Aujourd\'hui : ' + nb(x.kg_par_unite) + ' kg, depuis le ' + jjmm(x.du) + '.' : chargee ? 'Pas encore pesé.' : 'Chargement…');
  const du = q('[data-convc="du"]'); if (!du.value && du !== document.activeElement) du.value = auj();
  if (!chargee) return;
  const h = R().reglesHtml(CTX, E.jour), r = q('[data-regles]'); if (r.dataset.h !== h) { r.innerHTML = h; r.dataset.h = h; }
}
async function peser(b) {
  const kg = num(q('[data-convc="kg"]').value), du = q('[data-convc="du"]').value || auj();
  if (!(kg > 0)) return CTX.bandeau('Mets le poids en kg.', 'w');
  b.disabled = true;
  const id = 'Q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    const r = await CTX.api('auge.conversion', {_ecriture: true, _file: true, _id: id, id, unite: CONV, kgParUnite: kg, du, methode: q('[data-convc="methode"]').value.trim()});
    /* passée par la file : la réponse de la base n'arrive pas ici, on montre le poids qu'on vient d'écrire */
    E.conversions = (r && r.conversions) || (E.conversions || []).concat({id, unite: CONV, kg_par_unite: kg, du});
    q('[data-convc="kg"]').value = ''; q('[data-convc="methode"]').value = '';
    const coupe = r && r.enAttente && CTX.enLigne && !CTX.enLigne();
    CTX.bandeau(coupe ? 'Poids gardé sur le téléphone, pas encore parti.' : 'Poids noté.', coupe ? 'w' : 'o');
  } catch (e) { CTX.bandeau('Pas enregistré : ' + e.message); }
  b.disabled = false; maj();
}

/* ---------- « Noté aujourd'hui » ---------- */
/* ce qui arrive en retard ne déplace pas un bouton sous le doigt */
function sansBouger(fn) {
  const a = EL && EL.isConnected && q('.rp-form'); if (!a) return fn();
  const t = a.getBoundingClientRect().top;
  fn();
  const d = a.getBoundingClientRect().top - t;
  if (d && (touche || window.scrollY > 0)) window.scrollBy(0, d);
}
async function majLignes() {
  const n = ++tour, el = EL;
  let l; try { l = await S().lignes(E, CTX); } catch (e) { console.warn('Refus, lignes :', e); return; }
  if (n !== tour || el !== EL || !EL.isConnected) return;
  LIGNES = l;
  if (FAIT) {
    const x = l.find(y => y.cle === FAIT.id);
    if (x) { FAIT.texte = x.texte; FAIT.attente = x.etat === 'attente'; FAIT.refus = x.etat === 'refuse' ? x.erreur : ''; }
  }
  sansBouger(() => { dessinerLignes(); dessinerFait(); });
}
function htmlLigne(x) {
  const etat = x.etat === 'attente' ? '<p class="rp-etat w">Gardé sur le téléphone, pas encore parti.</p>'
    : x.etat === 'refuse' ? `<p class="rp-etat b">À corriger : ${esc(x.erreur)}</p>` : '';
  const a = x.auge6h, k = estKevin() && a;
  const photos = k ? (a.photos || []).filter(p => p.id) : [];
  return `<li data-cle="${esc(x.cle)}"><div class="rp-l"><span>${x.date === auj() ? '' : 'le ' + esc(jjmm(x.date)) + ' · '}${esc(hFr(x.heure))} · <b>${esc(x.qui)}</b> · ${esc(x.texte)}${
      x.photos ? ' · ' + x.photos + ' photo' + (x.photos > 1 ? 's' : '') : ''}${x.vu ? ' · vu à ' + esc(hFr(x.vu)) : ''}</span>
    ${x.peutCorriger ? '<button type="button" class="rp-b" data-a="corriger">Corriger</button>' : ''}</div>${etat}
    ${k ? `<div class="rp-kev">${photos.length ? '<button type="button" class="rp-b" data-a="voir">Voir les photos</button>' : ''}${x.vu ? '' : '<button type="button" class="rp-b" data-a="vu">Vu</button>'}</div>
      ${OUVERTES.has(x.cle) ? `<div class="rp-vues">${photos.map(p => VUES[p.id] ? `<figure><img alt="Photo de l'auge" src="${VUES[p.id]}"><figcaption>${esc(p.repere || '')}</figcaption></figure>` : `<span class="rp-petit">${VUES[p.id] === '' ? 'Photo pas lue' : 'Photo…'}</span>`).join('')}</div>` : ''}` : ''}</li>`;
}
function dessinerLignes() {
  const z = q('[data-z="notes"]');
  const h = LIGNES.length ? `<div class="rp-carte rp-notes"><h3>Noté aujourd'hui</h3><ul>${LIGNES.map(htmlLigne).join('')}</ul></div>` : '';
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
function dessinerFait() {
  const z = q('[data-z="fait"]');
  let h = '';
  if (FAIT) {
    const c = FAIT.consigne, autres = Object.keys(FAIT.lots || {}).filter(k => k !== 'VL_BREHAND');
    h = `<div class="rp-fait"><b>C'est noté${FAIT.texte ? ' : ' + esc(FAIT.texte) : ''}.</b>
      ${FAIT.refus ? `<p class="rp-etat b">À corriger : ${esc(FAIT.refus)}</p>` : FAIT.attente ? '<p class="rp-etat w">Gardé sur le téléphone, pas encore parti.</p>' : ''}
      ${c ? `<div class="rp-consigne ${esc(c.couleur)}"><b>${esc(c.consigne)}</b><p>${esc(c.detail)}</p></div>` : ''}
      ${autres.map(k => `<div class="rp-consigne ${esc(FAIT.lots[k].couleur)}"><b>${esc(lotDe(k).court)} : ${esc(FAIT.lots[k].consigne)}</b><p>${esc(FAIT.lots[k].detail)}</p></div>`).join('')}
      ${FAIT.fin ? `<p class="rp-fin">Il reste de la ration jusqu'à ${esc(hFr(FAIT.fin))}</p>` : ''}
      ${voit('melangeuse') ? '<button type="button" class="rp-voir" data-a="melangeuse">Voir la mélangeuse</button>' : ''}</div>`;
  }
  if (z.dataset.h !== h) { z.innerHTML = h; z.dataset.h = h; }
}
async function voirPhotos(x) {
  OUVERTES.add(x.cle); sansBouger(dessinerLignes);
  for (const p of (x.auge6h.photos || []).filter(y => y.id)) {
    if (VUES[p.id]) continue;
    try { const r = await CTX.api('refus.photo', {id: p.id}); VUES[p.id] = r && r.base64 ? urlDe(r) : ''; } catch (e) { VUES[p.id] = ''; }
    if (!EL || !EL.isConnected) return;
    sansBouger(dessinerLignes);
  }
}
async function noterVu(x, b) {
  b.disabled = true;
  try {
    const id = x.auge6h.id, r = await CTX.api('refus.auge_vue', {_ecriture: true, _id: 'vu-' + id, id});
    x.vu = x.auge6h.vu_a = (r && r.vu_a) || hm(new Date());
    if (r && r.enAttente) CTX.bandeau('« Vu » est gardé sur le téléphone, pas encore parti.', 'w');
    dessinerLignes();
  } catch (e) { CTX.bandeau(e.message); b.disabled = false; }
}

/* ---------- les gestes ---------- */
function lot(code) { return F.lots[code] = F.lots[code] || {bon: null, jete: null, etat: '', kg: ''}; }
function ranger(code) {
  const x = F.lots[code]; if (!x) return;
  if (!(num(x.jete) > 0)) x.etat = '';
  if (num(x.bon) === null && num(x.jete) === null && !x.kg) delete F.lots[code];
}
/* des heures changées : le poids écrit à la main ne vaut plus (seulement quand l'appli sait en estimer un autre) */
function poidsPerime() { if (F.poids && S().estime(Object.assign({}, F, {reste: {nord: 1, sud: 1}}), E) !== null) F.poids = ''; }
function poser(k, v) {
  const [quoi, ou] = k.split('-');
  if (quoi === 'reste') { F.reste[ou] = v; poidsPerime(); }
  else { lot(ou)[quoi] = v; ranger(ou); }
}
function bouger(k, sens) {
  const [quoi, ou] = k.split('-');
  if (quoi === 'jete' && (ou === 'nord' || ou === 'sud')) {
    const v = Math.max(0, (num(F.jete[ou]) || 0) + sens * UNITES[F.jete.unite].pas);
    F.jete[ou] = v > 0 ? v : null;
    return videEtat();
  }
  const v = valeurDe(k);
  let n = v === null ? (sens > 0 ? 0.5 : quoi === 'jete' ? null : 0) : Math.min(48, Math.max(0, v + sens * 0.5));
  if (quoi === 'jete' && !n) n = null;
  poser(k, n);
}
function videEtat() { if (!COULOIRS.some(([c]) => num(F.jete[c]) > 0)) F.etat = ''; }
const change1 = () => { NOTE = ''; VEILLE = null; garder(); maj(); };

function clic(ev) {
  const b = ev.target.closest('button'); if (!b || b.disabled || !EL.contains(b)) return;
  touche = true;
  const d = b.dataset;
  if (d.h) poser(d.h, Number(d.v));
  else if (d.pas) bouger(d.pas, Number(d.s));
  else if (d.u) { if (F.jete.unite === d.u) return; F.jete = {nord: null, sud: null, unite: d.u}; F.etat = ''; }
  else if (d.etat) { if (d.etat === 'vaches') F.etat = d.v; else lot(d.etat).etat = d.v; }
  else if (d.photo) return choisirPhoto(d.photo, false);
  else if (d.galerie) return choisirPhoto(d.galerie, true);
  else if (d.gratte) return gratter(d.gratte, b);
  else if (d.conv) { CONV = d.conv; tous('[data-conv]').forEach(x => presse(x, x.dataset.conv === CONV)); return majKevin(); }
  else if (d.a === 'changer') { changer = !changer; return maj(); }
  else if (d.a === 'envoyer') return envoyer();
  else if (d.a === 'peser') return peser(b);
  else if (d.a === 'melangeuse') return CTX.aller('melangeuse', {page: 'avant', t: Date.now()});
  else if (d.a === 'annuler-corr') { F = AVANT || neuve(); AVANT = null; changer = false; }
  else if (d.a === 'lundiq') {
    const lo = E.lundiOublie; if (!lo) return;
    AVANT = F; F = neuve(); F.motifLundi = true; F.date = lo.date < auj() ? lo.date : ''; F.heure = lo.heure;
  } else if (d.a === 'corriger' || d.a === 'voir' || d.a === 'vu') {
    const x = LIGNES.find(y => y.cle === b.closest('[data-cle]').dataset.cle); if (!x) return;
    if (d.a === 'voir') return voirPhotos(x);
    if (d.a === 'vu') return noterVu(x, b);
    if (!F.corrige) AVANT = F;
    F = Object.assign(neuve(), JSON.parse(JSON.stringify(x.F)), {photos: {}}); FAIT = null; NOTE = F.avis || ''; VEILLE = null;
    COTES.forEach(oublierPhoto); garder(); dessinerFait(); maj();
    const f = q('.rp-form'); if (f) f.scrollIntoView({block: 'start'});
    return;
  } else return;
  change1();
}
/* pendant qu'on écrit, seul le reste de la page se met à jour */
function saisie(ev) {
  const t = ev.target, d = t.dataset; touche = true;
  const v = t.value.trim();
  if (d.champ === 'poids') F.poids = v;
  else if (d.jete) { F.jete[d.jete] = v === '' ? null : v; videEtat(); }
  else if (d.kg) { lot(d.kg).kg = v; ranger(d.kg); }
  else return;
  change1();
}
function change(ev) {
  const t = ev.target, c = t.dataset.champ;
  if (c === 'lundi') F.lundi = t.checked;
  else if (c === 'date') { F.date = t.value && t.value < auj() ? t.value : ''; F.heure = ''; if (!estLundi(F.date || auj())) F.lundi = false; }
  else if (c === 'heure') F.heure = t.value;
  else return;
  touche = true; change1();
}

async function envoyer() {
  if (occupe || S().manque(pour(), E, CTX)) return;
  occupe = true; maj();
  const envoi = pour(), parties = photosPartent(), f = F;
  try {
    const r = await S().envoyer(envoi, E, CTX);
    const gardees = parties ? {} : f.photos;
    if (parties) COTES.forEach(oublierPhoto);
    F = neuve(); F.photos = gardees; AVANT = null; changer = false;
    FAIT = {id: envoi.id, texte: '', consigne: r.consigne, fin: r.fin, lots: r.lots, attente: r.attente, refus: ''};
    NOTE = Object.keys(gardees).length ? 'Tes photos ne sont pas parties. Elles sont encore là : elles partiront avec ce qui reste.' : '';
    garder();
    occupe = false;
    if (EL && EL.isConnected) { dessinerFait(); maj(); window.scrollTo(0, 0); touche = false; }
    await majLignes();
    relire();
  } catch (e) {
    occupe = false; CTX.bandeau('Pas enregistré : ' + e.message, 'w'); maj();
  }
}

/* ---------- lecture ---------- */
async function relire() {
  const el = EL, ctx = CTX;
  const x = await S().charger(ctx);
  if (el !== EL) return;
  /* en attendant l'auge, on garde ce qu'on savait déjà */
  if (chargee) { x.auge = x.auge || E.auge; x.conversions = x.conversions.length ? x.conversions : E.conversions; x.taux = x.taux || E.taux; }
  E = x; chargee = true; sansBouger(maj);
  await majLignes();
  await x.suite;
  if (el !== EL) return;
  sansBouger(maj);
  await majLignes();
}
/* un lien vers l'ancien écran : ouvert au bon endroit, une seule fois */
function suivreBloc(ctx) {
  const p = ctx.params || {};
  if (ctx.redessin || !p.bloc || blocVu === p.t) return;
  blocVu = p.t;
  if (p.bloc === 'auge') { const d = q('[data-z="photos"]'); d.open = true; d.scrollIntoView({block: 'start'}); }
  else { const z = q(p.bloc === 'auge_jete' ? '[data-z="rouge"]' : '[data-z="lundi"]'); if (z && !z.hidden) z.scrollIntoView({block: 'center'}); }
}

async function rendre(el, ctx) {
  const ouvertes = EL && ctx.redessin ? [...EL.querySelectorAll('details[data-z]')].map(d => [d.dataset.z, d.open]) : [];
  CTX = ctx; EL = el; el.classList.add('rp');
  const moi = qui();
  const autre = !F || moi !== QUI || DU !== auj();
  if (!ctx.redessin) { FAIT = null; changer = false; touche = false; }
  if (!ctx.redessin || autre || !E) {
    if (!E || moi !== QUI) { E = {jour: null, auge: null, taux: null, conversions: [], lundiOublie: null, erreur: ''}; chargee = false; LIGNES = []; GRATTES = {}; OUVERTES.clear(); }
    QUI = moi; F = reprendreBrouillon(); DU = auj();
  }
  const f = F;
  squelette();
  ouvertes.forEach(([z, o]) => { const d = q(`details[data-z="${z}"]`); if (d) d.open = o; });
  maj(); dessinerFait(); dessinerLignes();
  suivreBloc(ctx);
  const brouillon = !!lire();
  reprendrePhotos(f).then(() => { if (F === f) maj(); });
  await Promise.all([relire(), brouillon || !vide(f) ? null : reprendreAncien(f).then(() => { if (EL === el) sansBouger(maj); })]);
}

if (typeof document !== 'undefined' && document.addEventListener) {
  ['arvorik:envoye', 'arvorik:refuse', 'arvorik:reessai', 'arvorik:abandon'].forEach(n => document.addEventListener(n, ev => {
    if (EL && EL.isConnected && /^(refus|auge)\./.test((ev.detail || {}).action || '')) majLignes();
  }));
  ['online', 'offline'].forEach(n => window.addEventListener(n, () => { if (EL && EL.isConnected) sansBouger(maj); }));
}

A.refusPage = {rendre};
})();
