/* Module « Mélangeuse » (v0.4) – Ferme d'Arvorik.
   Écran du chauffeur : bandeau des refus (« attends, ne charge pas avant… »), plan de chargement
   par tournée dans l'ordre imposé, chrono, pesée en NET (tare à chaque ingrédient, R12), photo de
   l'écran lue automatiquement et corrigeable, tolérance ±2 % (±5 % pour les petits ingrédients, R9),
   temps de mélange imposé 5 min (R11), distribution. Ration ajustée toute seule aux refus des VL (R13).
   Aussi : validation de la ration par Kevin au plus tard 8 h 30, sinon ration de la veille ajustée aux
   refus (R8) ; chauffeur du jour lu dans le planning de Kevin (R7) ; bouses notées par le salarié des
   vaches, à défaut par le chauffeur (R14) ; MS des fourrages.
   La ration vient du Sheet « Logiciel mélangeuse ARVORIK » en LECTURE SEULE (côté Apps Script).
   L'appli écrit seulement dans la base de la ferme : Chargements, Consommations_jour, Bouses,
   MS_fourrages, Plans validés, Chauffeur du jour. Aucun prix, aucune donnée de la ferme ici (démo fictive).
   Maquette : Melangeuse. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

/* ---------- outils ---------- */
const esc0 = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const hFr = s => { if (!s) return '—'; const [h, m] = String(s).split(':'); return Number(h) + ' h ' + pad(Number(m) || 0); };
const kg = n => (n === null || n === undefined || isNaN(n)) ? '—' : Math.round(n).toLocaleString('fr-FR');
const pct1 = n => (n > 0 ? '+' : '') + n.toLocaleString('fr-FR', {minimumFractionDigits: 1, maximumFractionDigits: 1}) + ' %';
const nombre = s => { const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
const minutesDe = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const aujourdhui = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const LOT_NOM = {VL_BREHAND: 'VL', PREPA: 'Prépa vêlage', TAR_MAGUELO: 'Maguelo taries', GEN_HANGAR: 'Génisses hangar', GEN_PLEMY: 'Génisses Plémy'};

function reglages(ctx) {
  const r = (k, d) => (ctx && typeof ctx.reglage === 'function') ? ctx.reglage(k, d) : d;
  const n = (k, d) => { const v = Number(String(r(k, d)).replace(',', '.')); return isFinite(v) && v >= 0 ? v : d; };
  return {
    tolerance: n('melangeuse.tolerance_pct', 2),                 // ±2 % par ingrédient (proposé)
    tolerancePetits: n('melangeuse.tolerance_petits_pct', 5),    // R9 : ±5 % pour les petits ingrédients (minéral, additifs)
    petitsKg: n('melangeuse.petits_kg', 100),                    // « petit ingrédient » : cible sous 100 kg, ou additif d'un lot
    petitsCodes: String(r('melangeuse.petits_codes', '')).split(/[,;]\s*/).map(x => x.trim()).filter(Boolean),   // codes toujours « petits »
    limite: String(r('melangeuse.heure_limite', '08:30')),       // R8 : validation au plus tard 8 h 30
    sansValidation: String(r('melangeuse.sans_validation', 'veille')),   // R8 : ration de la veille, ajustée aux refus | attendre
    msJours: String(r('melangeuse.ms_jours', '1,4')).split(/[,;]\s*/).map(Number).filter(x => x >= 0 && x <= 6),   // R10 : au moins 1 fois/semaine (le responsable d'élevage cale les jours)
    melange: n('melangeuse.temps_melange_min', 5),               // R11 : temps de mélange imposé 5 min
    lecture: String(r('melangeuse.lecture', 'net')),             // R12 : l'écran affiche le NET, tare à chaque ingrédient
    ajusterRefus: String(r('melangeuse.ajuster_refus', 'oui')),  // R13 : oui = tout seul | proposer | non
    photos: String(r('melangeuse.photos', 'presque'))
  };
}

/* Proposition du jour : règles validées par Kevin les 02 et 03/12 (reprises de la v0.2). */
function regleRation(bouses, rum) {
  if (!bouses) return {t: 'i', h: 'En attente des bouses', p: 'Pas encore de réponse sur les bouses ce matin.'};
  if (rum === null || rum === undefined || rum === '') return {t: 'i', h: 'Rumination manquante', p: 'Pas de rumination lue : pas de proposition.'};
  rum = Number(rum);
  if (bouses === 'liquides' && rum < 560) return {t: 'w', h: 'Ajouter de la fibre', p: `Bouses liquides et rumination ${rum} min (sous 560) : ajouter de la paille ou du foin, de 100 g à 2 kg/VL.`};
  if (bouses === 'liquides') return {t: 'w', h: 'Cas non tranché : je ne décide pas', p: `Bouses liquides avec une rumination correcte (${rum} min). Pas de règle validée.`};
  if (bouses === 'dures' && rum >= 560 && rum <= 580) return {t: 'w', h: 'Cas non tranché : je ne décide pas', p: `Bouses dures et rumination entre 560 et 580 (${rum} min). Pas de règle validée.`};
  if (rum > 580) return {t: 'i', h: 'Retirer de la fibre ?', p: `Rumination ${rum} min : retirer au moins 200 g de fibre si l'ingéré est sous 26,5 kg MS/VL.`};
  return {t: 'o', h: 'Pas de changement proposé', p: `Bouses ${bouses}, rumination ${rum} min : aucune règle ne demande de changer la ration.`};
}

/* Refus d'une tournée → bandeau pour le chauffeur */
function bandeauRefus(t, refus) {
  const lots = t.lots || [], vus = lots.map(c => ({code: c, r: refus && refus[c]})), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const faits = vus.filter(x => x.r);
  if (!faits.length) return {niveau: 'gris', titre: 'Refus pas encore saisis', texte: 'Personne n\'a encore fait les refus de ' + lots.map(c => LOT_NOM[c]).join(', ') + '.'};
  const maintenant = faits.filter(x => x.r.typeChauffeur === 'maintenant');
  const attente = faits.filter(x => x.r.pasAvant && (x.r.typeChauffeur === 'pas_avant' || x.r.typeChauffeur === 'avance'));
  const src = faits[faits.length - 1].r;
  const qui = `Message des refus · ${src.prenom}, ${hFr(src.heure)}`;
  if (maintenant.length) return {niveau: 'vert', qui, titre: 'Prépare maintenant', texte: maintenant.map(x => `${LOT_NOM[x.code]} : ${x.r.message}`).join(' ')};
  if (attente.length) {
    const pasAvant = attente.map(x => x.r.pasAvant).sort()[0], encore = minutesDe(pasAvant) > nowMin;
    const fins = attente.map(x => `${LOT_NOM[x.code]} : refus jusqu'à ${hFr(x.r.fin)}`).join(' · ');
    return {niveau: encore ? 'orange' : 'vert', qui, pasAvant, attendre: encore,
      titre: encore ? `Attends : ne charge pas avant ${hFr(pasAvant)}` : `Tu peux charger (c'était « pas avant ${hFr(pasAvant)} »)`,
      texte: fins + '. Distribution prévue vers ' + hFr(attente.map(x => x.r.fin).sort()[0]) + '.'};
  }
  return {niveau: 'vert', qui, titre: 'Refus faits', texte: faits.map(x => `${LOT_NOM[x.code]} : ${x.r.consigne}`).join(' · ')};
}

/* VL : les refus disent quand l'auge sera vide ; la feuille a peut-être une autre heure.
   Heures à couvrir jusqu'à la distribution de demain → facteur sur les cibles (proposé au chauffeur). */
function facteurRefus(t, refus) {
  const r = refus && refus.VL_BREHAND;
  if (t.id.indexOf('VL') !== 0 || !r || !r.fin || !t.demain || !t.heuresACouvrir) return null;
  const fin = minutesDe(r.fin), demain = minutesDe(t.demain);
  if (fin === null || demain === null) return null;
  const hRefus = (demain + 1440 - fin) / 60, f = hRefus / t.heuresACouvrir;
  if (!(f > 0.5 && f < 1.5) || Math.abs(f - 1) < 0.02) return null;
  return {facteur: Math.round(f * 1000) / 1000, finRefus: r.fin, augeFeuille: t.augeVide, hRefus, hFeuille: t.heuresACouvrir};
}

/* Consommations par lot d'une tournée (côté appli pour l'affichage ; la base recalcule à l'identique) */
function consommations(t, nets) {
  const out = {};
  t.lignes.forEach((l, i) => {
    const net = nets[i]; if (net === null || net === undefined) return;
    const parts = l.lot ? {[l.lot]: 1} : (t.repartition || {});
    Object.keys(parts).forEach(c => { (out[c] = out[c] || []).push({code: l.code, aliment: l.aliment, kg: net * parts[c], ms: l.ms}); });
  });
  return out;
}

/* ---------- photo : bloc du socle, ou secours minimal ---------- */
const RAISONS = ['Appareil en panne', 'Animal dangereux', 'Urgence', 'Autre'];
function photoEtape(ctx, el, o) {
  if (ctx && typeof ctx.photoEtape === 'function') return ctx.photoEtape(el, Object.assign({envoyer: false}, o));   // le module garde la photo
  return new Promise(res => {
    el.innerHTML = `<label class="mg-phb"><input type="file" accept="image/*" capture="environment" hidden>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6l2-3h4l2 3"/></svg><span>${esc0(o.titre || 'Prendre la photo')}</span></label>
      <select class="mg-raison" aria-label="Pas de photo : pourquoi ?"><option value="">Pas de photo ? Choisis pourquoi</option>${RAISONS.map(r => `<option>${r}</option>`).join('')}</select>`;
    el.querySelector('input').addEventListener('change', async ev => {
      if (!ev.target.files[0]) return;
      const p = ctx && ctx.photo ? await ctx.photo(ev.target) : null;
      let lu = null;
      if (o.lireChiffre && ctx && ctx.lireChiffre && p) { try { lu = await ctx.lireChiffre(p); } catch (e) {} }
      el.querySelector('span').textContent = 'Photo prise ' + hFr(hm(new Date()));
      res({photo: p, raison: null, choixExemple: null, chiffreLu: lu});
    });
    el.querySelector('select').addEventListener('change', ev => { if (ev.target.value) res({photo: null, raison: ev.target.value, choixExemple: null, chiffreLu: null}); });
  });
}

/* ---------- état ---------- */
const CLE_LOCAL = 'arvorik_mel_v03';   // chargement en cours, gardé sur le téléphone (aucun prix)
const E = {plan: null, onglet: 'chargement', tournee: null, ch: null, minuteur: null, bouses: {lot: 'VL_BREHAND', niveau: '', photo: null}, msVue: null};
let CTX = null, EL = null;
const api = (a, d) => CTX.api('melangeuse.' + a, d || {});
const kevin = ctx => /^(kevin|admin)$/.test(((ctx && ctx.utilisateur) || {}).role || '');
const prenom = () => ((CTX && CTX.utilisateur) || {}).prenom || '';
const store = {
  lire() { try { const o = JSON.parse(localStorage.getItem(CLE_LOCAL) || 'null'); return o && o.date === aujourdhui() ? o : null; } catch (e) { return null; } },
  ecrire(o) { try { o ? localStorage.setItem(CLE_LOCAL, JSON.stringify(o)) : localStorage.removeItem(CLE_LOCAL); } catch (e) {} }
};

async function charger() {
  try { E.plan = await api('plan'); }
  catch (e) { if (CTX.bandeau) CTX.bandeau('Mélangeuse : ' + e.message); }
  signaler();
  return E.plan;
}

/* prévient le socle que la tuile d'accueil peut changer (tuile() est synchrone) */
function signaler() { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'melangeuse'}})); } catch (e) {} }

function tourneeCourante() {
  const P = E.plan; if (!P || !P.tournees || !P.tournees.length) return null;
  return P.tournees.find(t => t.id === E.tournee) || P.tournees.find(t => !(P.faits || {})[t.id]) || P.tournees[0];
}

/* ---------- rendu ---------- */
function rendre(el, ctx) {
  CTX = ctx; EL = el; el.classList.add('mg');
  E.ch = store.lire(); if (E.ch) E.tournee = E.ch.tournee;
  el.innerHTML = `<div class="mg-onglets" role="tablist"><button role="tab" data-o="chargement">Chargement</button><button role="tab" data-o="bouses">Bouses</button><button role="tab" data-o="ms">MS</button>${kevin(ctx) ? '<button role="tab" data-o="valider">Valider</button>' : ''}</div>
    <div class="mg-corps"><p class="mg-mut">Chargement de la ration…</p></div>`;
  el.querySelector('.mg-onglets').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b) { E.onglet = b.dataset.o; dessiner(); } });
  if (!E.minuteur) E.minuteur = setInterval(tic, 1000);
  charger().then(dessiner);
}

function dessiner() {
  if (!EL) return;
  EL.querySelectorAll('.mg-onglets button').forEach(b => b.setAttribute('aria-selected', b.dataset.o === E.onglet));
  const c = EL.querySelector('.mg-corps');
  if (!E.plan) { c.innerHTML = '<div class="mg-note b">Ration illisible pour le moment. Réessaie dans un instant.</div>'; return; }
  if (E.onglet === 'bouses') return dessinerBouses(c);
  if (E.onglet === 'ms') return dessinerMS(c);
  if (E.onglet === 'valider') return dessinerValider(c);
  dessinerChargement(c);
}

/* bandeau de validation de la ration */
function bandeauValidation(P, s) {
  const v = P.validation || {};
  if (v.etat === 'validee') return `<div class="mg-note ok"><b>Ration validée par ${esc0(v.par)} à ${hFr(v.a)}.</b>${v.compoChangee ? ' Attention : la ration a changé dans la mélangeuse depuis.' : ''}</div>`;
  if (v.etat === 'attente' && kevin(CTX)) return `<div class="mg-note w"><b>Tu n'as pas encore validé la ration</b> (limite ${hFr(s.limite)}). Après ${hFr(s.limite)} sans validation : ${s.sansValidation === 'attendre' ? 'le chauffeur attend ton feu vert' : 'ration de la veille'}.
    <div style="margin-top:8px"><button class="mg-btn" id="mg-vers-valider">Valider la ration</button></div></div>`;
  if (v.etat === 'attente') return `<div class="mg-note w"><b>Kevin n'a pas encore validé la ration</b> (limite ${hFr(s.limite)}). Après ${hFr(s.limite)} sans validation : ${s.sansValidation === 'attendre' ? 'on attend son feu vert' : 'ration de la veille'}.</div>`;
  if (v.etat === 'veille') return `<div class="mg-note w"><b>Pas de validation avant ${hFr(s.limite)} : on charge la ration de la veille, ajustée aux refus</b>${v.dateRation ? ' (validée le ' + esc0(v.dateRation) + ')' : ''}.</div>`;
  if (v.etat === 'attendre') return `<div class="mg-note b"><b>Attends le feu vert de Kevin.</b> Pas de validation de la ration ce matin.</div>`;
  if (v.etat === 'refusee') return `<div class="mg-note b"><b>Kevin a demandé de modifier la ration</b>${v.commentaire ? ' : « ' + esc0(v.commentaire) + ' »' : ''}. Attends la nouvelle ration.</div>`;
  return `<div class="mg-note w"><b>Aucune ration validée en mémoire</b> : c'est la ration de la mélangeuse.</div>`;
}

function dessinerChargement(c) {
  const P = E.plan, s = reglages(CTX), t = tourneeCourante();
  if (!t) { c.innerHTML = '<div class="mg-note">Pas de chargement prévu.</div>'; return; }
  E.tournee = t.id;
  let ch = E.ch && E.ch.tournee === t.id ? E.ch : null;
  const fait = (P.faits || {})[t.id];
  const br = bandeauRefus(t, P.refus), fr = facteurRefus(t, P.refus);
  const facteur = ch ? ch.facteur || 1 : (fr && s.ajusterRefus === 'oui' ? fr.facteur : 1);
  const cibles = t.lignes.map(l => l.cible * facteur);
  const animaux = t.animaux ? ' · ' + t.animaux : '';
  const bloque = (P.validation || {}).etat === 'attendre' || (P.validation || {}).etat === 'refusee';

  let html = `<div class="mg-tete"><div class="mg-mut">Mélangeuse · ${esc0(prenom())}</div><h2>${esc0(t.titre)}${esc0(animaux)}</h2></div>
    <div class="mg-puces">${P.tournees.map(x => `<button class="mg-puce${x.id === t.id ? ' on' : ''}${(P.faits || {})[x.id] ? ' fait' : ''}" data-t="${esc0(x.id)}">${(P.faits || {})[x.id] ? '✓ ' : ''}${esc0(x.court || x.titre)}</button>`).join('')}</div>
    <div class="mg-chauffeur"><span>Chauffeur du jour : <b>${esc0(P.chauffeur || 'pas choisi')}</b>${SOURCE_CH[P.chauffeurSource] ? ' <small>(' + SOURCE_CH[P.chauffeurSource] + ')</small>' : P.chauffeurVeille ? ' <small>(comme hier)</small>' : ''}</span>
      ${P.chauffeur !== prenom() || P.chauffeurVeille ? `<button class="mg-btn" id="mg-moi">C'est moi</button>` : ''}
      ${kevin(CTX) && (P.personnes || []).length ? `<select id="mg-choix" class="mg-sel" aria-label="Choisir le chauffeur"><option value="">Choisir…</option>${P.personnes.map(p => `<option>${esc0(p)}</option>`).join('')}</select>` : ''}</div>
    ${bandeauValidation(P, s)}
    <div class="mg-refus ${br.niveau}">${br.qui ? `<div class="mg-rq">${esc0(br.qui)}</div>` : ''}<div class="mg-rt">${esc0(br.titre)}</div><div class="mg-rx">${esc0(br.texte)}</div></div>`;
  /* R14 : bouses notées le matin par le salarié des vaches ; à défaut, le chauffeur les note avant de charger */
  const lotB = (t.lots || []).find(x => x === 'VL_BREHAND' || x === 'PREPA');
  if (lotB && !(P.bouses || {})[lotB] && !fait)
    html += `<div class="mg-note w"><b>Bouses ${esc0(LOT_NOM[lotB])} pas encore notées</b>${roleTxt((P.roles || {}).vaches) ? ' par ' + esc0(roleTxt(P.roles.vaches)) + ' (salarié des vaches)' : ''}. Si personne ne l'a fait, c'est toi.
      <div style="margin-top:8px"><button class="mg-btn" id="mg-vers-bouses">Noter les bouses</button></div></div>`;

  if (fr && !ch && s.ajusterRefus === 'proposer' && !fait)
    html += `<div class="mg-note i" id="mg-fr">Les refus des VL finissent vers <b>${hFr(fr.finRefus)}</b> ; la mélangeuse compte l'auge vide à <b>${hFr(fr.augeFeuille)}</b>.
      Cibles × ${fr.facteur.toLocaleString('fr-FR')} (${pct1((fr.facteur - 1) * 100)}) ?
      <div class="mg-2" style="margin-top:8px"><button class="mg-btn" data-fr="oui">Ajuster aux refus</button><button class="mg-btn" data-fr="non">Garder la mélangeuse</button></div></div>`;
  else if (facteur !== 1) html += `<div class="mg-note i"><b>Ration ajustée toute seule aux refus : ${pct1((facteur - 1) * 100)}</b>${fr ? ` (les refus VL finissent vers ${hFr(fr.finRefus)} au lieu de ${hFr(fr.augeFeuille)})` : ''}.</div>`;

  html += `<div class="mg-chrono"><div><div class="mg-mut">Chrono du chargement</div><div class="mg-big" id="mg-chrono">${ch ? mmss((ch.fin || Date.now()) - ch.debut) : '00:00'}</div></div>
    <div class="mg-tol">Tolérance<br><b>± ${s.tolerance.toLocaleString('fr-FR')} %</b><br><small>petits : ± ${s.tolerancePetits.toLocaleString('fr-FR')} %</small></div></div>
    ${tempsTxt(P, t) ? `<div class="mg-mut">${esc0(tempsTxt(P, t))}</div>` : ''}`;

  /* plan de chargement */
  let cumul = 0;
  html += `<div class="mg-plan"><div class="mg-pt">Plan de chargement (ordre imposé)</div><div class="mg-grille"><div class="mg-h">#</div><div class="mg-h">Aliment</div><div class="mg-h d">Cible kg</div><div class="mg-h d">Pesé kg</div>`;
  t.lignes.forEach((l, i) => {
    const r = ch && ch.lignes[i], cur = ch && !ch.fini && i === ch.i && ch.phase === 'pesee';
    const cls = cur ? 'cur' : r ? 'fait' : '';
    cumul += r ? r.net : cibles[i];
    html += `<div class="${cls}">${i + 1}</div><div class="${cls}">${esc0(l.aliment)}${l.lot ? ` <small>(${esc0(LOT_NOM[l.lot] || l.lot)})</small>` : ''}</div><div class="${cls} d">${kg(cibles[i])}</div>
      <div class="${cls} d ${r ? (r.hors ? 'ko' : 'ok') : ''}">${r ? kg(r.net) : cur ? '…' : ''}</div>`;
  });
  html += `</div></div><div id="mg-action"></div><div id="mg-msg"></div>`;
  if (fait && !ch) html = `<div class="mg-note ok"><b>Chargement fait</b> par ${esc0(fait.chauffeur)} : fini à ${hFr(fait.fin)}, ${fait.duree} min, ${fait.hors ? fait.hors + ' écart(s) hors tolérance' : 'écarts dans la tolérance'}.</div>` + html;
  c.innerHTML = html;

  c.querySelector('.mg-puces').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; if (E.ch && !E.ch.fini && E.ch.tournee !== b.dataset.t) { msg('Finis d\'abord le chargement en cours (' + E.ch.tournee + ').', 'w'); return; } E.tournee = b.dataset.t; dessiner(); });
  c.querySelector('#mg-moi')?.addEventListener('click', () => choisirChauffeur(prenom()));
  c.querySelector('#mg-vers-bouses')?.addEventListener('click', () => { E.onglet = 'bouses'; E.bouses.lot = lotB; dessiner(); });
  c.querySelector('#mg-vers-valider')?.addEventListener('click', () => { E.onglet = 'valider'; dessiner(); });
  c.querySelector('#mg-choix')?.addEventListener('change', e => { if (e.target.value) choisirChauffeur(e.target.value); });
  c.querySelectorAll('[data-fr]').forEach(b => b.addEventListener('click', () => { E.frChoix = b.dataset.fr; E.frFacteur = fr.facteur; demarrer(t, b.dataset.fr === 'oui' ? fr.facteur : 1, b.dataset.fr === 'oui' ? 'ajusté aux refus' : 'mélangeuse gardée'); }));

  const zone = c.querySelector('#mg-action');
  if (!ch) {
    zone.innerHTML = fait ? `<button class="mg-grand gris" id="mg-go">Recommencer un chargement</button>`
      : `<button class="mg-grand${br.attendre ? ' orange' : ''}" id="mg-go" ${bloque ? 'disabled' : ''}>${br.attendre ? 'Commencer quand même (avant ' + hFr(br.pasAvant) + ')' : 'Commencer le chargement'}</button>`;
    zone.querySelector('#mg-go').addEventListener('click', () => demarrer(t, fr && s.ajusterRefus === 'oui' ? fr.facteur : (E.frChoix === 'oui' ? E.frFacteur : 1), fr ? (s.ajusterRefus === 'oui' || E.frChoix === 'oui' ? 'ajusté aux refus' : 'mélangeuse gardée') : ''));
    return;
  }
  if (ch.phase === 'pesee') dessinerPesee(zone, t, ch, cibles, s);
  else if (ch.phase === 'avant') dessinerEtapeAvant(zone, t, ch);
  else if (ch.phase === 'melange') dessinerMelange(zone, t, ch, s);
  else if (ch.phase === 'distribution') dessinerDistribution(zone, t, ch);
  else if (ch.phase === 'fini') dessinerFini(zone, t, ch);
}

const SOURCE_CH = {planning: 'planning', manuel: "choisi aujourd'hui", veille: 'comme hier'};
const roleTxt = r => Array.isArray(r) ? r.join(', ') : (r || '');
/* « Habituel : chargement 20 min · mélange 6 min » (médianes de la base, R3) */
function tempsTxt(P, t) { const x = (P.tempsRef || {})[String(t.id).replace(/\d+$/, '')]; return x ? `Habituel : chargement ${x.chargement} min · mélange ${x.melange} min` : ''; }
function msg(texte, niveau) { const z = EL && EL.querySelector('#mg-msg'); if (z) z.innerHTML = texte ? `<div class="mg-note ${niveau || 'b'}">${esc0(texte)}</div>` : ''; }

async function choisirChauffeur(p) {
  try { E.plan = await api('chauffeur', {_ecriture: true, prenom: p}) || E.plan; } catch (e) { msg(e.message); return; }
  dessiner();
}

function demarrer(t, facteur, noteRefus) {
  const v = (E.plan.validation || {}).etat;
  E.ch = {date: aujourdhui(), tournee: t.id, id: 'C' + Date.now().toString(36) + '-' + t.id, debut: Date.now(), i: 0, phase: 'pesee', facteur: facteur || 1,
    noteRefus: noteRefus || '', ration: v === 'validee' ? 'validée' : v === 'veille' ? 'veille' : v === 'attente' ? 'pas encore validée' : (v || ''),
    lignes: t.lignes.map(() => null), etapes: [], fini: false, avantFait: {}};
  store.ecrire(E.ch); dessiner();
}

function cumulAvant(ch, i) { let c = 0; for (let k = 0; k < i; k++) c += ch.lignes[k] ? ch.lignes[k].net : 0; return c; }
/* Le plan affiche le cumul cible (« total à afficher ») ; la pesée réelle remplace la cible au fur et à mesure. */
function estPetit(l, cible, s) { return cible < s.petitsKg || !!l.lot || s.petitsCodes.includes(l.code); }
function toleranceDe(l, cible, s) { return estPetit(l, cible, s) ? s.tolerancePetits : s.tolerance; }

/* ingrédient en cours : photo de l'écran de pesée, chiffre lu, correction, écart */
function dessinerPesee(zone, t, ch, cibles, s) {
  const i = ch.i, l = t.lignes[i];
  if (l.avant && !ch.avantFait[i]) { ch.phase = 'avant'; store.ecrire(ch); return dessinerEtapeAvant(zone, t, ch); }
  const cible = cibles[i], avant = cumulAvant(ch, i), totalCible = avant + cible, tol = toleranceDe(l, cible, s);
  /* après une distribution partielle (ex. additif de la prépa), le total affiché ne suit plus le cumul : on lit le net */
  const mel = t.melangeApres !== undefined && t.melangeApres !== null ? t.melangeApres : t.lignes.length - 1;
  const parTotal = s.lecture !== 'net' && i <= mel && !l.avant;
  zone.innerHTML = `<div class="mg-cours">
    <div class="mg-cl">En cours : ${i + 1} · ${esc0(l.aliment)} · cible ${kg(cible)} kg</div>
    ${parTotal ? `<div class="mg-ct">La pesée doit afficher <b>${kg(totalCible)} kg</b></div>`
      : `<div class="mg-ct">Fais la tare (zéro), puis charge : l'écran doit afficher <b>${kg(cible)} kg</b> net</div><div class="mg-cl">Tolérance ± ${tol.toLocaleString('fr-FR')} %${tol !== s.tolerance ? ' (petit ingrédient)' : ''}</div>`}
    <div class="mg-ph" data-photo></div>
    <div class="mg-lu" id="mg-lu">L'appli lit le chiffre sur la photo. Tu le corriges si besoin, puis aliment suivant.</div>
    <label class="mg-lab" for="mg-val">${parTotal ? 'Total affiché sur la pesée (kg)' : 'Net affiché sur la pesée (kg)'}</label>
    <input id="mg-val" class="mg-champ" inputmode="numeric" autocomplete="off" placeholder="${parTotal ? kg(totalCible) : kg(cible)}">
    <div id="mg-ecart" class="mg-ecart"></div>
    <button class="mg-blanc" id="mg-ok" disabled>Valider · aliment suivant</button>
    <button class="mg-lien" id="mg-zero">Pas chargé (0 kg)</button></div>`;
  const inp = zone.querySelector('#mg-val'), bOk = zone.querySelector('#mg-ok');
  let photo = null;
  const calc = () => {
    const v = nombre(inp.value); if (v === null) { zone.querySelector('#mg-ecart').textContent = ''; bOk.disabled = true; return null; }
    const net = parTotal ? v - avant : v, ec = cible > 0 ? (net - cible) / cible * 100 : 0, hors = cible > 0 && Math.abs(ec) > tol;
    const z = zone.querySelector('#mg-ecart');
    z.className = 'mg-ecart ' + (hors ? 'ko' : 'ok');
    z.innerHTML = net < 0 ? 'Le total est plus petit que le cumul déjà chargé : vérifie le chiffre.'
      : `Net ${kg(net)} kg · écart ${pct1(ec)}${hors ? ` : hors tolérance (± ${tol.toLocaleString('fr-FR')} %)${net < cible ? ' · ajoute environ ' + kg(cible - net) + ' kg' : ' · trop chargé de ' + kg(net - cible) + ' kg'}` : ' · OK'}`;
    bOk.disabled = net < 0 || (!photo && s.photos !== 'non');
    bOk.textContent = hors ? 'Garder quand même · aliment suivant' : 'Valider · aliment suivant';
    return {v, net, ec, hors};
  };
  inp.addEventListener('input', calc);
  photoEtape(CTX, zone.querySelector('[data-photo]'), {cle: `pesee_${t.id}_${i + 1}`, titre: "Photo de l'écran de pesée", aide: 'Le chiffre bien droit, sans reflet.',
    exemples: 'ecran_pesee', obligatoire: s.photos === 'non' ? 'non' : 'presque', lireChiffre: true, attendu: parTotal ? totalCible : cible})
    .then(r => {
      if (!E.ch || E.ch.id !== ch.id || E.ch.i !== i) return;
      photo = r || {photo: null, raison: 'Autre'};
      const lu = r && r.chiffreLu;
      if (lu && lu.nombre !== null && lu.nombre !== undefined) {
        inp.value = Math.round(lu.nombre);
        zone.querySelector('#mg-lu').innerHTML = `Chiffre lu : <b>${kg(lu.nombre)} kg</b>${lu.confiance ? ' (sûr à ' + Math.round(lu.confiance) + ' %)' : ''}. Corrige-le s'il est faux.`;
      } else zone.querySelector('#mg-lu').textContent = r && r.photo ? 'Chiffre pas lu : tape-le.' : 'Sans photo : tape le chiffre.';
      calc();
    }).catch(() => {});
  const valider = async (forceZero) => {
    const x = forceZero ? {v: parTotal ? avant : 0, net: 0, ec: -100, hors: cible > 0} : calc();
    if (!x) return;
    if (!forceZero && !photo && s.photos !== 'non') { msg('Prends la photo de l\'écran (ou choisis pourquoi pas).', 'w'); return; }
    const p = photo || {};
    const ligne = {net: Math.max(0, Math.round(x.net)), lu: p.chiffreLu ? p.chiffreLu.nombre : null, saisi: x.v, ecart: Math.round(x.ec * 10) / 10, hors: x.hors, heure: hm(new Date()), raison: p.raison || (forceZero ? 'pas chargé' : ''), corrige: !!(p.chiffreLu && Math.round(p.chiffreLu.nombre) !== Math.round(x.v))};
    ch.lignes[i] = ligne;
    const envoi = {_ecriture: true, id: ch.id, tournee: t.id, ordre: i + 1, code: l.code, aliment: l.aliment, lot: l.lot || '', cible: Math.round(cible), lu: ligne.lu, saisi: ligne.saisi,
      net: ligne.net, ecart: ligne.ecart, horsTolerance: ligne.hors, tolerance: tol, lecture: parTotal ? 'total' : 'net', corrige: ligne.corrige, heure: ligne.heure,
      photo: p.photo || null, raison: ligne.raison, exemple: p.choixExemple ? p.choixExemple.id : '', ration: ch.ration, chauffeur: prenom()};
    ch.i = i + 1;
    const dernierPremix = t.melangeApres !== undefined && t.melangeApres !== null ? t.melangeApres : t.lignes.length - 1;
    if (i === dernierPremix) { ch.phase = 'melange'; ch.melangeDebut = Date.now(); ch.finChargementIngr = Date.now(); }
    else if (ch.i >= t.lignes.length) { ch.phase = 'distribution'; if (!ch.finChargement) ch.finChargement = Date.now(); if (!ch.finChargementIngr) ch.finChargementIngr = Date.now(); }
    store.ecrire(ch); dessiner();
    try { await api('pesee', envoi); } catch (e) { msg('Pesée pas envoyée : ' + e.message + ' (gardée sur le téléphone).', 'w'); }
  };
  bOk.addEventListener('click', () => valider(false));
  zone.querySelector('#mg-zero').addEventListener('click', () => { if (confirm(`${l.aliment} : pas chargé du tout (0 kg) ?`)) valider(true); });
}

function dessinerEtapeAvant(zone, t, ch) {
  const l = t.lignes[ch.i];
  zone.innerHTML = `<div class="mg-cours"><div class="mg-cl">Avant l'ingrédient ${ch.i + 1} (${esc0(l.aliment)})</div><div class="mg-ct">${esc0(l.avant)}</div>
    <button class="mg-blanc" id="mg-av">C'est fait</button></div>`;
  zone.querySelector('#mg-av').addEventListener('click', () => { ch.avantFait[ch.i] = hm(new Date()); ch.etapes.push({etape: l.avant, heure: hm(new Date())}); ch.phase = 'pesee'; store.ecrire(ch); dessiner(); });
}

function dessinerMelange(zone, t, ch, s) {
  const reste = ch.melangeDebut + s.melange * 60000 - Date.now();
  zone.innerHTML = `<div class="mg-cours"><div class="mg-cl">Temps de mélange imposé : ${s.melange} min</div>
    <div class="mg-big" id="mg-mel">${mmss(Math.max(0, reste))}</div>
    <button class="mg-blanc" id="mg-melok" ${reste > 0 ? 'disabled' : ''}>${reste > 0 ? 'Mélange en cours…' : 'Mélange fini'}</button></div>`;
  zone.querySelector('#mg-melok').addEventListener('click', () => {
    ch.melangeFin = Date.now(); ch.finChargement = Date.now();
    ch.phase = ch.i < t.lignes.length ? 'pesee' : 'distribution'; store.ecrire(ch); dessiner();
  });
}

function dessinerDistribution(zone, t, ch) {
  const etapes = t.etapesFin && t.etapesFin.length ? t.etapesFin : ['Distribuer'];
  zone.innerHTML = `<div class="mg-cours"><div class="mg-cl">Distribution</div>
    ${etapes.map((e, k) => `<label class="mg-et"><input type="checkbox" data-k="${k}" ${ch.etapes.some(x => x.etape === e) ? 'checked' : ''}> <span>${esc0(e)}</span></label>`).join('')}
    <button class="mg-blanc" id="mg-fin">Distribution finie</button></div>`;
  zone.querySelectorAll('[data-k]').forEach(cb => cb.addEventListener('change', () => { const e = etapes[cb.dataset.k]; if (cb.checked) ch.etapes.push({etape: e, heure: hm(new Date())}); else ch.etapes = ch.etapes.filter(x => x.etape !== e); store.ecrire(ch); }));
  zone.querySelector('#mg-fin').addEventListener('click', () => terminer(t, ch));
}

async function terminer(t, ch) {
  ch.fin = Date.now(); ch.phase = 'fini'; ch.fini = true; store.ecrire(ch);
  const nets = ch.lignes.map(x => x ? x.net : 0);
  const duree = Math.round(((ch.finChargementIngr || ch.finChargement || ch.fin) - ch.debut) / 60000);   // 1er → dernier aliment (R3)
  const dureeMel = ch.melangeDebut && ch.melangeFin ? Math.round((ch.melangeFin - ch.melangeDebut) / 60000) : '';
  const envoi = {_ecriture: true, id: ch.id, tournee: t.id, date: ch.date, chauffeur: prenom(), debut: hm(new Date(ch.debut)), finChargement: hm(new Date(ch.finChargement || ch.fin)),
    fin: hm(new Date(ch.fin)), dureeChargementMin: duree, dureeMelangeMin: dureeMel, dureeTotaleMin: Math.round((ch.fin - ch.debut) / 60000), facteurRefus: ch.facteur, noteRefus: ch.noteRefus, ration: ch.ration,
    horsTolerance: ch.lignes.filter(x => x && x.hors).length, etapes: ch.etapes,
    lignes: t.lignes.map((l, i) => ({ordre: i + 1, code: l.code, aliment: l.aliment, lot: l.lot || '', ms: l.ms, net: nets[i]})),
    repartition: t.repartition || {}, animauxLots: t.animauxLots || {}, jours: t.jours || 1};
  dessiner();
  try { E.plan = await api('fin', envoi) || E.plan; signaler(); } catch (e) { msg('Fin pas envoyée : ' + e.message + ' (renvoyée plus tard).', 'w'); }
  dessiner();
}

function dessinerFini(zone, t, ch) {
  const hors = ch.lignes.filter(x => x && x.hors);
  const conso = consommations(t, ch.lignes.map(x => x ? x.net : 0));
  zone.innerHTML = `<div class="mg-note ok"><b>Chargement enregistré.</b> Durée ${Math.round(((ch.finChargement || ch.fin) - ch.debut) / 60000)} min jusqu'à la distribution.
      ${hors.length ? hors.length + ' écart(s) hors tolérance.' : 'Tous les écarts dans la tolérance.'}</div>
    <div class="mg-plan"><div class="mg-pt">Distribué par lot (kg brut)</div>${Object.keys(conso).map(c => `<div class="mg-kv"><span>${esc0(LOT_NOM[c] || c)}</span><b>${kg(conso[c].reduce((a, x) => a + x.kg, 0))} kg</b></div>`).join('')}</div>
    <button class="mg-grand" id="mg-suiv">Tournée suivante</button>`;
  zone.querySelector('#mg-suiv').addEventListener('click', () => {
    const P = E.plan, k = P.tournees.findIndex(x => x.id === t.id), next = P.tournees.slice(k + 1).concat(P.tournees.slice(0, k)).find(x => !(P.faits || {})[x.id] && x.id !== t.id);
    E.ch = null; store.ecrire(null); E.tournee = next ? next.id : t.id; E.frChoix = null; dessiner();
  });
}

/* chrono : une seule minuterie pour le module */
function tic() {
  if (!EL || !document.body.contains(EL)) { clearInterval(E.minuteur); E.minuteur = null; return; }
  const ch = E.ch, z = EL.querySelector('#mg-chrono');
  if (z && ch) z.textContent = mmss((ch.fin || Date.now()) - ch.debut);
  if (ch && ch.phase === 'melange') {
    const s = reglages(CTX), m = EL.querySelector('#mg-mel'), b = EL.querySelector('#mg-melok'), reste = ch.melangeDebut + s.melange * 60000 - Date.now();
    if (m) m.textContent = mmss(Math.max(0, reste));
    if (b && reste <= 0 && b.disabled) { b.disabled = false; b.textContent = 'Mélange fini'; }
  }
}

/* ---------- onglet Bouses (3 niveaux) ---------- */
function dessinerBouses(c) {
  const P = E.plan, s = reglages(CTX), B = E.bouses, faites = (P.bouses || {})[B.lot];
  const vaches = roleTxt((P.roles || {}).vaches);
  c.innerHTML = `<div class="mg-tete"><div class="mg-mut">Le matin, avant de charger</div><h2>Bouses</h2></div>
    <div class="mg-note i">À noter par ${vaches ? '<b>' + esc0(vaches) + '</b> (salarié des vaches)' : 'le salarié des vaches'}. S'il ne l'a pas encore fait, le chauffeur de la mélangeuse le fait.</div>
    <div class="mg-puces">${['VL_BREHAND', 'PREPA'].map(x => `<button class="mg-puce${x === B.lot ? ' on' : ''}" data-l="${x}">${LOT_NOM[x]}</button>`).join('')}</div>
    ${faites ? `<div class="mg-note ok">Déjà noté ce matin : <b>${esc0(faites.niveau)}</b> par ${esc0(faites.prenom)} à ${hFr(faites.heure)}.</div>` : ''}
    <div class="mg-carte"><div class="mg-q">1. Photo des bouses</div><div class="mg-mut">Touche l'image qui ressemble le plus : elle remplit la réponse.</div><div data-photo></div></div>
    <div class="mg-carte"><div class="mg-q">2. Les bouses sont</div>
      <div class="mg-3">${[['liquides', 'Liquides'], ['normales', 'Normales'], ['dures', 'Dures']].map(([v, t]) => `<button class="mg-choix" data-v="${v}" aria-pressed="${B.niveau === v}">${t}</button>`).join('')}</div></div>
    <button class="mg-grand" id="mg-bok" disabled>Enregistrer</button><div id="mg-msg"></div>`;
  const maj = () => { c.querySelector('#mg-bok').disabled = !(B.niveau && (B.photo || s.photos === 'non')); };
  c.querySelectorAll('[data-l]').forEach(b => b.addEventListener('click', () => { B.lot = b.dataset.l; B.niveau = ''; B.photo = null; dessiner(); }));
  c.querySelectorAll('.mg-choix').forEach(b => b.addEventListener('click', () => { B.niveau = b.dataset.v; c.querySelectorAll('.mg-choix').forEach(x => x.setAttribute('aria-pressed', x === b)); maj(); }));
  const lot = B.lot;
  photoEtape(CTX, c.querySelector('[data-photo]'), {cle: 'bouses_' + lot, titre: 'Photo des bouses', aide: 'Une bouse fraîche, de près.', exemples: 'bouses', obligatoire: s.photos === 'non' ? 'non' : 'presque', lireChiffre: false})
    .then(r => {
      if (B.lot !== lot) return;
      B.photo = r || {photo: null, raison: 'Autre'};
      const v = r && r.choixExemple && r.choixExemple.reponse && r.choixExemple.reponse.bouses;
      if (v && /^(liquides|normales|dures)$/.test(v)) c.querySelector(`.mg-choix[data-v="${v}"]`)?.click();
      maj();
    }).catch(() => {});
  c.querySelector('#mg-bok').addEventListener('click', async () => {
    const p = B.photo || {};
    try {
      E.plan = await api('bouses', {_ecriture: true, lot: B.lot, niveau: B.niveau, heure: hm(new Date()), photo: p.photo || null, raison: p.raison || '', exemple: p.choixExemple ? p.choixExemple.id : ''}) || E.plan;
      B.niveau = ''; B.photo = null; dessiner(); msg('Bouses enregistrées. Merci.', 'ok');
    } catch (e) { msg(e.message); }
  });
  maj();
}

/* ---------- onglet MS (2 fois par semaine) ---------- */
function dessinerMS(c) {
  const P = E.plan, s = reglages(CTX), M = P.ms || {}, j = new Date().getDay(), jourMS = s.msJours.includes(j);
  const prochain = s.msJours.map(x => (x - j + 7) % 7 || 7).sort((a, b) => a - b)[0];
  const fourrages = M.fourrages || [];
  c.innerHTML = `<div class="mg-tete"><div class="mg-mut">Matière sèche des fourrages · ${s.msJours.map(x => JOURS[x]).join(' et ')}</div><h2>MS ${jourMS ? "aujourd'hui" : ''}</h2></div>
    ${jourMS ? `<div class="mg-note w"><b>Jour de MS.</b> Pèse un échantillon de chaque fourrage : récipient vide, avec le frais, puis après séchage.</div>`
      : `<div class="mg-note">Prochaine MS : ${JOURS[(j + prochain) % 7]}. Tu peux quand même en noter une.</div>`}
    ${fourrages.map((f, k) => { const fait = (M.faites || {})[f.code]; return `<div class="mg-carte"><div class="mg-q">${esc0(f.nom)}</div>
      <div class="mg-mut">MS en vigueur : ${f.ms ? f.ms.toLocaleString('fr-FR') + ' %' : '—'}${f.date ? ' (analyse du ' + esc0(f.date) + ')' : ''}${f.alerte ? ' · ' + esc0(f.alerte) : ''}</div>
      ${fait ? `<div class="mg-note ok">Fait aujourd'hui : ${fait.ms.toLocaleString('fr-FR')} % par ${esc0(fait.prenom)}.</div>` : `<button class="mg-btn" data-ms="${k}">Faire la MS</button>`}</div>`; }).join('') || '<div class="mg-note">Pas de fourrage lu dans la mélangeuse.</div>'}
    <div id="mg-msform"></div><div id="mg-msg"></div>`;
  c.querySelectorAll('[data-ms]').forEach(b => b.addEventListener('click', () => formMS(c.querySelector('#mg-msform'), fourrages[b.dataset.ms], s)));
}

function formMS(z, f, s) {
  z.innerHTML = `<div class="mg-carte"><div class="mg-q">MS · ${esc0(f.nom)}</div>
    <label class="mg-lab">Récipient vide (g)</label><input class="mg-champ" inputmode="decimal" data-g="vide" value="0">
    <label class="mg-lab">Récipient + fourrage frais (g)</label><input class="mg-champ" inputmode="decimal" data-g="frais">
    <div class="mg-mut">Photo de la balance avec le fourrage sec : le chiffre est lu tout seul.</div><div data-photo></div>
    <label class="mg-lab">Récipient + fourrage sec (g)</label><input class="mg-champ" inputmode="decimal" data-g="sec">
    <div class="mg-ecart" id="mg-msres"></div><button class="mg-grand" id="mg-msok" disabled>Enregistrer la MS</button></div>`;
  let photo = null;
  const val = k => nombre(z.querySelector(`[data-g="${k}"]`).value);
  const calc = () => {
    const v = val('vide') || 0, fr = val('frais'), se = val('sec'), r = z.querySelector('#mg-msres');
    if (fr === null || se === null || fr <= v || se < v || se > fr) { r.textContent = fr !== null && se !== null ? 'Chiffres incohérents : vérifie les pesées.' : ''; z.querySelector('#mg-msok').disabled = true; return null; }
    const ms = Math.round((se - v) / (fr - v) * 1000) / 10, ec = f.ms ? Math.round((ms - f.ms) * 10) / 10 : null;
    r.className = 'mg-ecart ' + (ec !== null && Math.abs(ec) > 3 ? 'ko' : 'ok');
    r.textContent = `MS ${ms.toLocaleString('fr-FR')} %${ec !== null ? ' · écart ' + (ec > 0 ? '+' : '') + ec.toLocaleString('fr-FR') + ' point(s) avec la MS en vigueur' + (Math.abs(ec) > 3 ? ' : Kevin est prévenu' : '') : ''}`;
    z.querySelector('#mg-msok').disabled = !(photo || s.photos === 'non');
    return {v, fr, se, ms, ec};
  };
  z.querySelectorAll('[data-g]').forEach(i => i.addEventListener('input', calc));
  photoEtape(CTX, z.querySelector('[data-photo]'), {cle: 'ms_' + f.code, titre: 'Photo de la balance', aide: 'Le chiffre de la balance, bien lisible.', exemples: 'ecran_balance', obligatoire: s.photos === 'non' ? 'non' : 'presque', lireChiffre: true})
    .then(r => { photo = r || {photo: null, raison: 'Autre'}; if (r && r.chiffreLu && r.chiffreLu.nombre !== null) z.querySelector('[data-g="sec"]').value = r.chiffreLu.nombre; calc(); }).catch(() => {});
  z.querySelector('#mg-msok').addEventListener('click', async () => {
    const x = calc(); if (!x) return;
    const p = photo || {};
    try {
      E.plan = await api('ms', {_ecriture: true, code: f.code, fourrage: f.nom, vide: x.v, frais: x.fr, sec: x.se, ms: x.ms, msVigueur: f.ms || '', ecart: x.ec, heure: hm(new Date()),
        photo: p.photo || null, raison: p.raison || '', chiffreLu: p.chiffreLu ? p.chiffreLu.nombre : null}) || E.plan;
      dessiner(); msg(`MS ${f.nom} enregistrée : ${x.ms.toLocaleString('fr-FR')} %.`, 'ok');
    } catch (e) { msg(e.message); }
  });
}

/* ---------- onglet Valider (Kevin, avant 8 h) ---------- */
function dessinerValider(c) {
  const P = E.plan, s = reglages(CTX), v = P.validation || {}, bVL = (P.bouses || {}).VL_BREHAND;
  const r = regleRation(bVL ? bVL.niveau : P.bousesFeuille, P.rumination);
  c.innerHTML = `<div class="mg-tete"><div class="mg-mut">Réservé à Kevin · au plus tard ${hFr(s.limite)}</div><h2>Ration à valider</h2></div>
    ${bandeauValidation(P, s)}
    <div class="mg-carte"><div class="mg-q">Proposition du jour</div><div class="mg-note ${r.t === 'o' ? 'ok' : r.t === 'w' ? 'w' : 'i'}"><b>${esc0(r.h)}</b><br>${esc0(r.p)}</div>
      <div class="mg-kv"><span>Vaches à la traite</span><b>${esc0(P.vaches || '—')}</b><span>% du jour</span><b>${P.pct ? (P.pct * 100).toLocaleString('fr-FR', {maximumFractionDigits: 1}) + ' %' : '—'}</b>
      <span>Rumination</span><b>${esc0(P.rumination || '—')} min</b><span>Bouses VL</span><b>${esc0(bVL ? bVL.niveau + ' (' + bVL.prenom + ')' : P.bousesFeuille || '—')}</b></div></div>
    <div class="mg-carte"><div class="mg-q">Ration de base (100 %, par VL)</div>
      <table class="mg-tab"><thead><tr><th>Aliment</th><th class="d">kg MS</th><th class="d">kg brut</th></tr></thead><tbody>
      ${(P.ration || []).filter(a => a.kgMS || a.kgBrut).map(a => `<tr><td>${esc0(a.aliment)}</td><td class="d">${(a.kgMS || 0).toLocaleString('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td><td class="d">${(a.kgBrut || 0).toLocaleString('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td></tr>`).join('')}
      </tbody></table><div class="mg-mut">Source : feuille mélangeuse (Ration_100), lecture seule.</div></div>
    <div class="mg-carte"><div class="mg-q">À charger aujourd'hui</div>${(P.tournees || []).map(t => `<div class="mg-kv"><span>${esc0(t.titre)}</span><b>${kg(t.lignes.reduce((a, l) => a + l.cible, 0))} kg</b></div>`).join('')}</div>
    <label class="mg-lab" for="mg-vcom">Commentaire (facultatif)</label><textarea id="mg-vcom" class="mg-champ" rows="2"></textarea>
    <div class="mg-3"><button class="mg-grand" data-d="Validée">Valider</button><button class="mg-grand gris" data-d="À modifier">Modifier</button><button class="mg-grand rouge" data-d="Refusée">Refuser</button></div>
    <div id="mg-msg"></div>`;
  c.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', async () => {
    try { E.plan = await api('valider', {_ecriture: true, decision: b.dataset.d, proposition: r.h + ' – ' + r.p, commentaire: c.querySelector('#mg-vcom').value}) || E.plan; dessiner(); msg('Ration ' + b.dataset.d.toLowerCase() + ' à ' + hFr(hm(new Date())) + '.', b.dataset.d === 'Validée' ? 'ok' : 'w'); }
    catch (e) { msg(e.message); }
  }));
}

/* ---------- tuile d'accueil ---------- */
function tuile(ctx) {
  const P = E.plan;
  if (!P) { if (ctx && !E.tuileCharge) { CTX = CTX || ctx; E.tuileCharge = true; charger().catch(() => {}); } return {titre: 'Mélangeuse', sous: 'plan de chargement du jour', etat: 'a_faire'}; }
  const v = (P.validation || {}).etat, reste = (P.tournees || []).filter(t => !(P.faits || {})[t.id]);
  if (kevin(ctx) && v === 'attente') return {titre: 'Valider la ration', sous: 'avant ' + hFr(reglages(ctx).limite), etat: 'alerte', badge: '!'};
  if (!reste.length) return {titre: 'Mélangeuse', sous: 'tout est chargé', etat: 'ok'};
  const t = reste[0], br = bandeauRefus(t, P.refus);
  return {titre: 'Mélangeuse', sous: br.attendre ? `${t.court || t.titre} : pas avant ${hFr(br.pasAvant)}` : `${reste.length} chargement${reste.length > 1 ? 's' : ''} : ${reste.map(x => x.court || x.titre).join(', ')}`,
    etat: v === 'attendre' || v === 'refusee' ? 'alerte' : 'a_faire', badge: reste.length};
}

/* ---------- mode démo : ration FICTIVE (aucune donnée de la ferme), sans aucun prix ---------- */
const D = A.demoAlim = A.demoAlim || {};
function demoPlan() {
  if (!D.mel) {
    const L = (code, aliment, cible, ms, lot, avant) => Object.assign({code, aliment, cible, ms}, lot ? {lot} : {}, avant ? {avant} : {});
    D.mel = {
      chauffeur: ((D.planning || {}).melangeuse || ['Léa'])[0], chauffeurSource: 'planning', roles: D.planning || {melangeuse: ['Léa'], refus: ['Paul'], vaches: ['Paul']}, rolesSource: 'planning (démo)',
      vaches: 100, pct: 0.9, rumination: 560, bousesFeuille: 'normales',
      personnes: ['Kevin', 'Léa', 'Paul', 'Marc'],
      tempsRef: {VL: {chargement: 20, melange: 6, n: 0, source: 'démo'}, PREMIX: {chargement: 15, melange: 6, n: 0, source: 'démo'}, PLEMY: {chargement: 10, melange: 5, n: 0, source: 'démo'}},
      ration: [['Paille', 1, 1.1], ['Ensilage de maïs', 12, 34], ['Ensilage d\'herbe', 4, 13], ['Correcteur azoté', 3, 3.4], ['Céréales', 1.5, 1.7], ['Minéral', 0.3, 0.3]].map(a => ({aliment: a[0], kgMS: a[1], kgBrut: a[2]})),
      tournees: [
        {id: 'VL', titre: 'Vaches laitières', court: 'VL', lots: ['VL_BREHAND'], animaux: 100, pct: 0.9, jours: 1, augeVide: '11:00', distribution: '11:00', demain: '10:00', heuresACouvrir: 23,
          repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: 100}, etapesFin: ['Distribuer aux VL'],
          lignes: [L('D001', 'Paille', 100, 88), L('D002', 'Ensilage de maïs', 3000, 35), L('D003', 'Ensilage d\'herbe', 1200, 30),
            L('D004', 'Correcteur azoté', 300, 88), L('D005', 'Céréales', 150, 86), L('D006', 'Minéral', 30, 95)]},
        {id: 'PREMIX', titre: 'Prémix génisses et taries', court: 'Prémix', lots: ['GEN_HANGAR', 'TAR_MAGUELO', 'PREPA'], jours: 2,
          repartition: {GEN_HANGAR: 0.5, TAR_MAGUELO: 0.3, PREPA: 0.2}, animauxLots: {GEN_HANGAR: 40, TAR_MAGUELO: 15, PREPA: 10}, melangeApres: 3,
          etapesFin: ['Distribuer la prépa'],
          lignes: [L('D002', 'Ensilage de maïs', 1500, 35), L('D003', 'Ensilage d\'herbe', 800, 30), L('D007', 'Foin', 500, 88), L('D001', 'Paille', 200, 88),
            L('D008', 'Additif prépa', 20, 90, 'PREPA', "Distribue d'abord aux génisses, puis aux taries.")]},
        {id: 'PLEMY', titre: 'Génisses gestantes', court: 'Génisses', lots: ['GEN_PLEMY'], animaux: 30, jours: 3, repartition: {GEN_PLEMY: 1}, animauxLots: {GEN_PLEMY: 30},
          etapesFin: ['Distribuer aux génisses'],
          lignes: [L('D007', 'Foin', 600, 88), L('D009', 'Concentré génisses', 90, 88), L('D002', 'Ensilage de maïs', 1000, 35)]}
      ],
      ms: {fourrages: [{code: 'D002', nom: 'Ensilage de maïs', ms: 35, date: 'démo', alerte: ''}, {code: 'D003', nom: 'Ensilage d\'herbe', ms: 30, date: 'démo'}], faites: {}},
      bouses: {}, faits: {}, validations: []
    };
  }
  const m = D.mel, now = new Date(), s = reglages(CTX), limite = minutesDe(s.limite) ?? 480;
  const v = m.validations.filter(x => x.date === aujourdhui()).pop();
  let validation;
  if (v && v.decision === 'Validée') validation = {etat: 'validee', par: v.par, a: v.a};
  else if (v) validation = {etat: 'refusee', par: v.par, a: v.a, commentaire: v.commentaire};
  else if (now.getHours() * 60 + now.getMinutes() < limite) validation = {etat: 'attente'};
  else validation = s.sansValidation === 'attendre' ? {etat: 'attendre'} : {etat: 'veille', dateRation: 'hier'};
  const refus = {};
  const R = D.refus && D.refus.lots;
  if (R) Object.keys(R).forEach(c => { if (R[c].dernier) refus[c] = R[c].dernier; });
  return JSON.parse(JSON.stringify({date: aujourdhui(), heure: hm(now), chauffeur: m.chauffeur, chauffeurSource: m.chauffeurSource, roles: m.roles, rolesSource: m.rolesSource,
    personnes: m.personnes, tempsRef: m.tempsRef, vaches: m.vaches, pct: m.pct, rumination: m.rumination, bousesFeuille: m.bousesFeuille,
    ration: m.ration, tournees: m.tournees, validation, refus, ms: m.ms, bouses: m.bouses, faits: m.faits, source: 'démo (ration fictive)'}));
}
const demo = {
  plan: () => demoPlan(),
  chauffeur: d => { demoPlan(); D.mel.chauffeur = d.prenom; D.mel.chauffeurSource = 'manuel'; if (D.refus) { D.refus.chauffeur = d.prenom; D.refus.chauffeurSource = 'manuel'; } return demoPlan(); },
  pesee: () => ({recu: true}),
  fin: d => { demoPlan(); D.mel.faits[d.tournee] = {chauffeur: d.chauffeur, fin: d.fin, duree: d.dureeChargementMin, hors: d.horsTolerance}; return demoPlan(); },
  bouses: d => { demoPlan(); D.mel.bouses[d.lot] = {niveau: d.niveau, prenom: prenom() || 'démo', heure: d.heure}; return demoPlan(); },
  ms: d => { demoPlan(); D.mel.ms.faites[d.code] = {ms: d.ms, prenom: prenom() || 'démo', heure: d.heure}; return demoPlan(); },
  valider: d => { demoPlan(); D.mel.validations.push({date: aujourdhui(), decision: d.decision, par: prenom() || 'Kevin', a: hm(new Date()), commentaire: d.commentaire}); return demoPlan(); }
};

A.modules.melangeuse = {
  titre: 'Mélangeuse',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="9" width="14" height="8" rx="2"/><path d="M17 12h3l1 3v2h-4"/><circle cx="7" cy="18" r="2"/><circle cx="15" cy="18" r="2"/><path d="M6 9V6h8v3"/></svg>',
  groupe: 'alim',
  roles: ['chauffeur', 'salarie', 'kevin'],
  remplace: ['pesee', 'question6h', 'validation'],   // écrans v0.2 (integres.js) que ce module remplace
  tuile, rendre, demo,
  /* pour les tests */
  reglages: {
    'melangeuse.heure_limite': {defaut: '08:30', titre: 'Mélangeuse : validation de la ration au plus tard (R8)'},
    'melangeuse.temps_melange_min': {defaut: 5, titre: 'Mélangeuse : temps de mélange imposé, min (R11)'},
    'melangeuse.tolerance_pct': {defaut: 2, titre: 'Mélangeuse : tolérance de pesée, % (proposé)'},
    'melangeuse.tolerance_petits_pct': {defaut: 5, titre: 'Mélangeuse : tolérance des petits ingrédients, % (R9)'},
    'melangeuse.lecture': {defaut: 'net', titre: 'Mélangeuse : la pesée affiche net (tare à chaque ingrédient) ou total (R12)'},
    'melangeuse.ajuster_refus': {defaut: 'oui', titre: 'Mélangeuse : ajuster la ration aux refus VL : oui / proposer / non (R13)'}
  },
  /* pour les tests */
  regleRation, bandeauRefus, facteurRefus, consommations, toleranceDe, estPetit, reglagesDe: reglages
};
})();
