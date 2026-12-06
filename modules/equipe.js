/* Arvorik v0.5 – module « Équipe » : pour Xavier (responsable d'équipe, réglage equipe.responsables) et Kevin.
   Pensé pour l'ordinateur (piloter) : tuiles et tableaux ; marche aussi sur le téléphone (tableaux qui défilent).
   - Aujourd'hui : qui fait quoi (planning), avancement de chacun (faits / total), retards (reportées d'hier, heure passée),
     tâches communes de l'équipe, alertes.
   - À valider : saisies des salariés marquées « à valider » par leur module (file générique de la base, Api.gs) :
     Valider, ou Refuser avec quelques mots (la personne reçoit un message). apps-script/Equipe.gs.
   - Base pas encore à jour (API v0.4) : carte « attend la mise à jour du serveur » + qui fait quoi (planning déjà lu par la base). */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const COUL = {urgent: 'rouge', retard: 'orange', a_faire: 'jaune', fait: 'vert', en_cours: 'bleu'};
const fr = iso => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : String(iso || ''); };

let onglet = 'jour', D = null, V = null, voirTout = false, attente = false;

function tuileChiffre(ctx, titre, valeur, sous, coul) {
  return `<div class="tile eq-tile${coul ? ' eq-' + coul : ''}"><span>${ctx.esc(titre)}</span><b>${ctx.esc(valeur)}</b><span>${ctx.esc(sous || '')}</span></div>`;
}
function vueJour(ctx) {
  const {esc} = ctx;
  if (!D) return '<p class="mut">Chargement…</p>';
  const P = D.personnes || [], faits = P.reduce((s, x) => s + x.faits, 0) + D.equipe.filter(t => t.fait).length, total = P.reduce((s, x) => s + x.total, 0) + D.equipe.length;
  const rouges = (D.alertes || []).filter(a => ctx.niveau(a.niveau) === 'rouge').length;
  const etiq = t => `<span class="etiq ${COUL[t.etat] || ''}" title="${esc(t.sous || '')}">${esc(t.titre.length > 42 ? t.titre.slice(0, 40) + '…' : t.titre)}${t.reporteeDe ? ' (reportée)' : ''}${t.fait && t.fait.a ? ' ✓ ' + esc(t.fait.a) : ''}</span>`;
  const barre = (f, n) => `<span class="eq-av"><span class="compteur-mini"><i style="width:${n ? Math.round(f * 100 / n) : 0}%"></i></span> ${f} / ${n}</span>`;
  return `<div class="tiles eq-tiles">
      ${tuileChiffre(ctx, 'Avancement', faits + ' / ' + total, 'tâches faites aujourd\'hui', faits === total && total ? 'vert' : '')}
      ${tuileChiffre(ctx, 'Retards', D.retards, 'reportées d\'hier ou heure passée', D.retards ? 'orange' : 'vert')}
      ${tuileChiffre(ctx, 'À valider', D.aValider, 'saisies des salariés', D.aValider ? 'jaune' : '')}
      ${tuileChiffre(ctx, 'Alertes rouges', rouges, 'urgent', rouges ? 'rouge' : '')}</div>
    ${D.semaineTest ? `<div class="alert i">Semaine de test : l'appli est ouverte à ${esc(D.semaineTest.join(', '))} (Kevin passe toujours). Les autres n'ont pas encore l'appli : leurs tâches ne peuvent pas être cochées.</div>` : ''}
    <div class="grille eq-grille">
    <div class="card"><h3>Qui fait quoi aujourd'hui</h3>
      ${D.planning.roles.length ? `<div class="tableau"><table><thead><tr><th>Poste</th><th>Qui</th></tr></thead><tbody>${D.planning.roles.map(r => `<tr><td>${esc(r.titre)}</td><td>${esc(r.qui.join(', '))}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="alert w">Planning pas lu${D.planning.erreur ? ' : ' + esc(D.planning.erreur) : ''}. Les tâches des postes sont pour toute l'équipe.</div>`}
      <p class="mut">Source : ${esc(D.planning.source || 'planning de Kevin')} (lecture seule).</p></div>
    <div class="card"><h3>Alertes</h3>${(D.alertes || []).map(a => `<div class="li li-${ctx.niveau(a.niveau)}"><div class="t"><b>${esc(a.texte)}</b><small>${esc(a.module || '')}</small></div>${a.lien ? `<button class="btn petit" type="button" data-lien="${esc(a.lien)}">Voir</button>` : ''}</div>`).join('') || '<p class="mut">Aucune alerte.</p>'}</div>
    </div>
    <div class="card"><h3>Avancement de chacun</h3><div class="tableau"><table class="eq-table"><thead><tr><th>Personne</th><th>Postes</th><th>Avancement</th><th class="num">Retards</th><th>Tâches</th></tr></thead><tbody>
      ${P.map(x => `<tr class="${x.horsTest ? 'eq-hors' : ''}"><td><b>${esc(x.prenom)}</b>${x.horsTest ? '<small> pas encore l\'appli</small>' : ''}</td><td>${x.postes.map(p => esc(p.titre)).join(', ') || '—'}</td>
        <td>${x.total ? barre(x.faits, x.total) : '—'}</td><td class="num">${x.retards ? `<span class="etiq orange">${x.retards}</span>` : '0'}${x.urgents ? ` <span class="etiq rouge">${x.urgents} urgent</span>` : ''}</td>
        <td>${x.taches.map(etiq).join(' ') || '—'}</td></tr>`).join('')}
    </tbody></table></div></div>
    <div class="card"><h3>Tâches de l'équipe (n'importe qui)</h3>${D.equipe.map(t => `<div class="li li-${COUL[t.etat] || 'jaune'}"><div class="t"><b>${esc(t.titre)}</b><small>${esc(t.sous || '')}${t.reporteeDe ? ' · reportée du ' + esc(fr(t.reporteeDe)) : ''}${t.fait ? ' · fait par ' + esc(t.fait.par) + ' à ' + esc(t.fait.a) : ''}</small></div>
      ${t.fait ? '' : `<button class="btn petit" type="button" data-fait-eq="${esc(t.id)}">✓ Fait</button>`}</div>`).join('') || '<p class="mut">Aucune.</p>'}</div>`;
}
function vueValider(ctx) {
  const {esc} = ctx;
  if (!V) return '<p class="mut">Chargement…</p>';
  const a = V.filter(x => x.statut === 'à valider'), b = V.filter(x => x.statut !== 'à valider');
  const ligne = x => `<tr data-v="${esc(x.id)}"><td>${esc(x.quand)}</td><td><b>${esc(x.prenom)}</b></td><td>${esc(x.module)}</td><td>${esc(x.resume)}</td>
    <td class="eq-act">${x.statut === 'à valider' ? `${x.lien ? `<button class="btn petit" type="button" data-lien="${esc(x.lien)}">Ouvrir</button>` : ''}<button class="btn petit ok" type="button" data-valider="${esc(x.id)}">Valider</button><button class="btn petit" type="button" data-refuser="${esc(x.id)}">Refuser</button>`
      : `<span class="etiq ${x.statut === 'validé' ? 'vert' : 'rouge'}">${esc(x.statut)}</span> <small>${esc(x.decidePar || '')} ${esc(x.decideLe || '')}${x.remarque ? ' : ' + esc(x.remarque) : ''}</small>`}</td></tr>`;
  return `<div class="card"><h3>Saisies à valider (${a.length})</h3>
    ${a.length ? `<div class="tableau"><table class="eq-table"><thead><tr><th>Quand</th><th>Qui</th><th>Écran</th><th>Saisie</th><th></th></tr></thead><tbody>${a.map(ligne).join('')}</tbody></table></div>` : '<div class="li li-vert"><div class="t"><b>Rien à valider.</b></div></div>'}
    <div class="eq-refus hide"><label for="eqRemarque">Pourquoi ? (la personne le lira)</label><input id="eqRemarque" class="champ" maxlength="300" placeholder="ex. compteur pas lisible, refais la photo">
      <div class="btns deux"><button class="btn bad" type="button" data-refuser-ok>Refuser la saisie</button><button class="btn" type="button" data-refuser-non>Retour</button></div></div>
    <p class="mut">Un écran marque une saisie « à valider » quand un salarié l'a faite (les tiennes et celles de Kevin ne passent pas ici).</p></div>
    <div class="btns"><button class="btn" type="button" data-tout>${voirTout ? 'Cacher les saisies déjà décidées' : 'Voir les saisies déjà décidées'}</button></div>
    ${voirTout && b.length ? `<div class="card"><h3>Déjà décidées</h3><div class="tableau"><table class="eq-table"><tbody>${b.map(ligne).join('')}</tbody></table></div></div>` : ''}`;
}

function vueAttente(ctx) {
  const {esc} = ctx, rj = ctx.rolesDuJour() || {}, roles = rj.roles || {}, k = Object.keys(roles);
  return ctx.carteMajServeur('voici qui fait quoi aujourd\'hui (planning). L\'avancement de chacun, les retards et les saisies à valider arrivent avec la mise à jour.')
    + `<div class="card"><h3>Qui fait quoi aujourd'hui</h3>${k.length ? `<div class="tableau"><table><thead><tr><th>Poste</th><th>Qui</th></tr></thead><tbody>${k.map(p => `<tr><td>${esc(p.charAt(0).toUpperCase() + p.slice(1))}</td><td>${esc((roles[p] || []).join(', '))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="alert w">Planning pas lu par la base.</div>'}
      <p class="mut">Source : ${esc(rj.source || 'planning de Kevin')} (lecture seule).</p></div>`;
}
function dessiner(el, ctx) {
  if (attente) { el.innerHTML = '<h2>Équipe</h2>' + vueAttente(ctx); return; }
  const n = D ? D.aValider : (V ? V.filter(x => x.statut === 'à valider').length : 0);
  el.innerHTML = `<h2>Équipe</h2><p class="mut eq-sous">${D ? 'Aujourd\'hui ' + ctx.esc(fr(D.date)) + ' · mis à jour à ' + ctx.esc(D.heure) : ''} <button class="btn petit" type="button" data-actualiser>Actualiser</button></p>
    <div class="chips"><button type="button" class="chip" data-onglet="jour" aria-pressed="${onglet === 'jour'}">Aujourd'hui</button><button type="button" class="chip" data-onglet="valider" aria-pressed="${onglet === 'valider'}">À valider${n ? ' (' + n + ')' : ''}</button></div>
    <div class="eq-corps">${onglet === 'jour' ? vueJour(ctx) : vueValider(ctx)}</div><div class="eq-msg" role="status"></div>`;
}

async function charger(ctx, el) {
  const msg = (t, nv = 'b') => { const z = el.querySelector('.eq-msg'); if (z) z.innerHTML = t ? `<div class="alert ${nv}">${ctx.esc(t)}</div>` : ''; };
  try {
    if (onglet === 'jour') D = await ctx.api('equipe.jour', {});
    else { const r = await ctx.api('equipe.a_valider', {tout: voirTout}); V = r.liste || []; if (D) D.aValider = V.filter(x => x.statut === 'à valider').length; }
    dessiner(el, ctx);
  } catch (e) { if (ctx.actionAbsente(e)) { attente = true; dessiner(el, ctx); return; } dessiner(el, ctx); msg(e.message); }
}

A.modules.equipe = {
  titre: 'Équipe',
  icone: IC('<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c.8-3.5 3.2-5 6-5s5.2 1.5 6 5M14.5 15.5c2.5-.3 5 .9 6 4"/>'),
  groupe: 'journee',
  responsables: true,                    // Kevin + réglage equipe.responsables (Xavier) ; Kevin peut cocher d'autres personnes
  roles: ['kevin'],
  css: true,
  tuile(ctx) { return {titre: 'Équipe', sous: 'qui fait quoi, retards, saisies à valider', etat: ''}; },
  async rendre(el, ctx) {
    const p = ctx.params || {};
    if (p.onglet === 'valider' || p.onglet === 'jour') onglet = p.onglet;
    dessiner(el, ctx);
    let refus = null;
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      const msg = (t, nv = 'b') => { const z = el.querySelector('.eq-msg'); if (z) z.innerHTML = t ? `<div class="alert ${nv}">${ctx.esc(t)}</div>` : ''; };
      if (b.dataset.onglet) { onglet = b.dataset.onglet; dessiner(el, ctx); charger(ctx, el); return; }
      if (b.dataset.actualiser !== undefined) { charger(ctx, el); return; }
      if (b.dataset.tout !== undefined) { voirTout = !voirTout; charger(ctx, el); return; }
      if (b.dataset.lien) { const [n, q] = b.dataset.lien.split('?'), pr = {}; if (q) new URLSearchParams(q).forEach((v, k) => { pr[k] = v; }); ctx.aller(n, pr); return; }
      if (b.dataset.faitEq) {
        b.disabled = true;
        try { await ctx.api('journee.fait', {tache: b.dataset.faitEq, _ecriture: true}); await charger(ctx, el); } catch (x) { msg(x.message); b.disabled = false; }
        return;
      }
      if (b.dataset.valider) {
        b.disabled = true;
        try { await ctx.api('equipe.valider', {id: b.dataset.valider, decision: 'valide', _ecriture: true}); await charger(ctx, el); msg('Validé.', 'o'); } catch (x) { msg(x.message); b.disabled = false; }
        return;
      }
      if (b.dataset.refuser) { refus = b.dataset.refuser; const z = el.querySelector('.eq-refus'); z.classList.remove('hide'); z.querySelector('input').focus(); return; }
      if (b.dataset.refuserNon !== undefined) { refus = null; el.querySelector('.eq-refus').classList.add('hide'); return; }
      if (b.dataset.refuserOk !== undefined && refus) {
        const remarque = el.querySelector('#eqRemarque').value.trim();
        if (!remarque) { msg('Dis pourquoi en quelques mots : la personne le lira.'); return; }
        b.disabled = true;
        try { await ctx.api('equipe.valider', {id: refus, decision: 'refuse', remarque, _ecriture: true}); refus = null; await charger(ctx, el); msg('Refusé : la personne a reçu un message.', 'o'); }
        catch (x) { msg(x.message); b.disabled = false; }
      }
    });
    await charger(ctx, el);
  },
  demo: {
    jour: (d, ctx) => {
      const DJ = A.demoJournee; if (!DJ) throw new Error('Démo : module journee absent.');
      if (!DJ.responsable(ctx.utilisateur)) throw new Error('Réservé à Kevin et au responsable d\'équipe.');
      const pers = ctx.personnes().filter(p => ['salarie', 'chauffeur', 'kevin'].includes(p.role));
      const personnes = pers.map(p => { const r = DJ.tachesPour(p.prenom), s = r.taches.filter(t => t.owner !== 'équipe');
        return {prenom: p.prenom, role: p.role, postes: r.postes, taches: s, faits: s.filter(t => t.fait).length, total: s.length, retards: s.filter(t => t.etat === 'retard').length, urgents: s.filter(t => t.etat === 'urgent').length, horsTest: false}; });
      const equipe = DJ.toutes().filter(t => t.owner === 'équipe').map(t => ({...t, etat: DJ.etat(t)}));
      return {date: DJ.auj(), heure: DJ.hm(), planning: {source: 'planning (démo)', erreur: '', roles: Object.keys(DJ.roles).map(k => ({id: k, titre: DJ.postes[k] ? DJ.postes[k].titre : k, qui: DJ.roles[k]}))},
        personnes, equipe, retards: personnes.reduce((s, x) => s + x.retards, 0) + equipe.filter(t => t.etat === 'retard').length,
        aValider: DJ.E.aValider.filter(x => x.statut === 'à valider').length, alertes: DJ.alertesPour(ctx.utilisateur), responsables: ['Xavier'], semaineTest: null};
    },
    a_valider: (d, ctx) => { const DJ = A.demoJournee; if (!DJ.responsable(ctx.utilisateur)) throw new Error('Réservé à Kevin et au responsable d\'équipe.'); return {liste: DJ.E.aValider.filter(x => d.tout || x.statut === 'à valider')}; },
    valider: (d, ctx) => {
      const DJ = A.demoJournee, x = DJ.E.aValider.find(v => v.id === d.id);
      if (!x) throw new Error('Saisie introuvable.');
      if (x.statut !== 'à valider') throw new Error('Déjà décidé.');
      if (d.decision === 'refuse' && !String(d.remarque || '').trim()) throw new Error('Dis pourquoi (quelques mots) : la personne le lira.');
      Object.assign(x, {statut: d.decision === 'valide' ? 'validé' : 'refusé', decidePar: ctx.utilisateur.prenom, decideLe: DJ.hm(), remarque: d.remarque || ''});
      DJ.garder();
      if (d.decision === 'refuse') A.socle.demoEtat.messages.push({id: 'mv' + x.id, date: Date.now(), de: ctx.utilisateur.prenom, a: x.prenom, texte: 'Ta saisie « ' + x.resume + ' » n\'est pas validée : ' + d.remarque, lien: x.lien, luPar: []});
      return {id: x.id, statut: x.statut};
    }
  }
};
})();
