/* Arvorik v0.5 – module « Ma journée » : l'ACCUEIL de la personne connectée (le socle l'affiche à la place des tuiles).
   - Tâches du jour (action journee.jour, apps-script/Journee.gs) : postes du planning de Kevin (roles_planning.json),
     tâches de chaque poste, tâches récurrentes, tâches reportées d'hier (orange), consignes reçues ; compteur « faits / total ».
   - Alertes : celles de la base (stockées + calculées par les modules côté Apps Script) et celles des modules du téléphone
     (alertes(ctx) de chaque module, ctx.alertesModules()). Rouge = urgent, orange = en retard, jaune = à faire,
     vert = fait, bleu = en cours (tâche ouverte et pas encore finie).
   - Une tâche « auto » (refus, mélangeuse) se coche toute seule quand l'écran du module dit que c'est fait (sa tuile est « ok »).
   - Mes heures de travail : pas de message automatique en dehors.
   - Base pas encore à jour (API v0.4, sans journee.*) : « mode attente » : carte « attend la mise à jour du serveur »,
     tâches calculées sur le téléphone à partir du planning (ctx.rolesDuJour(), déjà lu par la base v0.4) et des réglages ;
     coches des tâches v0.2 (refus, buvées, bottes…) envoyées par l'action v0.2 « tache », les autres gardées sur le téléphone.
   Aucun prix, aucune donnée vache. Mode démo : moteur de démo partagé (ARVORIK.demoJournee) avec consignes et équipe. */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const COUL = {urgent: 'rouge', retard: 'orange', a_faire: 'jaune', fait: 'vert', en_cours: 'bleu'};
const NOM_ETAT = {urgent: 'Urgent', retard: 'En retard', a_faire: 'À faire', fait: 'Fait', en_cours: 'En cours'};
const fr = iso => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : String(iso || ''); };
const hier = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); };

/* « en cours » (bleu) : tâche ouverte aujourd'hui sur ce téléphone et pas encore faite (rien n'est envoyé) */
const cleEnCours = ctx => 'arvorik_encours_' + ctx.aujourdhui + '_' + ctx.utilisateur.prenom;
const enCours = ctx => { try { return JSON.parse(localStorage.getItem(cleEnCours(ctx)) || '[]'); } catch (e) { return []; } };
const noterEnCours = (ctx, id) => { try { const l = enCours(ctx); if (!l.includes(id)) { l.push(id); localStorage.setItem(cleEnCours(ctx), JSON.stringify(l.slice(-40))); } } catch (e) {} };

let J = null;           // dernière journée lue (mémoire seulement)
const AUTO_ESSAYE = {};  // tâches « auto » déjà vérifiées (une fois par ouverture de l'appli)

/* La page Refus réunit « Auge 6 h » et « Refus de tous les lots » : une seule tâche à l'écran, comptée une fois.
   Les deux restent séparées dans la base : « Fait » et « Annuler » agissent sur les deux. Une seule des deux : comme avant. */
const PAIRE_REFUS = ['auge6h', 'refus'];
const reunies = ctx => !!(A.refusPage && ctx.voit('refus') && J && PAIRE_REFUS.every(id => J.taches.some(t => t.id === id)));
const liees = (ctx, id) => PAIRE_REFUS.includes(id) && reunies(ctx) ? PAIRE_REFUS : [id];
function tachesVues(ctx) {
  const T = J.taches || [];
  if (!reunies(ctx)) return T;
  const [a, r] = PAIRE_REFUS.map(id => T.find(t => t.id === id)), fait = a.fait && r.fait ? {...r.fait, base: !!(a.fait.base || r.fait.base)} : null;
  const reste = [a, r].filter(t => !t.fait), etat = fait ? 'fait' : ['urgent', 'retard'].find(e => reste.some(t => t.etat === e)) || 'a_faire';
  const une = {...r, titre: 'Refus', module: 'refus', fait, etat, urgent: !!(a.urgent || r.urgent), reporteeDe: (reste.find(t => t.reporteeDe) || {}).reporteeDe || ''};
  const ici = T.find(t => PAIRE_REFUS.includes(t.id));
  return T.filter(t => t === ici || !PAIRE_REFUS.includes(t.id)).map(t => t === ici ? une : t);
}
function etatAffiche(ctx, t) {
  if (t.etat !== 'fait' && t.etat !== 'urgent' && enCours(ctx).includes(t.id) && t.etat !== 'retard') return 'en_cours';
  return t.etat || (t.fait ? 'fait' : 'a_faire');
}
function etiquettes(ctx, t) {
  const e = [];
  if (t.reporteeDe) e.push(['orange', t.reporteeDe === hier(J ? J.date : ctx.aujourdhui) ? 'reportée d\'hier' : 'reportée depuis le ' + fr(t.reporteeDe)]);
  if (t.urgent && !t.fait) e.push(['rouge', 'urgent']);
  if (t.avant && !t.fait) e.push([t.etat === 'retard' && !t.reporteeDe ? 'orange' : '', 'avant ' + t.avant.replace(':', ' h ')]);
  if (t.owner === 'équipe') e.push(['', 'équipe']);
  else if (t.posteTitre) e.push(['', t.posteTitre]);
  if (t.fait) e.push(['vert', 'fait' + (t.fait.par ? ' par ' + t.fait.par : '') + (t.fait.a ? ' à ' + t.fait.a : '') + (t.fait.auto ? ' (auto)' : '')]);
  return e.map(([c, x]) => `<span class="etiq ${c}">${ctx.esc(x)}</span>`).join('');
}
function ligneTache(ctx, t) {
  const {esc} = ctx, et = etatAffiche(ctx, t);
  const ouvrir = t.module && t.module !== 'consignes' && ctx.voit(t.module);
  return `<div class="li li-${COUL[et]} jr-t" data-t="${esc(t.id)}">
    <div class="t"><b>${esc(t.titre)}</b><small>${t.sous ? esc(t.sous) : ''}</small><div>${etiquettes(ctx, t)}</div>
      ${t.photo ? `<div class="jr-photo" data-photo="${esc(t.consigne || '')}"></div>` : ''}</div>
    <div class="jr-b">
      ${t.photo ? `<button class="btn petit" type="button" data-voirphoto="${esc(t.consigne || '')}">Photo</button>` : ''}
      ${ouvrir && !t.fait ? `<button class="btn petit" type="button" data-ouvrir-t="${esc(t.id)}">Ouvrir</button>` : ''}
      ${t.fait ? (t.fait.base && J && J.attente ? '' : `<button class="btn petit" type="button" data-defaire="${esc(t.id)}" aria-label="Pas encore fait">Annuler</button>`)
        : `<button class="btn petit ok" type="button" data-fait="${esc(t.id)}" aria-label="Fait : ${esc(t.titre)}">✓ Fait</button>`}
    </div></div>`;
}
function ligneAlerte(ctx, a) {
  const {esc} = ctx, n = ctx.niveau(a.niveau);
  return `<div class="li li-${n} jr-a"><div class="t"><b>${esc(a.texte)}</b>${a.sous ? `<small>${esc(a.sous)}</small>` : ''}<small>${esc([a.titre || '', a.titreModule || a.module || '', a.quand || ''].filter(Boolean).join(' · '))}</small></div>
    <div class="jr-b">${a.lien ? `<button class="btn petit" type="button" data-lien="${esc(a.lien)}">Voir</button>` : ''}${a.stockee && a.id ? `<button class="btn petit" type="button" data-vu="${esc(a.id)}">Vu</button>` : ''}</div></div>`;
}

async function charger(ctx) {
  if (J && J.attente) { J = await journeeAttente(ctx); return J; }
  try {
    const r = await ctx.api('journee.jour', {});
    if (r && r.taches) J = r;
  } catch (e) {
    if (!ctx.actionAbsente(e)) throw e;
    J = await journeeAttente(ctx);     // base v0.4 : tâches calculées ici, à partir du planning déjà lu par la base
  }
  return J;
}

/* tâches « auto » : la tuile du module dit « ok » → cochée toute seule (une seule fois) */
async function verifierAuto(ctx, redessiner) {
  if (!J) return;
  const l = J.taches.filter(t => t.auto && !t.fait && t.module && !AUTO_ESSAYE[J.date + t.id] && ctx.voit(t.module));
  for (const t of l) {
    const module = t.id === 'auge6h' && reunies(ctx) ? 'refus' : t.module;   // page Refus : sa tuile « ok » coche les deux
    const tu = await ctx.tuileModule(module);
    if (!tu || tu.etat !== 'ok' || AUTO_ESSAYE[J.date + t.id]) continue;
    AUTO_ESSAYE[J.date + t.id] = true;      // v0.6.8 : essayée seulement quand c'est fait (sinon, faite après l'ouverture, elle ne se cochait pas)
    try {
      if (J.attente) { J = await faitAttente(ctx, t.id, true); redessiner(); continue; }
      const r = await ctx.api('journee.fait', {tache: t.id, auto: 'écran ' + (tu.titre || module) + (tu.sous ? ' : ' + tu.sous : ''), _ecriture: true});
      if (r && r.taches) J = r; else t.fait = {par: ctx.utilisateur.prenom, a: ctx.heure(), auto: true}, t.etat = 'fait';
      redessiner();
    } catch (e) { console.error('Ma journée (auto) :', e); }
  }
}

function dessiner(el, ctx, alertesTel) {
  const {esc} = ctx;
  if (!J) { el.innerHTML = '<div class="card"><p class="mut">Ma journée : chargement…</p></div>'; return; }
  const T = tachesVues(ctx), faits = T.filter(t => t.fait).length, total = T.length;
  const pct = total ? Math.round(faits * 100 / total) : 0;
  const vues = new Set();
  /* alertes de la base + alertes des modules du téléphone ; une seule fois chacune (même module et même id, ou même texte) */
  const alertes = [...(alertesTel || []), ...(J.alertes || [])].filter(a => {
    const k1 = a.id ? (a.module || '') + '|' + a.id : '', k2 = (a.texte || '').toLowerCase();
    if ((k1 && vues.has(k1)) || vues.has(k2)) return false; if (k1) vues.add(k1); vues.add(k2); return true;
  });
  const ordre = {rouge: 0, orange: 1, jaune: 2, bleu: 3, vert: 4};
  alertes.sort((a, b) => ordre[ctx.niveau(a.niveau)] - ordre[ctx.niveau(b.niveau)]);
  const aFaire = T.filter(t => !t.fait && t.origine !== 'consigne'), consignes = T.filter(t => !t.fait && t.origine === 'consigne'), fait = T.filter(t => t.fait);
  const postes = J.postes || [];
  el.innerHTML = `<div class="jr">
    ${J.attente ? ctx.carteMajServeur('tes tâches viennent du planning (roles_planning.json) ; les coches des tâches habituelles (refus, buvées, bottes…) partent dans la base, les autres restent sur ce téléphone. Pas encore de consignes, d\'alertes de la base ni de report du soir.') : ''}
    <div class="compteur" role="status" aria-label="${faits} faits sur ${total}"><span class="n">${faits}<small> / ${total}</small></span><span class="barre"><i style="width:${pct}%"></i></span><span class="mut">${faits === total && total ? 'tout est fait' : 'faits'}</span></div>
    <p class="jr-postes">${postes.length ? 'Aujourd\'hui (planning) : ' + postes.map(p => `<span class="etiq bleu">${esc(p.titre)}</span>`).join(' ')
      : J.planning && J.planning.lu ? 'Pas de poste pour toi dans le planning aujourd\'hui.' : `<span class="etiq orange">Planning pas lu</span> ${esc((J.planning && J.planning.erreur) || '')} : les tâches des postes sont pour toute l'équipe.`}</p>
    ${alertes.length ? `<h3 class="bloc">Alertes</h3>${alertes.map(a => ligneAlerte(ctx, a)).join('')}` : ''}
    ${consignes.length ? `<h3 class="bloc">Consignes reçues</h3>${consignes.map(t => ligneTache(ctx, t)).join('')}` : ''}
    <h3 class="bloc">À faire${aFaire.length ? ' (' + aFaire.length + ')' : ''}</h3>
    ${aFaire.map(t => ligneTache(ctx, t)).join('') || '<div class="li li-vert"><div class="t"><b>Rien à faire pour l\'instant.</b></div></div>'}
    ${fait.length ? `<details class="jr-faits"><summary>Fait aujourd'hui (${fait.length})</summary>${fait.map(t => ligneTache(ctx, t)).join('')}</details>` : ''}
    <div class="btns deux jr-actions">
      ${ctx.voit('consignes') ? '<button class="btn" type="button" data-consigne>+ Donner une consigne</button>' : ''}
      <button class="btn" type="button" data-actualiser>Actualiser</button>
    </div>
    ${J.attente ? '' : `<details class="card jr-heures"><summary>Mes heures de travail : <b>${esc((J.heures || '').replace('-', ' – '))}</b></summary>
      <p class="mut">En dehors, l'appli ne t'envoie pas de message automatique (il t'attend au début de tes heures).</p>
      <div class="grille deux"><label>Début<input type="time" name="debut" value="${esc((J.heures || '05:30-20:00').split('-')[0])}"></label>
      <label>Fin<input type="time" name="fin" value="${esc((J.heures || '05:30-20:00').split('-')[1])}"></label></div>
      <div class="btns"><button class="btn p" type="button" data-heures>Enregistrer mes heures</button></div></details>`}
    <div class="jr-msg" role="status"></div>
  </div>`;
}

function brancher(el, ctx, redessiner) {
  const msg = (t, n = 'o') => { const z = el.querySelector('.jr-msg'); if (z) z.innerHTML = t ? `<div class="alert ${n}">${ctx.esc(t)}</div>` : ''; };
  el.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !J) return;
    if (b.dataset.fait || b.dataset.defaire) {
      const id = b.dataset.fait || b.dataset.defaire, fait = !!b.dataset.fait;
      const ts = liees(ctx, id).map(i => J.taches.find(x => x.id === i)).filter(t => t && !!t.fait !== fait);
      if (!ts.length) return;
      b.disabled = true;
      const avant = ts.map(t => [t, t.fait, t.etat]);
      ts.forEach(t => { t.fait = fait ? {par: ctx.utilisateur.prenom, a: ctx.heure()} : null; t.etat = fait ? 'fait' : (t.reporteeDe ? 'retard' : t.urgent ? 'urgent' : 'a_faire'); });
      redessiner();
      let envoyees = 0, attend = false, dernier = null;
      try {
        for (const t of ts) {
          if (J.attente) J = await faitAttente(ctx, t.id, fait);
          else {
            const r = await ctx.api('journee.fait', {tache: t.id, fait, _ecriture: true});
            if (r && r.taches) dernier = r;
            if (r && r.enAttente) attend = true;
          }
          envoyees++;
        }
        if (dernier && !attend) J = dernier;
        redessiner();
        if (attend) msg('Pas de réseau : c\'est noté sur le téléphone, ça partira au retour du réseau.', 'w');
      } catch (x) { avant.slice(envoyees).forEach(([t, f, e]) => { t.fait = f; t.etat = e; }); redessiner(); msg(x.message, 'b'); }
      return;
    }
    if (b.dataset.ouvrirT) {
      const t = J.taches.find(x => x.id === b.dataset.ouvrirT); if (!t) return;
      noterEnCours(ctx, t.id); ctx.aller(t.module, t.params || {}); return;
    }
    if (b.dataset.lien !== undefined) {
      const [n, q] = String(b.dataset.lien).split('?'), p = {};
      if (q) new URLSearchParams(q).forEach((v, k) => { p[k] = v; });
      ctx.aller(n || 'accueil', p); return;
    }
    if (b.dataset.vu) {
      b.disabled = true;
      try { await ctx.api('journee.alerte_vue', {id: b.dataset.vu, _ecriture: true}); J.alertes = (J.alertes || []).filter(a => a.id !== b.dataset.vu); redessiner(); }
      catch (x) { msg(x.message, 'b'); b.disabled = false; }
      return;
    }
    if (b.dataset.voirphoto !== undefined) {
      const z = el.querySelector(`.jr-photo[data-photo="${CSS.escape(b.dataset.voirphoto)}"]`); if (!z) return;
      if (z.firstChild) { z.replaceChildren(); return; }
      z.textContent = 'Photo…';
      try { const r = await ctx.api('consignes.photo', {id: b.dataset.voirphoto}); z.innerHTML = r.url ? `<img alt="Photo de la consigne" src="${ctx.esc(r.url)}">` : ''; }
      catch (x) { z.textContent = x.message; }
      return;
    }
    if (b.dataset.consigne !== undefined) { ctx.aller('consignes', {nouveau: 1}); return; }
    if (b.dataset.actualiser !== undefined) { b.disabled = true; try { await charger(ctx); } catch (x) { msg(x.message, 'b'); } redessiner(); return; }
    if (b.dataset.heures !== undefined) {
      const debut = el.querySelector('[name=debut]').value, fin = el.querySelector('[name=fin]').value;
      try { const r = await ctx.api('journee.heures', {debut, fin, _ecriture: true}); J.heures = r.heures || debut + '-' + fin; redessiner(); msg(r.enAttente ? 'Heures gardées : elles partiront au retour du réseau.' : 'Heures enregistrées.', r.enAttente ? 'w' : 'o'); }
      catch (x) { msg(x.message, 'b'); }
    }
  });
}

/* ======================= calcul des tâches sur le téléphone (démo, et base pas encore à jour) =======================
   Même règle que Journee.gs : tâches des postes du planning (un poste sans titulaire → tâches de l'équipe),
   tâches récurrentes du jour, consignes à part. */
const POSTES_DEFAUT = {
  refus: {titre: 'Refus', taches: [{id: 'auge6h', titre: 'Auge 6 h', sous: '4 photos, ce qu\'il reste, et si ça chauffe', module: 'auge', auto: true}, {id: 'refus', titre: 'Refus de tous les lots', sous: 'avant de charger la mélangeuse', module: 'refus', auto: true}]},
  melangeuse: {titre: 'Mélangeuse', taches: [{id: 'melangeuse', titre: 'Chargements de la mélangeuse', sous: 'plan du jour, pesées', module: 'melangeuse', auto: true}]},
  vaches: {titre: 'Vaches', taches: [{id: 'vaches_revoir', titre: 'Vaches à revoir', sous: 'liste du matin et soins à suivre', module: 'sante'}]},
  veaux: {titre: 'Veaux', taches: [{id: 'veaux_matin', titre: 'Buvées des veaux, matin', module: 'veaux'}, {id: 'veaux_soir', titre: 'Buvées des veaux, soir', module: 'veaux'}]}
};
const RECUR_DEFAUT = [{id: 'bottes', titre: 'Bottes coupées', sous: 'foin, paille : nombre et ration en remarque'},
  {id: 'aliments_sol', titre: 'Aliments stockés au sol', sous: 'nettoyer, repousser, remettre en tas', jours: [1, 4, 6]},
  {id: 'inventaire', titre: 'Inventaire du stock', sous: 'le mercredi', jours: [3], module: 'stocks', params: {onglet: 'inventaire'}},
  {id: 'releve_silos', titre: 'Relevé du front des silos', sous: 'trait sur le mur, mètres avancés', jours: [3], module: 'stocks', params: {onglet: 'releve'}}];
/* tâches v0.2 de la base (action « tache », onglet « Tâches faites ») : leurs coches vont dans la base même en v0.4 */
const V02 = {refus: 'refus', veaux_matin: 'buvee_matin', veaux_soir: 'buvee_soir', bottes: 'bottes', aliments_sol: 'aliments_sol', inventaire: 'inventaire', releve_silos: 'releve_silos'};
const nrmP = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/h/g, '').replace(/(.)\1/g, '$1').trim();
const hmMaintenant = () => new Date().toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
function etatLocal(t) { return t.fait ? 'fait' : t.urgent ? 'urgent' : t.reporteeDe ? 'retard' : (t.avant && hmMaintenant() > t.avant ? 'retard' : 'a_faire'); }
/* toutes les tâches du jour (hors consignes), avec leur propriétaire (poste:…, équipe) */
function tachesLocales(roles, postes, recur, faits, reportees) {
  const js = new Date().getDay(), L = [], vu = {};
  const tient = p => Array.isArray(roles[p]) && roles[p].length > 0;
  const aj = t => { if (vu[t.id]) return; vu[t.id] = 1; L.push(t); };
  Object.keys(postes || {}).forEach(p => ((postes[p] || {}).taches || []).forEach(t => { if (t && t.id && (!Array.isArray(t.jours) || t.jours.includes(js)))
    aj({...t, owner: tient(p) ? 'poste:' + p : 'équipe', origine: 'poste', poste: p, posteTitre: (postes[p] || {}).titre || p, avant: t.avant || '', params: t.params || {}}); }));
  (Array.isArray(recur) ? recur : []).forEach(t => { if (t && t.id && (!Array.isArray(t.jours) || t.jours.includes(js)))
    aj({...t, owner: t.qui ? String(t.qui) : t.poste && tient(t.poste) ? 'poste:' + t.poste : 'équipe', origine: 'recurrente', poste: t.poste || '', posteTitre: t.poste && postes[t.poste] ? postes[t.poste].titre : '', avant: t.avant || '', params: t.params || {}}); });
  (reportees || []).forEach(id => { const t = L.find(x => x.id === id); if (t) t.reporteeDe = hier(new Date().toISOString().slice(0, 10)); });
  L.forEach(t => { t.fait = (faits || {})[t.id] || null; });
  return L;
}
function tachesLocalesPour(prenom, roles, L) {
  const po = Object.keys(roles || {}).filter(k => (roles[k] || []).some(x => nrmP(x) === nrmP(prenom)));
  const l = L.filter(t => t.owner === 'équipe' || (t.owner.startsWith('poste:') && po.includes(t.owner.slice(6))) || nrmP(t.owner) === nrmP(prenom)).map(t => ({...t}));
  l.forEach(t => { t.etat = etatLocal(t); });
  const o = {urgent: 0, retard: 1, a_faire: 2, fait: 3};
  return {postes: po, taches: l.sort((a, b) => o[a.etat] - o[b.etat] || (a.owner === 'équipe') - (b.owner === 'équipe'))};
}

/* ---------- mode attente (base v0.4) : coches gardées sur le téléphone (+ action v0.2 « tache ») ---------- */
const cleLocale = ctx => 'arvorik_journee_' + ctx.aujourdhui + '_' + ctx.utilisateur.prenom;
const faitsLocaux = ctx => { try { return JSON.parse(localStorage.getItem(cleLocale(ctx)) || '{}'); } catch (e) { return {}; } };
const garderLocaux = (ctx, f) => { try { localStorage.setItem(cleLocale(ctx), JSON.stringify(f)); } catch (e) {} };
async function journeeAttente(ctx) {
  const rj = ctx.rolesDuJour() || {}, roles = rj.roles || {};
  const postes = ctx.reglage('journee.postes', POSTES_DEFAUT), recur = ctx.reglage('journee.recurrentes', RECUR_DEFAUT);
  const faits = {...faitsLocaux(ctx)};
  try {   // coches v0.2 déjà dans la base (faites aussi par les autres)
    const j = await ctx.api('jour', {});
    (j.taches || []).forEach(t => { const id = Object.keys(V02).find(k => V02[k] === t.id); if (id && t.fait && !faits[id]) faits[id] = {par: t.fait.par, a: t.fait.a, base: true}; });
  } catch (e) { /* pas grave : coches du téléphone seulement */ }
  const L = tachesLocales(roles, postes && typeof postes === 'object' ? postes : POSTES_DEFAUT, recur, faits, []);
  const r = tachesLocalesPour(ctx.utilisateur.prenom, roles, L);
  const lu = Object.keys(roles).length > 0;
  return {date: ctx.aujourdhui, heure: ctx.heure(), prenom: ctx.utilisateur.prenom, attente: true,
    postes: r.postes.map(k => ({id: k, titre: postes[k] && postes[k].titre ? postes[k].titre : k.charAt(0).toUpperCase() + k.slice(1)})), taches: r.taches,
    planning: {lu, source: rj.source || '', erreur: lu ? '' : 'planning pas lu par la base'}, alertes: [], heures: ''};
}
async function faitAttente(ctx, id, fait) {
  const f = faitsLocaux(ctx);
  if (fait) { f[id] = {par: ctx.utilisateur.prenom, a: ctx.heure()}; if (V02[id]) { try { await ctx.api('tache', {id: V02[id], _ecriture: true}); f[id].base = true; } catch (e) { /* gardé sur le téléphone */ } } }
  else delete f[id];
  garderLocaux(ctx, f);
  return journeeAttente(ctx);
}

/* ======================= moteur de démo (partagé avec consignes et équipe) ======================= */
const DEMO_ROLES = {refus: ['Kevin'], melangeuse: ['Matteo'], vaches: ['Xavier', 'Elise'], veaux: ['Kerian']};
const DEMO_POSTES = {
  refus: {titre: 'Refus', taches: [{id: 'auge6h', titre: 'Auge 6 h', sous: '4 photos, ce qu\'il reste, et si ça chauffe', module: 'auge', auto: true}, {id: 'refus', titre: 'Refus de tous les lots', sous: 'avant de charger la mélangeuse', module: 'refus', auto: true}]},
  melangeuse: {titre: 'Mélangeuse', taches: [{id: 'melangeuse', titre: 'Chargements de la mélangeuse', sous: 'plan du jour, pesées', module: 'melangeuse', auto: true}]},
  vaches: {titre: 'Vaches', taches: [{id: 'vaches_revoir', titre: 'Vaches à revoir', sous: 'liste du matin et soins à suivre', module: 'sante'}]},
  veaux: {titre: 'Veaux', taches: [{id: 'veaux_matin', titre: 'Buvées des veaux, matin', module: 'veaux', avant: '09:00'}, {id: 'veaux_soir', titre: 'Buvées des veaux, soir', module: 'veaux'}]}
};
const DEMO_RECUR = [{id: 'bottes', titre: 'Bottes coupées', sous: 'foin, paille : nombre et ration en remarque'},
  {id: 'aliments_sol', titre: 'Aliments stockés au sol', sous: 'nettoyer, repousser, remettre en tas', jours: [1, 4, 6]},
  {id: 'inventaire', titre: 'Inventaire du stock', sous: 'le mercredi', jours: [3], module: 'stocks', params: {onglet: 'inventaire'}}];
const DJ = A.demoJournee = A.demoJournee || (() => {
  const auj = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const hm = () => new Date().toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
  const n = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/h/g, '').replace(/(.)\1/g, '$1').trim();
  let E = null;
  try { E = JSON.parse(sessionStorage.getItem('arvorik_demo_journee') || 'null'); } catch (e) {}
  if (!E || E.jour !== auj()) E = {jour: auj(), faits: {}, heures: {}, alertesVues: [],
    consignes: [
      {id: 'cd1', de: 'Kevin', pour: 'Matteo', jour: auj(), texte: 'La barrière de la case 3 est cassée : passe par la case 4 avec la mélangeuse.', photo: false, urgent: false, statut: 'à faire', quand: Date.now() - 3600e3},
      {id: 'cd2', de: 'Xavier', pour: 'Elise', jour: hier(auj()), texte: 'Regarder le pied arrière gauche de la vache marquée en bleu.', photo: false, urgent: false, statut: 'à faire', quand: Date.now() - 20 * 3600e3},
      {id: 'cd3', de: 'Kevin', pour: 'Xavier', jour: auj(), texte: 'Appeler la clinique pour la commande de la semaine.', photo: false, urgent: false, statut: 'à faire', quand: Date.now() - 1800e3}],
    aValider: [{id: 'vd1', quand: 'aujourd\'hui ' + hm(), prenom: 'Matteo', module: 'gnr', resume: 'Plein de GNR : 180 L sur le 6R1 (compteur lu sur la photo)', lien: 'gnr?onglet=journal', statut: 'à valider'},
      {id: 'vd2', quand: 'hier 17:40', prenom: 'Elise', module: 'veaux', resume: 'Veau niche 4 : réhydratant commencé', lien: 'veaux', statut: 'à valider'}],
    alertes: [{id: 'ad1', niveau: 'orange', pour: 'responsables', texte: 'Stock de minéral : commande à passer dans 3 jours (démo)', lien: 'stocks', module: 'stocks', quand: 'ce matin'}]};
  const garder = () => { try { sessionStorage.setItem('arvorik_demo_journee', JSON.stringify(E)); } catch (e) {} };
  const toutes = () => tachesLocales(DEMO_ROLES, DEMO_POSTES, DEMO_RECUR, E.faits, ['veaux_soir']);   // démo : buvée du soir pas cochée hier
  const etat = t => t.fait ? 'fait' : t.urgent ? 'urgent' : t.reporteeDe ? 'retard' : (t.avant && hm() > t.avant ? 'retard' : 'a_faire');
  const roleDe = p => { const x = ((A.socle && A.socle.ctx ? A.socle.ctx('journee').personnes() : []) || []).find(y => n(y.prenom) === n(p)); return x ? x.role : ''; };
  const consignesPour = p => E.consignes.filter(c => (c.pour === 'tous' || (c.pour === 'salarie' && ['salarie', 'chauffeur'].includes(roleDe(p))) || n(c.pour) === n(p)) && c.statut !== 'annulée' && c.jour <= auj() && (c.statut !== 'fait' || c.faitJour === auj()))
    .map(c => ({id: 'c:' + c.id, owner: c.pour, titre: c.texte, sous: 'consigne de ' + c.de + (c.jour < auj() ? ' (du ' + fr(c.jour) + ')' : ''), module: 'consignes', params: {id: c.id}, origine: 'consigne', reporteeDe: c.jour < auj() ? c.jour : '',
      fait: c.statut === 'fait' ? {par: c.faitPar, a: c.faitHeure} : null, de: c.de, photo: !!c.photo, urgent: !!c.urgent, consigne: c.id, avant: '', posteTitre: ''}));
  const titulaires = p => DEMO_ROLES[p] || [];
  const postesDe = p => Object.keys(DEMO_ROLES).filter(k => titulaires(k).some(x => n(x) === n(p)));
  const tachesPour = p => {
    const po = postesDe(p);
    const L = toutes().filter(t => t.owner === 'équipe' || (t.owner.startsWith('poste:') && po.includes(t.owner.slice(6)))).concat(consignesPour(p));
    L.forEach(t => { t.etat = etat(t); });
    const o = {urgent: 0, retard: 1, a_faire: 2, fait: 3};
    return {postes: po.map(k => ({id: k, titre: DEMO_POSTES[k] ? DEMO_POSTES[k].titre : k})), taches: L.sort((a, b) => o[a.etat] - o[b.etat] || (a.owner === 'équipe') - (b.owner === 'équipe'))};
  };
  const responsable = u => !!(u && (u.role === 'kevin' || u.responsable));
  const alertesPour = u => E.alertes.filter(a => !E.alertesVues.includes(a.id) && (u.role === 'kevin' || (a.pour === 'responsables' ? responsable(u) : n(a.pour) === n(u.prenom))))
    .concat(responsable(u) && E.aValider.some(x => x.statut === 'à valider') ? [{id: '', niveau: 'jaune', texte: E.aValider.filter(x => x.statut === 'à valider').length + ' saisie(s) de salarié à valider', lien: 'equipe?onglet=valider', module: 'equipe'}] : []);
  const jour = u => {
    const r = tachesPour(u.prenom);
    return {date: auj(), heure: hm(), prenom: u.prenom, postes: r.postes, taches: r.taches, faits: r.taches.filter(t => t.fait).length, total: r.taches.length,
      planning: {source: 'planning (démo)', erreur: '', lu: true}, alertes: alertesPour(u), heures: E.heures[u.prenom] || '05:30-20:00', responsable: responsable(u),
      aValider: responsable(u) ? E.aValider.filter(x => x.statut === 'à valider').length : undefined};
  };
  return {E, garder, auj, hm, n, jour, tachesPour, toutes, etat, responsable, roles: DEMO_ROLES, postes: DEMO_POSTES, alertesPour,
    fait(u, d) {
      const id = String(d.tache || '');
      if (id.startsWith('c:')) { const c = E.consignes.find(x => x.id === id.slice(2)); if (!c) throw new Error('Consigne introuvable.'); Object.assign(c, d.fait === false ? {statut: 'à faire', faitPar: '', faitHeure: ''} : {statut: 'fait', faitPar: u.prenom, faitHeure: hm(), faitJour: auj()}); }
      else if (d.fait === false) delete E.faits[id];
      else if (!E.faits[id]) E.faits[id] = {par: u.prenom, a: hm(), auto: !!d.auto};
      garder(); return jour(u);
    }};
})();

A.modules.journee = {
  titre: 'Ma journée',
  icone: IC('<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M8 2v4M16 2v4M8 12l2.5 2.5L16 9"/>'),
  groupe: 'journee',
  accueil: true,                       // le socle l'affiche comme accueil (pas de tuile, pas d'entrée dans le menu)
  roles: ['salarie', 'chauffeur', 'kevin'],
  css: true,
  reglages: {
    'journee.postes': {defaut: '', defautTexte: 'vide = refus, mélangeuse, vaches, veaux', titre: 'Ma journée : tâches de chaque poste du planning (JSON {"poste": {"titre": "…", "taches": [{"id", "titre", "sous", "module", "avant": "08:00", "auto": true}]}})'},
    'journee.recurrentes': {defaut: '', defautTexte: 'vide = bottes, aliments au sol, inventaire et relevé du mercredi', titre: 'Ma journée : tâches récurrentes (JSON [{"id", "titre", "jours": [0…6, 0 = dimanche], "poste" ou "qui", "module", "avant"}])'},
    'journee.heures_travail': {defaut: '', defautTexte: 'vide = 05:30-20:00 pour tous', titre: 'Heures de travail par personne (JSON {"defaut": "05:30-20:00", "Xavier": "06:00-19:00"}) : aucun message automatique en dehors ; chacun règle les siennes dans Ma journée'},
    'journee.resume_pour': {defaut: 'Xavier ; Kevin', titre: 'Résumé du matin (message dans l\'appli + brouillon de mail, jamais envoyé) : pour qui'},
    'journee.heure_resume': {defaut: '07:30', titre: 'Heure du résumé du matin (après un changement : relancer journeeInstallerDeclencheurs)'},
    'journee.heure_soir': {defaut: '20:30', titre: 'Heure du report du soir : tâches pas faites → lendemain (orange) + message aux responsables'}
  },
  async rendre(el, ctx) {
    el.classList.add('jr-mod');
    let alertesTel = [];
    const redessiner = () => dessiner(el, ctx, alertesTel);
    brancher(el, ctx, redessiner);
    redessiner();
    const pa = ctx.alertesModules().then(l => { alertesTel = l; if (J) redessiner(); }).catch(e => console.error('Ma journée (alertes) :', e));
    try { await charger(ctx); }
    catch (e) {
      if (!J) { el.innerHTML = `<div class="card"><h3>Ma journée</h3><div class="alert w">${ctx.esc(e.message === 'Pas de réseau' ? 'Pas de réseau : ta journée s\'affichera au retour du réseau.' : e.message)}</div></div>`; return; }
    }
    redessiner();
    await pa;
    verifierAuto(ctx, redessiner);
  },
  demo: {
    jour: (d, ctx) => A.demoJournee.jour(ctx.utilisateur),
    fait: (d, ctx) => A.demoJournee.fait(ctx.utilisateur, d),
    heures: (d, ctx) => { const DJ2 = A.demoJournee; DJ2.E.heures[ctx.utilisateur.prenom] = d.debut + '-' + d.fin; DJ2.garder(); return {prenom: ctx.utilisateur.prenom, heures: d.debut + '-' + d.fin}; },
    alerte_vue: (d) => { const DJ2 = A.demoJournee; DJ2.E.alertesVues.push(String(d.id)); DJ2.garder(); return {}; }
  }
};
})();
