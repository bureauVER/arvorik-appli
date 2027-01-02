/* Module « Nettoyage du lundi » (refonte rations, lot 1) – Ferme d'Arvorik.
   Un seul écran : l'heure du nettoyage, ce qui a été jeté au nord et au sud, ce qui reste après (en heures, par couloir), puis le poids
   total estimé que la personne confirme (« C'est juste ») ou remplace, et « Enregistrer ».
   - Les kilos viennent du serveur (auge.etat : « 1 h de ration = … kg » et poids du godet / du m³). Aucun chiffre de la ferme ici.
     Chaque couloir compte pour la moitié du troupeau. Poids pas connu : les heures sont enregistrées, « kilos à préciser ».
   - Envoi par la file du socle (auge.nettoyage, une seule saisie) : sans réseau, tout est gardé et part tout seul.
   - Brouillon sur le téléphone : la page peut se fermer au milieu.
   - Kevin seul : la question du lundi sans nettoyage (auge.evenement, motif « lundi ») et « Une autre date » (un lundi passé). */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

const COULOIRS = [['nord', 'Nord'], ['sud', 'Sud']];
const UNITES = {godet: {titre: 'Godets', pas: 1, max: 100, mot: n => n > 1 ? 'godets' : 'godet'}, m3: {titre: 'm³', pas: 0.5, max: 100, mot: () => 'm³'},
  heure: {titre: 'Heures', pas: 0.5, max: 48, mot: () => 'h'}, kg: {titre: 'kg', pas: 50, max: 50000, mot: () => 'kg'}};
const CLE = 'arvorik_auge_lundi';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const auj = () => iso(new Date());
const plusJours = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const estLundi = s => new Date(s + 'T12:00:00').getDay() === 1;
const lundiDe = s => plusJours(s, -((new Date(s + 'T12:00:00').getDay() + 6) % 7));
const maintenant = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const hFr = s => { const m = /(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) + '\u00a0h\u00a0' + m[2] : ''; };
const jjmm = s => String(s).slice(8, 10) + '/' + String(s).slice(5, 7);
const nb = n => Number(n).toLocaleString('fr-FR', {maximumFractionDigits: 2});
/* 5 kg à partir de 100 kg, 0,5 kg en dessous */
const arrondi = kg => kg >= 100 ? Math.floor(kg / 5 + 0.5) * 5 : Math.floor(kg * 2 + 0.5) / 2;
const nombre = v => { const s = String(v ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
const numero = () => 'N' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const nomme = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let CTX = null, EL = null, JOUR = null, erreurLecture = '', MEM = null, forcer = false, avis = '', occupe = false, vientDe = '';   // vientDe : le résumé de ce qui vient d'être enregistré reste à l'écran
const contexte = () => CTX || (A.socle && A.socle.ctx && A.socle.ctx('auge_lundi'));
const moi = () => ((contexte() || {}).utilisateur || {}).prenom || '';
const estKevin = () => /^(kevin|admin)$/.test(((contexte() || {}).utilisateur || {}).role || '');
const peutDater = () => estKevin() && !(JOUR && JOUR.droits && JOUR.droits.passe === false);

/* ---------- gardé sur le téléphone, par personne : {br: brouillon, kr: question du lundi, dernier: dernier envoi} ---------- */
function mem() {
  const cle = CLE + '_' + nomme(moi());
  if (MEM && MEM.cle === cle) return MEM.v;
  let v = null; try { v = JSON.parse(localStorage.getItem(cle) || 'null'); } catch (e) {}
  MEM = {cle, v: v && typeof v === 'object' ? v : {}};
  return MEM.v;
}
function garder() { mem(); if (!moi()) return; try { localStorage.setItem(MEM.cle, JSON.stringify(MEM.v)); } catch (e) {} }

/* un autre jour que le lundi, Kevin note d'abord le lundi passé : jamais un nettoyage rangé au mardi sans le vouloir */
const neuf = () => ({id: numero(), jour: auj(), date: estLundi(auj()) || !estKevin() ? '' : lundiDe(auj()), autre: !estLundi(auj()) && estKevin(), heure: '', jete: {nord: {valeur: '', unite: 'godet'}, sud: {valeur: '', unite: 'godet'}}, resteH: {nord: null, sud: null}, pk: null});
const commence = b => !!(b.heure || b.pk || COULOIRS.some(([c]) => b.jete[c].valeur !== '' || b.resteH[c] !== null));
function brouillon() {
  const m = mem();
  if (m.br && m.br.jour !== auj() && !commence(m.br)) m.br = null;
  if (m.br && m.br.jour !== auj() && !m.br.date) {
    /* commencé un autre jour et jamais enregistré : Kevin peut le garder à sa date ; les autres ne notent pas le passé */
    if (estKevin() && estLundi(m.br.jour)) { m.br.date = m.br.jour; m.br.autre = true; }
    else { avis = `Ce que tu avais commencé le ${jjmm(m.br.jour)} n'a pas été enregistré (${resume(m.br)}). Demande à Kevin de le noter.`; m.br = null; }
  }
  if (!m.br) m.br = neuf();
  reprendreAuges(m.br);
  return m.br;
}
/* ce que la page Refus sait déjà de ce matin (nord et sud notés auge par auge) : repris, pour ne rien compter deux fois */
function reprendreAuges(b) {
  const x = (A.modules.auge_lundi || {}).depuisRefus;
  if (!x || b.date || b.autre || commence(b)) return;
  ['nord', 'sud'].forEach(c => { b.resteH[c] = x.reste[c]; if (x.jete[c]) b.jete[c].valeur = '0'; });
}
const dateVisee = b => b.date || auj();
/* la première chose notée fixe l'heure proposée (« maintenant ») */
function toucheBrouillon() { const b = brouillon(); if (!b.heure && !b.date) b.heure = maintenant(); return b; }

/* ---------- kilos : seulement avec ce que le serveur rend ---------- */
const taux = () => { const k = JOUR && JOUR.tauxHeure ? Number(JOUR.tauxHeure.kg) : 0; return k > 0 ? k : null; };
function parUnite(unite, date) {
  let avant = null, apres = null;
  ((JOUR && JOUR.conversions) || []).forEach(c => {
    if (c.unite !== unite || !(Number(c.kg_par_unite) > 0)) return;
    if (c.du <= date) { if (!avant || c.du >= avant.du) avant = c; } else if (!apres || c.du <= apres.du) apres = c;
  });
  const x = avant || apres; return x ? Number(x.kg_par_unite) : null;
}
/* kg d'une quantité jetée dans un couloir ; null = à préciser */
function kgJete(j, date) {
  const v = nombre(j.valeur); if (v === null) return null;
  if (v === 0) return 0;
  if (j.unite === 'kg') return v;
  if (j.unite === 'heure') return taux() === null ? null : v * taux() / 2;
  const k = parUnite(j.unite, date); return k === null ? null : v * k;
}
/* chaque couloir = la moitié du troupeau */
const estime = r => (r.nord === null || r.sud === null || taux() === null) ? null : arrondi((r.nord + r.sud) / 2 * taux());
/* le poids que la personne a confirmé, ou null. « C'est juste » ne vaut plus si l'estimation a changé. */
function confirme(f) {
  const p = f.pk; if (!p) return null;
  if (p.mode === 'juste') return p.kg === estime(f.resteH) ? p.kg : null;
  const v = nombre(p.texte); return v !== null && v <= 50000 ? v : null;
}

/* ---------- phrases ---------- */
function direJete(j) {
  const v = nombre(j.valeur);
  return v === null ? '?' : v === 0 ? 'rien' : `${nb(v)} ${UNITES[j.unite].mot(v)}`;
}
function resume(b) {
  const h = v => v === null ? '?' : `${nb(v)} h`, kg = confirme(b);
  return `nettoyage du ${jjmm(b.date || b.jour)}${b.heure ? ' à ' + hFr(b.heure) : ''} : jeté nord ${direJete(b.jete.nord)}, sud ${direJete(b.jete.sud)} ; reste ${kg === null ? '' : 'environ ' + nb(kg) + ' kg, '}${h(b.resteH.nord)} au nord et ${h(b.resteH.sud)} au sud`;
}
const aPreciser = b => confirme(b) === null || COULOIRS.some(([c]) => kgJete(b.jete[c], dateVisee(b)) === null);

/* ---------- lecture ---------- */
async function charger(ctx, frais) {
  brancher();
  try { JOUR = await ctx.api('auge.etat', frais ? {jours: 35, _frais: Date.now()} : {jours: 35}); erreurLecture = ''; accorder(); }
  catch (e) { erreurLecture = ctx.actionAbsente && ctx.actionAbsente(e) ? 'Le serveur n\'est pas encore à jour : ta saisie reste sur le téléphone et partira toute seule après.' : e.message; }
  await suivreAttente(ctx);
}
/* ce qui attendait est-il parti ? (l'appli a pu être fermée entre-temps) */
async function suivreAttente(ctx) {
  const m = mem(), l = [m.dernier, m.kr].filter(x => x && x.statut && x.statut !== 'parti');
  if (!l.length || !ctx.saisiesGardees) return;
  const file = {}; (await ctx.saisiesGardees()).forEach(x => { file[x._id] = x; });
  l.forEach(x => {
    const restes = x.ids.map(id => file[id]).filter(Boolean), refus = restes.find(s => s.refus);
    x.statut = refus ? 'refuse' : restes.length ? 'attente' : 'parti';
    x.erreur = refus ? refus.refus : '';
  });
  garder();
}
/* ma dernière saisie et la base : vue dans la base, on retient « rev » ; absente d'une lecture plus récente, elle a été annulée : on l'oublie */
function accorder() {
  const m = mem(), d = m.dernier, rev = Number((JOUR || {}).rev) || 0; if (!d || !rev || d.date < plusJours(auj(), -13)) return;
  if ((JOUR.evenements || []).some(x => x.id === d.ids[0])) d.vu = Math.max(d.vu || 0, rev);
  else if (d.vu && rev > d.vu) m.dernier = null;
  garder();
}
/* le nettoyage déjà noté à cette date : la base d'abord ; sinon mon envoi pas encore arrivé */
function fait(date) {
  const e = ((JOUR && JOUR.evenements) || []).filter(x => x.type === 'nettoyage' && x.date === date && !x.annule_le).pop();
  const d = mem().dernier;
  if (d && d.date === date && d.statut === 'refuse') return {heure: d.heure, refuse: true, mien: d};
  if (e) return {heure: e.heure, auteur: e.auteur, mien: d && d.date === date && d.ids[0] === e.id ? d : null};
  if (d && d.date === date) return {heure: d.heure, attente: d.statut !== 'parti', mien: d};
  return null;
}
const lundiEnCours = () => { const l = JOUR && JOUR.lundi; return l && l.date === lundiDe(auj()) ? l : null; };
function questionLundi() {
  const l = lundiEnCours(), k = mem().kr;
  const enRoute = k && l && k.date === l.date && (k.statut === 'attente' || (k.statut === 'parti' && (erreurLecture || !navigator.onLine)));
  if (!estKevin() || !l || !l.demanderReste || enRoute) return null;
  /* le lundi avant la première mélangeuse, la question n'a pas encore de sens */
  if (l.date === auj() && !(l.borne && l.borne.source === 'melangeuse')) return null;
  return l;
}
function carteLundi() {
  const l = questionLundi(); if (!l) return null;
  const m = mem();
  if (!m.kr || m.kr.date !== l.date || (m.kr.statut === 'parti')) m.kr = {id: numero(), date: l.date, resteH: {nord: null, sud: null}, pk: null};
  return m.kr;
}

/* ---------- écran ---------- */
async function rendre(el, ctx) {
  CTX = ctx; EL = el; el.classList.add('al'); if (!ctx.redessin) { forcer = false; vientDe = ''; }
  dessiner();
  await charger(ctx);
  dessiner();
}
const redessiner = () => { if (EL && EL.isConnected) dessiner(); };

function htmlReste(f, q) {
  return COULOIRS.map(([c, nom]) => {
    const v = f.resteH[c];
    return `<div class="al-heures"><b>${nom}</b><button type="button" data-h="${q}:${c}:-1" aria-label="${nom} : une demi-heure de moins">−</button>
      <output data-reste="${q}:${c}">${v === null ? '—' : nb(v) + ' h'}</output><button type="button" data-h="${q}:${c}:1" aria-label="${nom} : une demi-heure de plus">+</button></div>`;
  }).join('');
}
function htmlPoids(f, q) {
  const e = estime(f.resteH), kg = confirme(f);
  if (f.resteH.nord === null || f.resteH.sud === null) return '<p class="mut">Dis ce qui reste au nord et au sud (0 s\'il ne reste rien).</p>';
  if (!JOUR && !erreurLecture) return '<p class="mut">Chargement…</p>';
  const texte = f.pk && f.pk.mode === 'tape' ? f.pk.texte : '';
  const champ = titre => `<label class="al-champ">${titre}<input type="text" inputmode="decimal" autocomplete="off" data-poids="${q}" value="${esc(texte)}"></label>`;
  if (e === null) return `<p><b>Kilos à préciser</b> : le poids d'une heure de ration n'est pas connu. Les heures seront enregistrées.</p>${champ('Si tu connais le poids, écris-le (kg)')}<p class="al-ok" data-dit="${q}">${kg === null ? '' : 'Poids noté : ' + nb(kg) + ' kg.'}</p>`;
  return `<p class="al-env">Il reste environ <b>${nb(e)} kg</b> en tout</p>
    <button type="button" class="al-juste" data-juste="${q}" aria-pressed="${!!f.pk && f.pk.mode === 'juste' && kg !== null}">C'est juste</button>
    ${champ('Ou écris le bon poids (kg)')}<p class="al-ok" data-dit="${q}">${kg === null ? '' : 'Poids noté : ' + nb(kg) + ' kg.'}</p>`;
}
function htmlKg(b, c) {
  const j = b.jete[c], v = nombre(j.valeur);
  if (j.valeur === '') return '';
  if (v === null || v > UNITES[j.unite].max) return `<span class="al-faux">Écris un nombre (${nb(UNITES[j.unite].max)} au plus).</span>`;
  if (v === 0) return 'Rien jeté';
  const kg = kgJete(j, dateVisee(b));
  if (kg !== null) return j.unite === 'kg' ? '' : `Environ ${nb(arrondi(kg))} kg`;
  return j.unite === 'godet' ? 'Poids du godet pas encore connu : c\'est noté, les kilos viendront.' : 'Kilos à préciser.';
}
/* ce qui empêche d'enregistrer, en une phrase ; '' = prêt */
function manque(b) {
  if (!JOUR && !erreurLecture) return 'Chargement…';
  if (b.autre) {
    if (!b.date) return 'Choisis la date du lundi.';
    if (!estLundi(b.date) || b.date >= auj()) return 'Choisis un lundi passé.';
    if (!b.heure) return 'Donne l\'heure du nettoyage.';
  }
  else if (b.heure > maintenant()) return 'Cette heure n\'est pas encore passée.';
  for (const [c, nom] of COULOIRS) {
    const v = nombre(b.jete[c].valeur);
    if (b.jete[c].valeur === '') return `Jeté au ${nom.toLowerCase()} : une quantité, ou « Rien ».`;
    if (v === null || v > UNITES[b.jete[c].unite].max) return `Jeté au ${nom.toLowerCase()} : le nombre n'est pas bon.`;
  }
  if (b.resteH.nord === null || b.resteH.sud === null) return 'Dis ce qui reste au nord et au sud.';
  if (b.pk && b.pk.mode === 'tape' && b.pk.texte !== '' && confirme(b) === null) return 'Le poids écrit n\'est pas un nombre.';
  if (estime(b.resteH) !== null && confirme(b) === null) return 'Touche « C\'est juste », ou écris le bon poids.';
  return '';
}

function htmlFait(f, date) {
  const d = f.mien;
  let etat, cl = 'vert';
  if (f.refuse) { etat = `À corriger : ${esc(d.erreur)} Rien n'est perdu.`; cl = 'rouge'; }
  else if (f.attente) { etat = navigator.onLine ? 'Gardé sur le téléphone, envoi en cours.' : 'Pas de réseau : gardé sur le téléphone, ça partira tout seul.'; cl = 'orange'; }
  else etat = d ? 'Enregistré et envoyé.' : 'Déjà enregistré.';
  return `<div class="al-note ${cl}" role="status" data-etat="${f.refuse ? 'refuse' : f.attente ? 'attente' : 'parti'}"><b>${etat}</b>
    <p>${d ? esc(d.phrase) : `Nettoyage du ${esc(jjmm(date))} à ${hFr(f.heure)}${f.auteur ? ', noté par ' + esc(f.auteur) : ''}.`}</p></div>
    ${f.refuse ? '<button type="button" class="al-gros" data-a="reprendre">Reprendre pour corriger</button>'
      : `${f.attente ? '' : '<p class="mut">Une erreur ? Annule-le dans « Refus jetés », puis note-le à nouveau ici.</p>'}<button type="button" class="al-lien" data-a="forcer">Noter quand même un autre nettoyage</button>`}`;
}
function htmlForm(b) {
  const date = dateVisee(b);
  const jete = COULOIRS.map(([c, nom]) => {
    const j = b.jete[c];
    return `<div class="al-couloir" role="group" aria-label="Jeté au ${nom.toLowerCase()}"><h4>${nom}</h4>
      <div class="al-qte"><button type="button" data-p="${c}:-1" aria-label="${nom} : moins">−</button>
        <input type="text" inputmode="decimal" autocomplete="off" aria-label="Quantité jetée au ${nom.toLowerCase()}" data-jete="${c}" value="${esc(j.valeur)}">
        <button type="button" data-p="${c}:1" aria-label="${nom} : plus">+</button><button type="button" class="al-rien" data-rien="${c}" aria-pressed="${nombre(j.valeur) === 0}">Rien</button></div>
      <div class="al-unites">${Object.keys(UNITES).map(u => `<button type="button" data-u="${c}:${u}" aria-pressed="${j.unite === u}">${UNITES[u].titre}</button>`).join('')}</div>
      <p class="al-kg" data-kg="${c}">${htmlKg(b, c)}</p></div>`;
  }).join('');
  const m = manque(b);
  return `<div class="al-carte">
      ${b.autre || estLundi(auj()) ? '' : `<p class="al-faux">Aujourd'hui, ce n'est pas lundi : ce sera noté au ${jjmm(date)}.</p>`}
      ${b.autre ? `<label class="al-champ">Quel lundi ?<input type="date" data-date max="${plusJours(auj(), -1)}" value="${esc(b.date)}"></label>` : ''}
      <label class="al-champ">Heure du nettoyage<input type="time" data-heure value="${esc(b.heure || (b.autre ? '' : maintenant()))}"></label>
      ${peutDater() ? `<button type="button" class="al-lien" data-a="${b.autre ? 'aujourdhui' : 'autre'}">${b.autre ? 'Revenir à aujourd\'hui' : 'Une autre date'}</button>` : ''}
    </div>
    <div class="al-carte"><h3>Jeté</h3>${jete}</div>
    <div class="al-carte"><h3>Ce qui reste après (en heures)</h3>${htmlReste(b, 'br')}<div data-bloc="br">${htmlPoids(b, 'br')}</div></div>
    <button type="button" class="al-gros" data-a="enregistrer" ${m || occupe ? 'disabled' : ''}>Enregistrer</button>
    <p class="al-aide" data-manque>${esc(m)}</p>`;
}
function dessiner() {
  const k = carteLundi(), b = brouillon(), d = mem().dernier;
  const vient = !!(d && vientDe && d.ids[0] === vientDe), date = vient ? d.date : dateVisee(b);
  const f = vient ? {heure: d.heure, attente: d.statut === 'attente', refuse: d.statut === 'refuse', mien: d} : !forcer && !(b.autre && !b.date) ? fait(date) : null;
  const question = k ? `<div class="al-carte al-question" data-question><h3>Combien restait-il lundi avant la première mélangeuse ?</h3>
    <p class="mut">Lundi ${esc(jjmm(k.date))} : pas de nettoyage noté. En heures, par couloir.</p>${htmlReste(k, 'kr')}<div data-bloc="kr">${htmlPoids(k, 'kr')}</div>
    <button type="button" class="al-gros" data-a="repondre" ${pretKr(k) ? '' : 'disabled'}>Enregistrer ce reste</button>${mem().kr.statut === 'refuse' ? `<p class="al-faux">${esc(mem().kr.erreur)}</p>` : ''}</div>` : '';
  EL.innerHTML = `<h2>Nettoyage du lundi</h2>
    ${erreurLecture ? `<div class="al-note orange">${esc(erreurLecture)}</div>` : ''}${avis ? `<div class="al-note orange" role="status">${esc(avis)}</div>` : ''}
    ${(A.modules.auge_lundi.depuisRefus || {}).texte ? `<div class="al-note orange">${esc(A.modules.auge_lundi.depuisRefus.texte)}</div>` : ''}
    ${question}${f ? htmlFait(f, date) + (peutDater() ? '<button type="button" class="al-lien" data-a="autre">Une autre date</button>' : '') + (b.autre ? '<button type="button" class="al-lien" data-a="aujourdhui">Revenir à aujourd\'hui</button>' : '') : htmlForm(b)}`;
  EL.onclick = clic; EL.oninput = saisie; EL.onchange = change;
}
const pretKr = k => !occupe && k.resteH.nord !== null && k.resteH.sud !== null && (estime(k.resteH) === null ? !(k.pk && k.pk.texte && confirme(k) === null) : confirme(k) !== null);
const fiche = q => q === 'kr' ? mem().kr : toucheBrouillon();

function clic(ev) {
  const b = ev.target.closest('button'); if (!b || b.disabled) return;
  const x = b.dataset;
  if (x.p) { const [c, s] = x.p.split(':'), br = toucheBrouillon(), j = br.jete[c], u = UNITES[j.unite]; j.valeur = String(Math.min(u.max, Math.max(0, (nombre(j.valeur) || 0) + Number(s) * u.pas))).replace('.', ','); }
  else if (x.rien) toucheBrouillon().jete[x.rien].valeur = '0';
  else if (x.u) { const [c, u] = x.u.split(':'); toucheBrouillon().jete[c].unite = u; }
  else if (x.h) { const [q, c, s] = x.h.split(':'), f = fiche(q), v = f.resteH[c]; f.resteH[c] = v === null ? (Number(s) > 0 ? 0.5 : 0) : Math.min(48, Math.max(0, v + Number(s) * 0.5)); f.pk = null; }
  else if (x.juste) { const f = fiche(x.juste); f.pk = {mode: 'juste', kg: estime(f.resteH)}; }
  else if (x.a === 'autre') { const br = brouillon(); br.autre = true; br.date = ''; br.heure = ''; forcer = false; vientDe = ''; }
  else if (x.a === 'aujourdhui') { const br = brouillon(); br.autre = false; br.date = ''; br.heure = ''; br.jour = auj(); vientDe = ''; }
  else if (x.a === 'forcer') { forcer = true; vientDe = ''; }
  else if (x.a === 'reprendre') { const m = mem(); if (m.dernier && m.dernier.br) { m.br = m.dernier.br; m.br.jour = auj(); m.dernier = null; forcer = true; vientDe = ''; } }
  else if (x.a === 'enregistrer') return enregistrer();
  else if (x.a === 'repondre') return repondre();
  else return;
  garder(); dessiner();
}
/* pendant qu'on écrit, l'écran n'est pas redessiné : le clavier reste ouvert */
function saisie(ev) {
  const t = ev.target, x = t.dataset;
  if (x.jete) { const br = toucheBrouillon(); br.jete[x.jete].valeur = t.value.trim(); EL.querySelector(`[data-kg="${x.jete}"]`).innerHTML = htmlKg(br, x.jete); const r = EL.querySelector(`[data-rien="${x.jete}"]`); r.setAttribute('aria-pressed', nombre(t.value) === 0); }
  else if (x.poids) {
    const f = fiche(x.poids), texte = t.value.trim(); f.pk = texte ? {mode: 'tape', texte} : null;
    const kg = confirme(f), z = EL.querySelector(`[data-dit="${x.poids}"]`), j = EL.querySelector(`[data-juste="${x.poids}"]`);
    if (z) z.textContent = kg === null ? '' : 'Poids noté : ' + nb(kg) + ' kg.';
    if (j) j.setAttribute('aria-pressed', 'false');
  } else if (x.heure !== undefined) { brouillon().heure = t.value; }
  else return;
  garder(); boutons();
}
function change(ev) {
  if (ev.target.dataset.date === undefined) return;
  brouillon().date = ev.target.value; forcer = false; garder(); dessiner();
}
function boutons() {
  const b = brouillon(), m = manque(b), e = EL.querySelector('[data-a="enregistrer"]'), z = EL.querySelector('[data-manque]'), r = EL.querySelector('[data-a="repondre"]');
  if (e) { e.disabled = !!m || occupe; z.textContent = m; }
  if (r) r.disabled = !pretKr(mem().kr);
}

/* ---------- envoi : _file, la saisie est d'abord écrite sur le téléphone ---------- */
async function enregistrer() {
  const br = brouillon(); if (occupe || manque(br)) return;
  occupe = true; boutons();
  if (!br.heure) br.heure = maintenant();
  const date = dateVisee(br), kg = confirme(br), m = mem(), avant = m.dernier;
  const donnees = {_ecriture: true, _file: true, _id: br.id, id: br.id, heure: br.heure, resteH: {nord: br.resteH.nord, sud: br.resteH.sud},
    jete: {nord: {valeur: nombre(br.jete.nord.valeur), unite: br.jete.nord.unite}, sud: {valeur: nombre(br.jete.sud.valeur), unite: br.jete.sud.unite}}};
  if (kg !== null) donnees.resteConfirmeKg = kg;
  if (br.date) donnees.date = br.date;
  const phrase = resume(br).replace(/^n/, 'N') + '.' + (aPreciser(br) ? ' Kilos à préciser.' : '');
  m.dernier = {ids: [br.id], date, heure: br.heure, statut: 'attente', erreur: '', phrase, br: JSON.parse(JSON.stringify(br))};
  garder();
  try {
    await contexte().api('auge.nettoyage', donnees);
    const suite = (A.modules.auge_lundi.depuisRefus || {}).suite;
    if (suite) suite(donnees);
    if (m.br && m.br.id === br.id) m.br = null;
    forcer = false; avis = ''; vientDe = br.id;
    garder();
    await suivreAttente(contexte());
  } catch (e) { m.dernier = avant; garder(); contexte().bandeau('Pas enregistré : ' + e.message, 'w'); }
  occupe = false; redessiner(); signaler();
  if (EL && EL.isConnected) scrollTo(0, 0);
}
/* la question du lundi : un évènement « reste » par couloir, avec ses heures ET sa part du poids confirmé (au prorata des heures). */
async function repondre() {
  const k = mem().kr, l = questionLundi(); if (!k || !l || !pretKr(k)) return;
  occupe = true; boutons();
  const kg = confirme(k), h = k.resteH.nord + k.resteH.sud;
  const nord = kg !== null ? Math.round((h > 0 ? kg * k.resteH.nord / h : kg / 2) * 100) / 100 : null;
  const heure = (/(\d\d:\d\d)$/.exec(String((l.borne && l.borne.t) || '')) || [])[1];
  k.ids = [k.id + '-n', k.id + '-s']; k.statut = 'attente'; k.erreur = ''; garder();
  try {
    for (const [c] of COULOIRS) {
      const d = {_ecriture: true, _file: true, _id: k.id + '-' + c[0], id: k.id + '-' + c[0], type: 'reste', couloir: c, motif: 'lundi', chauffe: 'non',
        valeur: k.resteH[c], unite: 'heure'};
      if (kg !== null) d.kgConfirme = c === 'nord' ? nord : Math.round((kg - nord) * 100) / 100;
      if (l.date < auj()) d.date = l.date;
      if (heure) d.heure = heure;
      await contexte().api('auge.evenement', d);
    }
    k.statut = 'attente'; await suivreAttente(contexte());   // les deux sont dans la file, ou parties
    contexte().bandeau(k.statut === 'parti' ? 'Reste de lundi enregistré.' : 'Reste de lundi gardé sur le téléphone.', 'o');
  } catch (e) { delete k.statut; garder(); contexte().bandeau('Pas enregistré : ' + e.message, 'w'); }
  occupe = false; redessiner(); signaler();
}
function suivreFile(ev) {
  const x = ev.detail || {}; if (!/^auge\.(nettoyage|evenement|annuler)$/.test(x.action || '') || !moi()) return;
  if (x.reponse && x.reponse.lundi) { JOUR = x.reponse; erreurLecture = ''; accorder(); }
  const m = mem(), s = [m.dernier, m.kr].find(y => y && y.ids && y.ids.includes(x._id)); if (!s) return;
  if (ev.type === 'arvorik:refuse') { s.statut = 'refuse'; s.erreur = x.erreur || ''; }
  else if (ev.type === 'arvorik:abandon') { if (s === m.dernier) m.dernier = null; else delete m.kr; }
  else if (ev.type === 'arvorik:reessai') s.statut = 'attente';
  else { suivreAttente(contexte()).then(() => { redessiner(); signaler(); }); return; }
  garder(); redessiner(); signaler();
}
if (typeof document !== 'undefined' && document.addEventListener) ['arvorik:envoye', 'arvorik:refuse', 'arvorik:reessai', 'arvorik:abandon'].forEach(n => document.addEventListener(n, suivreFile));
const signaler = () => { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'auge_lundi'}})); } catch (e) {} };

/* ---------- tuile et « + » ---------- */
async function tuile(ctx) {
  CTX = CTX || ctx;
  await charger(ctx);
  const titre = 'Nettoyage du lundi', d = mem().dernier;
  if (d && d.statut === 'refuse') return {titre, sous: 'à corriger', etat: 'alerte'};
  if (estLundi(auj())) {
    const f = fait(auj());
    if (f) return {titre, sous: 'fait' + (f.heure ? ' à ' + hFr(f.heure) : '') + (f.attente ? ' · pas encore parti' : ''), etat: 'ok'};
    return {titre, sous: 'à faire', etat: 'a_faire'};
  }
  if (d && d.statut === 'attente') return {titre, sous: 'gardé sur le téléphone, pas encore parti', etat: 'a_faire'};
  return {titre, sous: questionLundi() ? 'reste de lundi à donner' : 'le gros nettoyage de la semaine', etat: ''};
}

/* ---------- ajouts au préfixe « auge. » : phrase d'une saisie en attente, et démo (rien n'est enregistré) ---------- */
let branche = false;
function brancher() {
  if (branche) return;
  const M = A.modules.auge = A.modules.auge || {};   // l'écran « Auge 6 h » n'est pas là dans la 0.6.4
  branche = true;
  const avant = M.decrireSaisie;
  M.decrireSaisie = (a, d) => a === 'auge.nettoyage' ? 'Nettoyage du lundi' : avant ? avant(a, d) : '';
  const demo = M.demo = M.demo || {}, ev = [];
  const etat = () => ({evenements: ev.slice(), conversions: [{unite: 'm3', kg_par_unite: 350, du: '2026-01-01'}], tauxHeure: {kg: 300, vaches: 150, source: 'démo'},
    lundi: {date: lundiDe(auj()), fait: ev.some(x => x.date === lundiDe(auj())), demanderReste: false, borne: {t: '', source: ''}}, droits: {passe: estKevin()}});
  if (!demo.etat) demo.etat = etat;
  if (!demo.nettoyage) demo.nettoyage = d => { if (!ev.some(x => x.id === d.id)) ev.push({id: d.id, type: 'nettoyage', date: d.date || auj(), heure: d.heure, auteur: moi()}); return etat(); };
  if (!demo.evenement) demo.evenement = () => etat();
}

A.modules.auge_lundi = {
  titre: 'Nettoyage du lundi',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 3l-7 9M8 11l6 5-3 5H3c2-2 3-4 5-10z"/></svg>',
  groupe: 'alim',
  roles: ['salarie', 'chauffeur', 'kevin'],
  saisies: () => estLundi(auj()) || estKevin() ? [{titre: 'Nettoyage du lundi', sous: 'heure, jeté, ce qui reste'}] : [],
  enAttendant: 'note l\'heure, le jeté et ce qui reste, et dis-le à Kevin.',
  tuile, rendre,
  /* pour la page Refus (modules/refus_envoi.js) : la démo, et la clé du brouillon de ce téléphone */
  _calc: {brancher, cle: prenom => CLE + '_' + nomme(prenom)}
};
})();
