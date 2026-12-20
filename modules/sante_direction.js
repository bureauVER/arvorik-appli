/* Arvorik v0.6.0 – module « Santé · à régler » (lot 9) : Kevin et Xavier seulement, jamais les salariés.
   Quatre écrans, un à la fois (gros boutons, phrases courtes, téléphone 390 × 844) :
   1. Cartes à compléter : cartes encore « [À COMPLÉTER] » + ordonnances à photographier (bouton « J'envoie la photo de l'ordonnance »).
   2. Saisies Horizon : annexe E (vache 9030, Intramar Lacto, Baycox, Vitadrench, PMSG…) avec la case « corrigé ».
   3. Règles : questions de Kevin QK-01 à QK-10 (règle en vigueur + choix = un réglage sante.v6.qkNN) et seuils manquants des fiches T
      (choix = réglage troupeau.seuils).
   4. Doses à relire : une ligne par carte, « relu » coché par Kevin (obligatoire avant d'ouvrir la v6 aux salariés).
   Données : action sante_direction.etat (apps-script/Sante6Direction.gs). Écritures : .ordonnance (photo, file hors réseau), .corrige,
   .relu, .choisir. Aucune donnée de la ferme dans ce fichier : la démo est inventée et marquée « exemple ». Voir docs/sante_v6.md.
   Le module n'est affiché que si la v6 est ouverte (ouvertPour) ET pour la direction (roles). */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const APN = IC('<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6l2-3h4l2 3"/>');
const ACT = (A.sante6 && A.sante6.C && A.sante6.C.ACTIONS) || {};
const ACTION = {
  etat: ACT.DIRECTION_ETAT || 'sante_direction.etat', ordonnance: ACT.DIRECTION_ORDONNANCE || 'sante_direction.ordonnance',
  corrige: ACT.DIRECTION_CORRIGE || 'sante_direction.corrige', relu: ACT.DIRECTION_RELU || 'sante_direction.relu',
  choisir: ACT.DIRECTION_CHOISIR || 'sante_direction.choisir'          // ajoutée par ce lot (voir rapports/lot9_direction.md)
};
const ONGLETS = [['cartes', 'Cartes à compléter'], ['horizon', 'Saisies Horizon'], ['regles', 'Règles'], ['doses', 'Doses à relire']];
const uid = p => (A.sante6 && A.sante6.outils && A.sante6.outils.uid ? A.sante6.outils.uid(p) : p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
const escL = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

let E = null;                 // dernier état lu
let onglet = 'cartes';
let panneau = null;           // photo en cours d'envoi : {cle, genre, carte, question, photo}

/* ---------- compteurs et vue (fonctions pures : testées sans écran) ---------- */
function compteurs(e) {
  if (!e) return {cartes: 0, horizon: 0, regles: 0, doses: 0};
  const sansPhoto = (e.ordonnances || []).filter(x => !x.photos).length;
  const regles = (e.reglages_qk || []).filter(r => !r.choisi && !r.decide).length + (e.seuils_manquants || []).filter(s => !s.choisi).length;
  return {cartes: (e.a_completer || []).length + sansPhoto, horizon: (e.annexe_e || []).filter(x => !x.corrige).length,
    regles, doses: (e.relecture || []).filter(x => !x.relu).length};
}
function bandeauOuverture(e, esc) {
  const n = (e.relecture || []).length, ok = (e.relecture || []).filter(x => x.relu).length;
  if (!n) return `<div class="alert w sd-ouv"><b>Ouverture aux salariés : pas possible.</b> La table des doses n'est pas arrivée.</div>`;
  if (ok < n) return `<div class="alert w sd-ouv"><b>Ouverture aux salariés : pas encore.</b> Il reste ${n - ok} carte${n - ok > 1 ? 's' : ''} à relire (${ok} sur ${n}).</div>`;
  return `<div class="alert o sd-ouv"><b>Toutes les cartes sont relues.</b> L'ouverture aux salariés est possible, avec ton accord écrit.</div>`;
}
function vueOnglets(e, cur, esc) {
  const c = compteurs(e);
  return `<div class="chips sd-onglets" role="tablist">${ONGLETS.map(([k, t]) => `<button type="button" class="chip" role="tab" data-onglet="${k}" aria-pressed="${cur === k}">${esc(t)}${c[k] ? ` <span class="etiq ${k === 'doses' || k === 'horizon' ? 'orange' : 'jaune'}">${c[k]}</span>` : ' <span class="etiq vert">✓</span>'}</button>`).join('')}</div>`;
}
function ligneAppel(x, esc) { return x ? `<p class="sd-appel">${esc(x)}</p>` : ''; }
function vueCartes(e, esc) {
  const ac = e.a_completer || [], od = e.ordonnances || [];
  let h = `<div class="alert i">Prends en photo chaque ordonnance et envoie-la ici. Elle sert au <b>registre d'élevage</b>. La photo est rangée dans le dossier « Ordonnances » du Drive${e.depot_ordonnances ? ' (' + esc(e.depot_ordonnances) + ')' : ''}.</div>`;
  h += `<h3 class="bloc">Cartes encore « à compléter » (${ac.length})</h3>`;
  h += ac.length ? ac.map(x => `<div class="card sd-carte" data-carte="${esc(x.carte)}"><h4>${esc(x.carte)}${x.nom ? ' · ' + esc(x.nom) : ''}</h4>
      <p><b>Ce qui manque :</b> ${esc(x.manque)}</p>${x.question ? `<p class="mut">Question liée : ${esc(x.question)}</p>` : ''}${ligneAppel(x.appel, esc)}
      ${statutPhoto(x, esc)}${boutonPhoto('carte', x.carte, esc)}${panneauPhoto('carte', x.carte, esc)}</div>`).join('')
    : '<p class="mut">Aucune carte à compléter. 👍</p>';
  h += `<h3 class="bloc">Ordonnances à photographier (${od.length})</h3>`;
  h += od.length ? od.map(x => `<div class="card sd-ord" data-ord="${esc(x.id || x.carte)}"><h4>${esc(x.carte || x.id)}${x.produit ? ' · ' + esc(x.produit) : ''}</h4>
      <p>${esc(x.texte)}</p>${statutPhoto(x, esc)}${boutonPhoto('ord', x.id || x.carte, esc)}${panneauPhoto('ord', x.id || x.carte, esc)}</div>`).join('')
    : '<p class="mut">Aucune ordonnance à photographier.</p>';
  return h;
}
function statutPhoto(x, esc) {
  return x.photos ? `<p class="sd-recue">✓ ${x.photos} photo${x.photos > 1 ? 's' : ''} reçue${x.photos > 1 ? 's' : ''}${x.photo_le ? ' (' + esc(x.photo_le) + ')' : ''}</p>` : '<p class="sd-manque">Pas encore de photo.</p>';
}
function boutonPhoto(genre, cle, esc) {
  return `<div class="btns"><button class="btn p" type="button" data-photo="${esc(cle)}" data-genre="${genre}">${APN} J'envoie la photo de l'ordonnance</button></div>`;
}
function panneauPhoto(genre, cle, esc) {
  if (!panneau || panneau.cle !== cle || panneau.genre !== genre) return '';
  return `<div class="sd-panneau"><img alt="Photo de l'ordonnance" src="${esc(panneau.photo.dataUrl || '')}">
    <label for="sdRem">Un mot (si besoin)</label><input id="sdRem" class="champ" type="text" maxlength="200" data-remarque placeholder="ex. 2 pages">
    <div class="btns deux"><button class="btn ok" type="button" data-envoyer-photo>Envoyer</button><button class="btn" type="button" data-annuler-photo>Reprendre</button></div></div>`;
}
function vueHorizon(e, esc) {
  const l = e.annexe_e || [];
  let h = `<div class="alert i">Ces saisies sont fausses dans Horizon. Corrige-les dans Horizon, puis coche « Corrigé ».</div>`;
  h += l.length ? l.map(x => `<div class="card sd-e ${x.corrige ? 'sd-fait' : ''}" data-e="${esc(x.id)}"><h4>${esc(x.produit || x.id)}${x.animal ? ' · vache ' + esc(x.animal) : ''}</h4>
      ${x.saisie ? `<p><b>Saisi :</b> ${esc(x.saisie)}</p>` : ''}${x.faux ? `<p><b>Pourquoi c'est faux :</b> ${esc(x.faux)}</p>` : ''}
      ${x.a_corriger ? `<p class="sd-corr"><b>À faire :</b> ${esc(x.a_corriger)}</p>` : ''}${x.note ? `<p class="mut">${esc(x.note)}</p>` : ''}
      <div class="btns"><button class="btn ${x.corrige ? 'ok' : ''}" type="button" data-corrige="${esc(x.id)}" data-etat="${x.corrige ? 1 : 0}" aria-pressed="${!!x.corrige}">${x.corrige ? '✓ Corrigé' + (x.corrige_par ? ' par ' + esc(x.corrige_par) : '') + (x.corrige_le ? ' · ' + esc(x.corrige_le) : '') : 'Pas encore corrigé : toucher quand c\'est fait'}</button></div></div>`).join('')
    : '<p class="mut">Aucune saisie à corriger.</p>';
  return h;
}
function vueRegles(e, esc, kevin) {
  const qk = e.reglages_qk || [], sm = e.seuils_manquants || [], sr = e.questions || [];
  let h = kevin ? '<div class="alert i">Touche ton choix : il est enregistré tout de suite. Tant que tu ne choisis pas, la règle en vigueur reste appliquée.</div>'
    : '<div class="alert w">Seul Kevin choisit une règle. Tu peux la lire.</div>';
  h += `<h3 class="bloc">Questions de Kevin (${qk.length + sr.length})</h3>`;
  h += qk.map(r => `<div class="card sd-qk" data-qk="${esc(r.id)}"><h4>${esc(r.id)} · ${esc(r.titre)}</h4>
      ${r.question && r.question !== r.titre ? `<p>${esc(r.question)}</p>` : ''}
      <p class="sd-vigueur"><b>Règle en vigueur :</b> ${esc(r.texte_en_vigueur || r.en_vigueur || '—')}</p>
      ${r.decide ? `<p class="sd-recue">✓ Décidé par Kevin${r.decide.le ? ' le ' + esc(String(r.decide.le).split('-').reverse().join('/')) : ''}. Tu peux encore changer :</p>` : ''}
      <div class="sd-choix">${[{code: '', libelle: 'Garder la règle en vigueur'}].concat(r.options || []).map(o => `<button type="button" class="chip" data-qk-choix="${esc(r.id)}" data-code="${esc(o.code)}" aria-pressed="${String(r.choisi || '') === String(o.code)}"${kevin ? '' : ' disabled'}>${o.code ? '<b>' + esc(o.code) + '</b> · ' : ''}${esc(o.libelle)}</button>`).join('')}</div>
      ${r.en_attendant && !r.decide ? `<p class="mut">En attendant : ${esc(r.en_attendant)}</p>` : ''}</div>`).join('');
  h += sr.map(q => `<div class="card sd-qk"><h4>${esc(q.id)}</h4><p>${esc(q.question)}</p>${q.regle_en_vigueur ? `<p class="sd-vigueur"><b>Règle en vigueur :</b> ${esc(q.regle_en_vigueur)}</p>` : ''}
      ${q.proposition ? `<p><b>Proposition :</b> ${esc(q.proposition)}</p>` : ''}${q.en_attendant ? `<p class="mut">En attendant : ${esc(q.en_attendant)}</p>` : ''}
      <p class="mut">La réponse passe par l'ordonnance ou par la carte, pas par un réglage.</p></div>`).join('');
  if (!qk.length && !sr.length) h += '<p class="mut">Aucune question en attente.</p>';
  h += `<h3 class="bloc">Seuils manquants des fiches troupeau (${sm.length})</h3>`;
  h += sm.length ? sm.map(s => `<div class="card sd-seuil" data-seuil="${esc(s.id)}"><h4>${esc(s.fiche)} · ${esc(s.titre)}</h4>
      <p>${esc(s.question || 'Aucun seuil n\'est écrit dans la fiche. À partir de quel chiffre l\'appli doit-elle alerter ?')}</p>
      ${s.texte_source ? `<p class="mut">Texte de la fiche : ${esc(s.texte_source)}</p>` : ''}
      ${s.options && s.options.length ? `<div class="sd-choix">${s.options.map(o => `<button type="button" class="chip" data-seuil-choix="${esc(s.id)}" data-code="${esc(o.code)}" data-orange="${o.orange === null || o.orange === undefined ? '' : esc(o.orange)}" data-rouge="${o.rouge === null || o.rouge === undefined ? '' : esc(o.rouge)}" data-jours="${o.jours === null || o.jours === undefined ? '' : esc(o.jours)}" aria-pressed="${!!(s.choisi && String(s.choisi.choix) === String(o.code))}"${kevin ? '' : ' disabled'}>${esc(o.libelle)}</button>`).join('')}</div>` : ''}
      ${kevin ? `<div class="sd-chiffres"><label>Orange à partir de <input class="champ" type="text" inputmode="decimal" data-orange value="${s.choisi && s.choisi.orange !== null ? esc(s.choisi.orange) : ''}"></label>
        <label>Rouge à partir de <input class="champ" type="text" inputmode="decimal" data-rouge value="${s.choisi && s.choisi.rouge !== null ? esc(s.choisi.rouge) : ''}"></label>
        ${s.jours_demande ? `<label>En combien de jours <input class="champ" type="text" inputmode="numeric" data-jours value="${s.choisi && s.choisi.jours !== null && s.choisi.jours !== undefined ? esc(s.choisi.jours) : ''}"></label>` : ''}
        <button class="btn" type="button" data-seuil-chiffres="${esc(s.id)}">Enregistrer ces chiffres</button></div>` : ''}
      ${s.choisi ? `<p class="sd-recue">✓ Choisi${s.choisi.orange !== null ? ' · orange ' + esc(s.choisi.orange) : ''}${s.choisi.rouge !== null ? ' · rouge ' + esc(s.choisi.rouge) : ''}${s.choisi.jours !== null && s.choisi.jours !== undefined ? ' · en ' + esc(s.choisi.jours) + ' jour' + (Number(s.choisi.jours) > 1 ? 's' : '') : ''}</p>`
        + (s.jours_demande && (s.choisi.orange !== null || s.choisi.rouge !== null) && (s.choisi.jours === null || s.choisi.jours === undefined) ? '<p class="sd-manque">Il manque « en combien de jours » : la fiche ne s\'allume pas encore.</p>' : '')
        : '<p class="sd-manque">Pas de seuil : la fiche ne s\'allume pas toute seule.</p>'}</div>`).join('')
    : '<p class="mut">Tous les seuils sont écrits ou choisis.</p>';
  return h;
}
function vueDoses(e, esc, kevin) {
  const l = e.relecture || [], n = l.length, ok = l.filter(x => x.relu).length, pct = n ? Math.round(ok * 100 / n) : 0;
  let h = `<div class="alert i">Relis la dose de chaque carte avec le PDF. Quand c'est bon, touche « Relu ». <b>Toutes</b> les cartes doivent être relues avant d'ouvrir la v6 aux salariés.</div>
    <div class="sd-barre" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${ok}"><span style="width:${pct}%"></span></div><p class="mut">${ok} carte${ok > 1 ? 's' : ''} relue${ok > 1 ? 's' : ''} sur ${n}.</p>`;
  if (!kevin) h += '<div class="alert w">Seul Kevin coche « Relu ».</div>';
  h += l.length ? l.map(x => `<div class="li ${x.relu ? 'li-vert' : 'li-orange'} sd-d" data-d="${esc(x.carte)}"><div class="t"><b>${esc(x.carte)}${x.nom ? ' · ' + esc(x.nom) : ''}</b>
      <small>${x.lignes} ligne${x.lignes > 1 ? 's' : ''} de dose${x.relu ? ' · relue' + (x.relu_par ? ' par ' + esc(x.relu_par) : '') + (x.relu_le ? ' le ' + esc(x.relu_le) : '') : ''}</small></div>
      <div class="sd-d-b"><button class="btn petit" type="button" data-voir="${esc(x.carte)}">Voir la carte</button>
      <button class="btn petit ${x.relu ? 'ok' : 'p'}" type="button" data-relu="${esc(x.carte)}" data-etat="${x.relu ? 1 : 0}" aria-pressed="${!!x.relu}"${kevin ? '' : ' disabled'}>${x.relu ? '✓ Relu' : 'Relu'}</button></div></div>`).join('')
    : '<p class="mut">La table des doses n\'est pas encore arrivée.</p>';
  return h;
}
function vue(e, cur, esc, kevin) {
  if (!e) return '<p class="mut">Chargement…</p>';
  const corps = {cartes: vueCartes, horizon: vueHorizon, regles: (x, s) => vueRegles(x, s, kevin), doses: (x, s) => vueDoses(x, s, kevin)}[cur] || vueCartes;
  return bandeauOuverture(e, esc) + vueOnglets(e, cur, esc) + `<div class="sd-corps">${corps(e, esc)}</div>`;
}

/* ---------- écran ---------- */
function brancher(el, ctx) {
  const esc = ctx.esc || escL, kevin = ctx.utilisateur && ctx.utilisateur.role === 'kevin';
  const msg = (t, n = 'o') => { const z = el.querySelector('.sd-msg'); if (z) z.innerHTML = t ? `<div class="alert ${n}" role="status">${esc(t)}</div>` : ''; };
  const dessiner = () => { el.querySelector('.sd-vue').innerHTML = vue(E, onglet, esc, kevin); };
  const recharger = async () => {
    try { E = await ctx.api(ACTION.etat, {}); } catch (x) { E = E || null; el.querySelector('.sd-vue').innerHTML = `<div class="alert b">${esc(x.message)}</div>`; return; }
    dessiner();
  };
  const ecrire = async (b, action, donnees, ok) => {
    b.disabled = true;
    try { const r = await ctx.api(action, {...donnees, _ecriture: true}); if (r && r.enAttente) msg('Pas de réseau : gardé, il partira au retour du réseau.', 'w'); else msg(ok, 'o'); await recharger(); return r; }
    catch (x) { msg(x.message, 'b'); b.disabled = false; }
  };
  el.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.onglet) { onglet = b.dataset.onglet; panneau = null; msg(''); dessiner(); return; }
    if (b.dataset.photo) {
      try { const ph = await ctx.photo(); if (ph) { panneau = {cle: b.dataset.photo, genre: b.dataset.genre, photo: ph}; dessiner(); const p = el.querySelector('.sd-panneau'); if (p) p.scrollIntoView({block: 'center'}); } }
      catch (x) { msg('Photo impossible : ' + x.message, 'b'); }
      return;
    }
    if (b.dataset.annulerPhoto !== undefined) { panneau = null; dessiner(); return; }
    if (b.dataset.envoyerPhoto !== undefined && panneau) {
      const rem = (el.querySelector('[data-remarque]') || {}).value || '', p = panneau;
      const d = {id: uid('o'), photo: {base64: p.photo.base64, type: p.photo.type}, remarque: rem, _file: true};
      if (p.genre === 'carte') d.carte = p.cle; else { const o = ((E || {}).ordonnances || []).find(x => (x.id || x.carte) === p.cle) || {}; d.carte = o.carte || p.cle; d.question = o.id || ''; }
      panneau = null;
      await ecrire(b, ACTION.ordonnance, d, 'Photo envoyée. Merci.');
      return;
    }
    if (b.dataset.corrige) { await ecrire(b, ACTION.corrige, {ligne: b.dataset.corrige, corrige: b.dataset.etat !== '1'}, b.dataset.etat === '1' ? 'Remis « pas encore corrigé ».' : 'Noté : corrigé dans Horizon.'); return; }
    if (b.dataset.relu) { await ecrire(b, ACTION.relu, {carte: b.dataset.relu, relu: b.dataset.etat !== '1'}, b.dataset.etat === '1' ? 'Carte remise à relire.' : 'Carte relue.'); return; }
    if (b.dataset.voir) { ctx.aller('sante', {carte: b.dataset.voir}); return; }
    if (b.dataset.qkChoix) { await ecrire(b, ACTION.choisir, {qk: b.dataset.qkChoix, code: b.dataset.code}, b.dataset.code ? 'Choix enregistré : ' + b.dataset.qkChoix + ' = ' + b.dataset.code + '.' : 'Règle en vigueur gardée pour ' + b.dataset.qkChoix + '.'); return; }
    if (b.dataset.seuilChoix) {
      const d = {declencheur: b.dataset.seuilChoix, choix: b.dataset.code}; if (b.dataset.orange !== '') d.orange = b.dataset.orange; if (b.dataset.rouge !== '') d.rouge = b.dataset.rouge;
      if (b.dataset.jours) d.jours = b.dataset.jours;
      await ecrire(b, ACTION.choisir, d, 'Seuil enregistré.'); return;
    }
    if (b.dataset.seuilChiffres) {
      const c = b.closest('.sd-seuil'), o = c.querySelector('[data-orange]').value, r = c.querySelector('[data-rouge]').value;
      const cj = c.querySelector('[data-jours]'), jt = cj ? cj.value.trim() : '';
      const n = x => { const v = ctx.num ? ctx.num(x) : Number(String(x).replace(',', '.')); return v === null || v === undefined || isNaN(v) ? null : v; };
      if (o !== '' && n(o) === null) { msg('Orange : écris un chiffre.', 'b'); return; }
      if (r !== '' && n(r) === null) { msg('Rouge : écris un chiffre.', 'b'); return; }
      if (o !== '' && r !== '' && n(r) < n(o)) { msg('Le rouge doit être plus haut que l\'orange.', 'b'); return; }
      const j = jt === '' ? null : n(jt);
      if (jt !== '' && (j === null || j !== Math.round(j) || j < 1 || j > 366)) { msg('En combien de jours : écris un nombre entier (1 à 366).', 'b'); return; }
      if (cj && (o !== '' || r !== '') && j === null) { msg('Écris aussi en combien de jours (ex. 7).', 'b'); return; }
      const vide = o === '' && r === '' && j === null;
      await ecrire(b, ACTION.choisir, {declencheur: b.dataset.seuilChiffres, orange: o === '' ? null : n(o), rouge: r === '' ? null : n(r), jours: j}, vide ? 'Seuil effacé.' : 'Seuil enregistré.'); return;
    }
  });
  return recharger;
}

A.modules.sante_direction = {
  titre: 'Santé · à régler',
  icone: IC('<path d="M12 3l8 3v6c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
  groupe: 'sante',
  roles: ['salarie', 'kevin'],
  css: true,
  /* v0.6.0 : lue par voit() AVANT le raccourci « Kevin voit tout ». Visible seulement si la santé v6 est ouverte pour la personne
     (sante.v6.ouvert_pour ; « non » la cache aussi à Kevin) ET si elle est de la direction : Kevin, ou un prénom du réglage
     sante.v6.direction (défaut Xavier), qu'il soit salarié ou responsable. Les autres salariés ne la voient jamais, même cochée.
     Même règle côté serveur : mod_sante_direction_ouvert_ (Sante6Direction.gs). */
  ouvertPour(ctx) {
    const S = A.sante6, u = (ctx && ctx.utilisateur) || {};
    if (S && typeof S.ouvertPour === 'function') { if (!S.ouvertPour(ctx)) return false; }
    else if (S && S.C && typeof S.C.ouvert === 'function' && (u.prenom || u.role)) {      // écrans v6 pas chargés : même règle (contrat)
      if (!S.C.ouvert(ctx && typeof ctx.reglage === 'function' ? ctx.reglage('sante.v6.ouvert_pour', '') : '', u.prenom, u.role)) return false;
    }
    if (!u.prenom && !u.role) return true;                     // page de test sans personne connectée
    if (u.role === 'kevin') return true;
    const v = ctx && typeof ctx.reglage === 'function' ? ctx.reglage('sante.v6.direction', '') : '';
    return !!(S && S.C && typeof S.C.direction === 'function' && S.C.direction(v, u.prenom, u.role));
  },
  tuile() { return {titre: 'Santé · à régler', sous: 'cartes à compléter, saisies Horizon, règles, doses à relire', etat: E ? (() => { const c = compteurs(E); const n = c.cartes + c.horizon + c.doses; return n ? n + ' à faire' : ''; })() : ''}; },
  async alertes() { return []; },
  async rendre(el, ctx) {
    onglet = (ctx.params && ctx.params.onglet && ONGLETS.some(o => o[0] === ctx.params.onglet)) ? ctx.params.onglet : onglet;
    el.innerHTML = `<h2>Santé · à régler</h2><p class="mut">Pour Kevin et Xavier. Les salariés ne voient pas cet écran.</p><div class="sd-msg" aria-live="polite"></div><div class="sd-vue"><p class="mut">Chargement…</p></div>`;
    const recharger = brancher(el, ctx);
    await recharger();
  },
  /* démo : tout est inventé (marqué FAUX / exemple) ; l'état vit en mémoire */
  demo: (() => {
    const D = {
      a_completer: [{carte: 'X-03', nom: 'FAUX · exemple', manque: 'FAUX : produit, dose, durée, délais', question: 'QK-05', appel: 'appeler Kevin ou Xavier ; s\'ils sont absents, demander conseil au vétérinaire par téléphone', photos: 0, photo_le: ''}],
      ordonnances: [{id: 'O-01', carte: 'X-03', produit: 'FAUX', texte: 'FAUX : ordonnance à photographier pour le registre d\'élevage', photos: 0, photo_le: ''}],
      annexe_e: [{id: 'E-01', produit: 'FAUX produit', animal: '9901', saisie: 'FAUX : dose saisie « 20 cc »', faux: 'FAUX : unité fausse', a_corriger: 'FAUX : saisir l\'unité exacte', note: '', corrige: false, corrige_par: '', corrige_le: '', remarque: ''}],
      reglages_qk: [{id: 'QK-02', cle: 'sante.v6.qk02', titre: 'FAUX · Limite par point d\'injection ?', question: '', en_vigueur: 'B', texte_en_vigueur: 'FAUX : sans limite par point', en_attendant: 'FAUX', options: [{code: 'A', libelle: 'FAUX : 5 mL au plus par point'}, {code: 'B', libelle: 'FAUX : sans limite'}], choisi: ''}],
      questions: [], seuils_manquants: [{id: 'T-X/d1', fiche: 'T-X', titre: 'FAUX · cas sur une durée', question: '', texte_source: 'FAUX : pas de chiffre écrit', page_pdf: 0, jours_demande: true, options: [], choisi: null}],
      relecture: [{carte: 'X-01', nom: 'FAUX', lignes: 2, relu: false, relu_par: '', relu_le: ''}, {carte: 'X-02', nom: 'FAUX', lignes: 1, relu: false, relu_par: '', relu_le: ''}],
      depot_ordonnances: 'dossier Ordonnances (exemple)'
    };
    const maintenant = () => new Date().toLocaleDateString('fr-FR', {day: '2-digit', month: '2-digit'});
    return {
      etat: () => JSON.parse(JSON.stringify(D)),
      ordonnance: d => { [D.a_completer, D.ordonnances].forEach(l => l.forEach(x => { if (x.carte === d.carte) { x.photos++; x.photo_le = maintenant(); } })); return {enregistre: true, fichier: 'demo'}; },
      corrige: (d, ctx) => { const x = D.annexe_e.find(y => y.id === d.ligne); if (x) { x.corrige = d.corrige !== false; x.corrige_par = x.corrige ? ctx.utilisateur.prenom : ''; x.corrige_le = x.corrige ? maintenant() : ''; } return {enregistre: true}; },
      relu: (d, ctx) => { const x = D.relecture.find(y => y.carte === d.carte); if (x) { x.relu = d.relu !== false; x.relu_par = x.relu ? ctx.utilisateur.prenom : ''; x.relu_le = x.relu ? maintenant() : ''; } return {enregistre: true}; },
      choisir: d => {
        if (d.qk) { const r = D.reglages_qk.find(y => y.id === d.qk); if (r) r.choisi = d.code || ''; return {enregistre: true}; }
        const s = D.seuils_manquants.find(y => y.id === d.declencheur), vide = v => v === null || v === undefined || v === '';
        if (s) s.choisi = (vide(d.orange) && vide(d.rouge) && vide(d.jours) && !d.choix) ? null : {choix: d.choix || '', orange: vide(d.orange) ? null : d.orange, rouge: vide(d.rouge) ? null : d.rouge, jours: vide(d.jours) ? null : d.jours};
        return {enregistre: true};
      }
    };
  })()
};
A.modules.sante_direction._test = {compteurs, vue, vueCartes, vueHorizon, vueRegles, vueDoses, bandeauOuverture, ACTION, ONGLETS, escL};
})();
