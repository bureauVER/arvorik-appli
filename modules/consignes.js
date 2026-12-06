/* Arvorik v0.5 – module « Consignes » : photo + message (écrit ou dicté) + personne + jour.
   TOUT LE MONDE peut en créer. La consigne apparaît dans « Ma journée » de la personne ce jour-là (apps-script/Consignes.gs).
   Urgente = rouge : message tout de suite à la personne (dans ses heures de travail).
   Dictée : Web Speech API du téléphone (ctx.dicter) ; sans elle, on écrit.
   Ouverture pré-remplie (assistant, liens) : ctx.aller('consignes', {nouveau: 1, pour: 'Matteo', texte: '…', jour: 'AAAA-MM-JJ'}).
   Création directe (assistant) : ctx.api('consignes.creer', {pour, jour, texte, urgent, _ecriture: true}).
   Base pas encore à jour (API v0.4, sans consignes.*) : carte « attend la mise à jour du serveur » ; la consigne part
   en MESSAGE à la personne (texte seulement, pas de photo) en attendant. */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const MICRO = IC('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>');
const APN = IC('<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6l2-3h4l2 3"/>');
const isoDe = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const demain = () => { const d = new Date(); d.setDate(d.getDate() + 1); return isoDe(d); };
const fr = iso => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : String(iso || ''); };

let L = null;                 // dernière liste lue
let attente = false;          // base v0.4 : consignes.* inconnues → envoi par message
let onglet = 'pour_moi';

function couleur(c, auj) {
  if (c.statut === 'annulée') return 'vert';
  if (c.fait) return 'vert';
  if (c.urgent) return 'rouge';
  if (c.jour < auj) return 'orange';
  if (c.jour > auj) return 'bleu';
  return 'jaune';
}
function ligne(ctx, c, auj, avecActions) {
  const {esc} = ctx, coul = couleur(c, auj);
  const etat = c.statut === 'annulée' ? 'annulée' : c.fait ? 'faite' + (c.faitPar ? ' par ' + c.faitPar : '') + (c.faitHeure ? ' à ' + c.faitHeure : '') : c.jour > auj ? 'pour le ' + fr(c.jour) : c.jour < auj ? 'du ' + fr(c.jour) + ', pas encore faite' : 'aujourd\'hui, à faire';
  return `<div class="li li-${coul} cs-l" data-c="${esc(c.id)}"><div class="t"><b>${esc(c.texte)}</b>
    <small>${c.deMoi ? 'pour ' + esc(c.pour === 'tous' ? 'tout le monde' : c.pour) : 'de ' + esc(c.de) + (c.pour === 'tous' ? ' pour tout le monde' : '')} · ${esc(etat)}${c.urgent ? ' · <span class="etiq rouge">urgent</span>' : ''}</small>
    ${c.photo ? `<div class="cs-ph" data-ph="${esc(c.id)}"></div>` : ''}</div>
    <div class="cs-b">${c.photo ? `<button class="btn petit" type="button" data-photo-voir="${esc(c.id)}">Photo</button>` : ''}
    ${avecActions && !c.fait && c.statut !== 'annulée' && c.moi ? `<button class="btn petit ok" type="button" data-fait="${esc(c.id)}">✓ Fait</button>` : ''}
    ${avecActions && !c.fait && c.statut !== 'annulée' && (c.deMoi || (L && L.responsable)) ? `<button class="btn petit" type="button" data-annuler="${esc(c.id)}">Annuler</button>` : ''}</div></div>`;
}

function formulaire(ctx, p) {
  const {esc} = ctx, auj = ctx.aujourdhui, moi = ctx.utilisateur.prenom;
  const pers = ctx.personnes().filter(x => x.role !== 'nutritionniste').map(x => x.prenom);
  const p0 = p.pour || p.a || '';
  const pour = p0 ? (pers.find(x => x.toLowerCase() === String(p0).toLowerCase()) || String(p0)) : '';
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(p.jour || '') ? p.jour : auj;
  return `<div class="card cs-form"><h3>Nouvelle consigne</h3>
    <label for="csPour">Pour qui ?</label>
    <select id="csPour" class="champ" name="pour"><option value="">— choisir —</option><option value="tous"${pour === 'tous' ? ' selected' : ''}>Tout le monde</option>${attente ? '' : `<option value="salarie"${pour === 'salarie' ? ' selected' : ''}>Les salariés</option><option value="chauffeur"${pour === 'chauffeur' ? ' selected' : ''}>Le chauffeur du jour</option>`}
      ${pers.map(x => `<option${x === pour ? ' selected' : ''}>${esc(x)}</option>`).join('')}${pour && !['tous', 'salarie', 'chauffeur'].includes(pour) && !pers.includes(pour) ? `<option selected>${esc(pour)}</option>` : ''}</select>
    <label>Quel jour ?</label>
    <div class="chips cs-jours"><button type="button" class="chip" data-jour="${auj}" aria-pressed="${jour === auj}">Aujourd'hui</button><button type="button" class="chip" data-jour="${demain()}" aria-pressed="${jour === demain()}">Demain</button>
      <input type="date" class="champ cs-date" name="jour" value="${esc(jour)}" min="${auj}" aria-label="Autre jour"></div>
    <label for="csTexte">Message</label>
    <textarea id="csTexte" name="texte" rows="3" maxlength="1000" placeholder="Ce que la personne doit faire ou savoir">${esc(p.texte || '')}</textarea>
    ${ctx.dicteePossible() ? `<div class="btns"><button class="btn" type="button" data-dicter>${MICRO} Dicter le message</button></div>` : '<p class="mut cs-nodicte">Dictée pas possible sur ce téléphone : écris le message (ou utilise le micro du clavier).</p>'}
    ${attente ? '<p class="mut">Photo : possible après la mise à jour du serveur.</p>' : `<label>Photo (si ça aide)</label>
    <div class="cs-photo"></div>
    <div class="btns"><button class="btn" type="button" data-prendre>${APN} Prendre une photo</button></div>`}
    <label class="cs-urgent"><input type="checkbox" name="urgent"> <span><b>Urgent</b> : en rouge, et un message tout de suite à la personne (dans ses heures de travail)</span></label>
    <div class="btns"><button class="btn p" type="button" data-envoyer>${attente ? 'Envoyer en message' : 'Envoyer la consigne'}</button></div>
    <div class="cs-msg" role="status"></div>
    <p class="mut">La consigne arrive dans « Ma journée » de ${pour && !['tous', 'salarie', 'chauffeur'].includes(pour) ? esc(pour) : 'la personne'} le jour choisi${moi ? '' : ''}.</p></div>`;
}

function dessiner(el, ctx, p) {
  const {esc} = ctx, auj = (L && L.aujourdhui) || ctx.aujourdhui;
  const n = L ? L.pourMoi.filter(c => !c.fait).length : 0;
  const onglets = [['pour_moi', 'Pour moi' + (n ? ' (' + n + ')' : '')], ['par_moi', 'Données par moi']].concat(L && L.responsable ? [['toutes', 'Toutes']] : []);
  let liste = '';
  if (!L) liste = '<p class="mut">Chargement…</p>';
  else if (onglet === 'pour_moi') liste = (L.pourMoi.map(c => ligne(ctx, c, auj, true)).join('') || '<div class="li li-vert"><div class="t"><b>Aucune consigne pour toi aujourd\'hui.</b></div></div>')
    + (L.aVenir.length ? '<h3 class="bloc">À venir</h3>' + L.aVenir.map(c => ligne(ctx, c, auj, false)).join('') : '');
  else if (onglet === 'par_moi') liste = L.parMoi.map(c => ligne(ctx, c, auj, true)).join('') || '<p class="mut">Tu n\'as pas encore donné de consigne.</p>';
  else liste = L.toutes.map(c => ligne(ctx, c, auj, true)).join('') || '<p class="mut">Aucune consigne ces 15 derniers jours.</p>';
  if (attente) {
    el.innerHTML = `<h2>Consignes</h2>${ctx.carteMajServeur('ta consigne part en message à la personne (texte seulement). Elle arrivera dans « Ma journée » après la mise à jour.')}
      <div class="cs-grille"><div>${formulaire(ctx, p)}</div></div>`;
    return;
  }
  el.innerHTML = `<h2>Consignes</h2>
    <div class="cs-grille"><div>${formulaire(ctx, p)}</div>
    <div><div class="chips cs-onglets">${onglets.map(([k, t]) => `<button type="button" class="chip" data-onglet="${k}" aria-pressed="${onglet === k}">${esc(t)}</button>`).join('')}</div>
    <div class="cs-liste">${liste}</div></div></div>`;
}

function brancher(el, ctx, p) {
  const etat = {photo: null, dicte: false};
  const msg = (t, n = 'o') => { const z = el.querySelector('.cs-msg'); if (z) z.innerHTML = t ? `<div class="alert ${n}">${ctx.esc(t)}</div>` : ''; };
  const garderForm = () => { const f = el.querySelector('.cs-form'); if (!f) return p; return {...p, pour: f.querySelector('[name=pour]').value, jour: f.querySelector('[name=jour]').value, texte: f.querySelector('[name=texte]').value}; };
  const montrerPhoto = () => { const z = el.querySelector('.cs-photo'); if (!z) return; z.innerHTML = etat.photo ? `<div class="cs-apercu"><img alt="Photo jointe" src="${etat.photo.dataUrl}"><button class="btn petit" type="button" data-retirer>Retirer la photo</button></div>` : ''; };
  const recharger = async () => {
    if (!attente) { try { L = await ctx.api('consignes.liste', {}); } catch (e) { if (ctx.actionAbsente(e)) attente = true; else msg(e.message, 'b'); } }
    const f = garderForm(); dessiner(el, ctx, f); montrerPhoto();
  };
  el.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.onglet) { onglet = b.dataset.onglet; const f = garderForm(); dessiner(el, ctx, f); montrerPhoto(); return; }
    if (b.dataset.jour) { el.querySelector('[name=jour]').value = b.dataset.jour; el.querySelectorAll('[data-jour]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); return; }
    if (b.dataset.dicter !== undefined) {
      const zone = el.querySelector('[name=texte]'), avant = zone.value;
      b.disabled = true; b.lastChild.textContent = ' J\'écoute… parle maintenant';
      try {
        const t = await ctx.dicter({surPartiel: x => { zone.value = (avant ? avant + ' ' : '') + x; }});
        if (t) { zone.value = (avant ? avant + ' ' : '') + t; etat.dicte = true; }
      } catch (x) { msg(x.message, 'w'); }
      finally { b.disabled = false; b.lastChild.textContent = ' Dicter le message'; }
      return;
    }
    if (b.dataset.prendre !== undefined) {
      try { const ph = await ctx.photo(); if (ph) { etat.photo = ph; montrerPhoto(); } } catch (x) { msg('Photo impossible : ' + x.message, 'b'); }
      return;
    }
    if (b.dataset.retirer !== undefined) { etat.photo = null; montrerPhoto(); return; }
    if (b.dataset.envoyer !== undefined) {
      const f = garderForm(), urgent = el.querySelector('[name=urgent]').checked;
      if (!f.pour) { msg('Choisis pour qui.', 'b'); return; }
      if (String(f.texte || '').trim().length < 2) { msg('Écris (ou dicte) le message.', 'b'); return; }
      b.disabled = true;
      if (attente) {   // base v0.4 : la consigne part en message
        const jour = f.jour || ctx.aujourdhui;
        try {
          const r = await ctx.messages.envoyer({a: f.pour, texte: (urgent ? 'URGENT – ' : '') + 'Consigne' + (jour !== ctx.aujourdhui ? ' pour le ' + fr(jour) : '') + ' : ' + f.texte.trim()});
          p = {nouveau: 1}; dessiner(el, ctx, p);
          msg(r.enAttente ? 'Pas de réseau : message gardé, il partira au retour du réseau.' : 'Consigne envoyée en message à ' + (f.pour === 'tous' ? 'tout le monde' : f.pour) + '.', r.enAttente ? 'w' : 'o');
        } catch (x) { msg(x.message, 'b'); b.disabled = false; }
        return;
      }
      const d = {pour: f.pour, jour: f.jour || ctx.aujourdhui, texte: f.texte.trim(), urgent, dicte: etat.dicte, _ecriture: true};
      if (etat.photo) { d.photo = {base64: etat.photo.base64, type: etat.photo.type}; d._file = true; }
      try {
        const r = await ctx.api('consignes.creer', d);
        const qui = {tous: 'tout le monde', salarie: 'les salariés', chauffeur: 'le chauffeur du jour'}[f.pour] || f.pour;
        etat.photo = null; etat.dicte = false; p = {nouveau: 1}; onglet = 'par_moi';
        await recharger();
        msg(r.enAttente ? (d._file && navigator.onLine ? 'Consigne pour ' + qui + ' : envoi de la photo en cours…' : 'Pas de réseau : consigne pour ' + qui + ' gardée, elle partira au retour du réseau.') : 'Consigne envoyée à ' + qui + (urgent ? ' (urgent : message envoyé)' : '') + '.', r.enAttente ? 'w' : 'o');
      } catch (x) {
        if (ctx.actionAbsente(x)) { attente = true; const f2 = garderForm(); dessiner(el, ctx, f2); msg('Le serveur n\'est pas encore à jour : touche « Envoyer en message ».', 'w'); return; }
        msg(x.message, 'b'); b.disabled = false;
      }
      return;
    }
    if (b.dataset.fait || b.dataset.annuler) {
      b.disabled = true;
      try { await ctx.api(b.dataset.fait ? 'fait' : 'annuler', {id: b.dataset.fait || b.dataset.annuler, _ecriture: true}); await recharger(); }
      catch (x) { msg(x.message, 'b'); b.disabled = false; }
      return;
    }
    if (b.dataset.photoVoir) {
      const z = el.querySelector(`.cs-ph[data-ph="${CSS.escape(b.dataset.photoVoir)}"]`); if (!z) return;
      if (z.firstChild) { z.replaceChildren(); return; }
      z.textContent = 'Photo…';
      try { const r = await ctx.api('consignes.photo', {id: b.dataset.photoVoir}); z.innerHTML = r.url ? `<img alt="Photo de la consigne" src="${ctx.esc(r.url)}">` : ''; }
      catch (x) { z.textContent = x.message; }
    }
  });
  document.addEventListener('arvorik:envoye', function ev(e) {
    if (!el.isConnected) { document.removeEventListener('arvorik:envoye', ev); return; }
    if (e.detail && e.detail.action === 'consignes.creer') { recharger().then(() => msg('Consigne envoyée (avec la photo).', 'o')); }
  });
  return recharger;
}

A.modules.consignes = {
  titre: 'Consignes',
  icone: IC('<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/>'),
  groupe: 'journee',
  roles: ['salarie', 'chauffeur', 'kevin'],
  css: true,
  saisies: [{titre: 'Nouvelle consigne', sous: 'photo + message (écrit ou dicté) pour quelqu\'un', params: {nouveau: 1}}],
  tuile() { return {titre: 'Consignes', sous: 'donner une consigne : photo + message, pour quelqu\'un, un jour', etat: ''}; },
  async rendre(el, ctx) {
    const p = {...(ctx.params || {})};
    if (p.id) onglet = 'pour_moi';
    dessiner(el, ctx, p);
    const recharger = brancher(el, ctx, p);
    await recharger();
    if (p.nouveau || p.pour || p.a || p.texte) { const t = el.querySelector(p.pour || p.a ? '[name=texte]' : '[name=pour]'); if (t) t.focus(); }
  },
  demo: {
    liste: (d, ctx) => {
      const DJ = A.demoJournee; if (!DJ) throw new Error('Démo : module journee absent.');
      const u = ctx.utilisateur, auj = DJ.auj(), n = DJ.n, resp = DJ.responsable(u);
      const pub = c => ({...c, quand: '', fait: c.statut === 'fait', moi: c.pour === 'tous' || n(c.pour) === n(u.prenom), deMoi: n(c.de) === n(u.prenom)});
      const pourMoi = DJ.E.consignes.filter(c => (c.pour === 'tous' || (c.pour === 'salarie' && ['salarie', 'chauffeur'].includes(u.role)) || n(c.pour) === n(u.prenom)) && c.statut !== 'annulée' && c.jour <= auj && (c.statut !== 'fait' || c.faitJour === auj)).map(pub);
      return {aujourdhui: auj, pourMoi, aVenir: DJ.E.consignes.filter(c => c.jour > auj && (c.pour === 'tous' || n(c.pour) === n(u.prenom))).map(pub),
        parMoi: DJ.E.consignes.filter(c => n(c.de) === n(u.prenom)).slice().reverse().map(pub), toutes: resp ? DJ.E.consignes.slice().reverse().map(pub) : [], responsable: resp, personnes: []};
    },
    creer: (d, ctx) => {
      const DJ = A.demoJournee; if (!DJ) throw new Error('Démo : module journee absent.');
      if (String(d.texte || '').trim().length < 2) throw new Error('Écris (ou dicte) la consigne.');
      const pour = d.pour || d.a;
      if (!pour) throw new Error('Choisis la personne (ou « Tout le monde »).');
      const c = {id: 'cd' + Date.now().toString(36), de: ctx.utilisateur.prenom, pour: pour === 'chauffeur' ? 'Matteo' : pour, jour: d.jour || DJ.auj(), texte: String(d.texte).trim(), photo: !!(d.photo && d.photo.base64), urgent: !!d.urgent, statut: 'à faire', quand: Date.now()};
      DJ.E.consignes.push(c); DJ.garder();
      if (d.urgent) A.socle.demoEtat.messages.push({id: 'm' + c.id, date: Date.now(), de: 'Appli', a: c.pour, texte: 'URGENT : consigne de ' + c.de + ' : ' + c.texte, lien: 'accueil', luPar: []});
      return {consigne: c};
    },
    fait: (d, ctx) => { A.demoJournee.fait(ctx.utilisateur, {tache: 'c:' + d.id, fait: d.fait !== false}); return {id: d.id}; },
    annuler: (d) => { const c = A.demoJournee.E.consignes.find(x => x.id === d.id); if (c) c.statut = 'annulée'; A.demoJournee.garder(); return {id: d.id}; },
    photo: () => ({url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#5A636B"/><text x="160" y="108" font-family="sans-serif" font-size="20" text-anchor="middle" fill="#fff">photo de démonstration</text></svg>')})
  }
};
})();
