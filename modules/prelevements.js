/* Arvorik – santé 2, lot T : « Prélèvements de lait » (C5).
   Le salarié note ses 2 pots en quelques touchers (vache et quartier déjà remplis quand il vient d'une carte) ; la liste montre ce qui
   attend un résultat ; Kevin et Xavier saisissent le résultat du laboratoire. Serveur : apps-script/SantePrelevements.gs
   (sante.prelevements, sante.prelevement_noter, sante.prelevement_suivre). Sans réseau : la saisie passe par la file d'attente du socle.
   Le rappel court est écrit ici ; la procédure complète vient des « compléments » de la santé v6 quand ils sont là (jamais dans le dépôt).
   Aucune dose, aucun médicament, aucun prix : l'écran ne propose aucun traitement. */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const p2 = n => String(n).padStart(2, '0');
const QUARTIERS = [['AVG', 'avant gauche'], ['AVD', 'avant droit'], ['ARG', 'arrière gauche'], ['ARD', 'arrière droit']];
const MOTIFS = [['clinique', 'Mammite'], ['cellules_1m', 'Cellules > 1 million'], ['echec', 'Échec'], ['rechute', 'Rechute'], ['cas_grave', 'Cas grave']];
const GRAVITES = [['1', '1'], ['2', '2'], ['3', '3'], ['sans_signe', 'Sans signe']];
const RESULTATS = [['germe', 'Germe trouvé'], ['pas_de_pousse', 'Pas de pousse'], ['contamine', 'Contaminé']];
const FAMILLES = [['staph_dore', 'Staph. doré'], ['str_agalactiae', 'Str. agalactiae'], ['environnement', 'Str. uberis ou germe d\'environnement'], ['gram_plus', 'Autre Gram +'], ['gram_moins', 'Colibacille ou autre Gram −'], ['autre', 'Autre']];
const nom = (l, v) => (l.find(x => x[0] === v) || [v, v || ''])[1];
const jjmm = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] : ''; };
const isoLocal = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes());
const nouvelId = () => 'pl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const quartierDe = x => String(x.quartier || (x.quartiers || [])[0] || '');

/* notés sur ce téléphone, pas encore partis (préfixe arvorik_s6_ : effacé à la déconnexion) */
const CLE = 'arvorik_s6_prelev';
const lireLoc = () => { try { const l = JSON.parse(localStorage.getItem(CLE) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const ecrireLoc = l => { try { localStorage.setItem(CLE, JSON.stringify(l.slice(-40))); } catch (e) { /* la file du socle garde la saisie */ } };
const oublier = e => { const d = (e && e.detail) || {}; if (/^sante\.prelevement/.test(d.action || '')) ecrireLoc(lireLoc().filter(x => x.id !== d._id)); };
if (typeof document !== 'undefined' && document.addEventListener) { document.addEventListener('arvorik:envoye', oublier); document.addEventListener('arvorik:abandon', oublier); }

const listeDe = r => Array.isArray(r) ? r : (r && Array.isArray(r.liste) ? r.liste : []);
const attend = x => !x.resultat && x.statut !== 'resultat' && x.statut !== 'clos';
/* étiquette de la carte d'une vache (« Bovins à consulter ») */
function etiquette(S, numero) {
  const n = String(numero);
  if (lireLoc().some(x => x.type === 'noter' && String(x.animal) === n)) return {texte: 'Prélèvement noté sur le téléphone, pas encore parti.', attente: true};
  const l = listeDe(S && S.prelevements).filter(x => x && String(x.animal) === n);
  const a = l.filter(attend).pop();
  if (a) return {texte: 'Prélevée le ' + jjmm(a.fait_le) + ', résultat attendu.', attente: true};
  const r = l.filter(x => x.resultat).pop();
  return r ? {texte: 'Résultat du labo : ' + nom(RESULTATS, r.resultat).toLowerCase() + (r.germes ? ' (' + r.germes + ')' : '') + '.', attente: false} : {texte: '', attente: false};
}

const RAPPEL = ['AVANT de traire et AVANT tout traitement : 2 pots stériles par quartier.', 'Gants, ou mains lavées et désinfectées.', 'Nettoie et sèche le trayon. Jette les 3 premiers jets.',
  'Alcool sur le bout du trayon jusqu\'à coton propre. Laisse sécher.', 'Ouvre le pot au dernier moment. Ne touche ni le bord ni le bouchon.', 'Au froid tout de suite. Pot 1 à la clinique, pot 2 au congélateur après 24 h.'];
function blocRappel(complet) {
  return `<details class="pl-rappel" open><summary><b>Rappel (à valider)</b></summary><ol>${RAPPEL.map(x => `<li>${escH(x)}</li>`).join('')}</ol>
    <p><b>Cas grave : appelle d'abord.</b> Les soins n'attendent pas le résultat.</p></details>
    ${complet ? `<details class="pl-complet"><summary>Toute la procédure</summary><div style="white-space:pre-wrap">${escH(complet)}</div></details>` : ''}`;
}
const puces = (nomG, l, choisis) => `<div class="pl-choix" data-g="${nomG}">${l.map(([v, t]) => `<button type="button" class="btn petit" data-v="${v}" aria-pressed="${choisis.includes(v)}">${escH(t)}</button>`).join('')}</div>`;

function formulaire(z, ctx, pre, complet, apres) {
  const st = {quartiers: QUARTIERS.some(q => q[0] === pre.quartier) ? [pre.quartier] : [], motif: pre.motif || 'clinique', gravite: pre.motif === 'cellules_1m' ? 'sans_signe' : '', traite: '', pot1: 'frigo', pot2: 'frigo'};
  const id = nouvelId();
  const sel = (idc, l) => `<select id="${idc}" class="champ"><option value="">non fait</option>${l.map(v => `<option>${v}</option>`).join('')}</select>`;
  z.innerHTML = `<div class="card pl-form"><h3>Noter un prélèvement</h3>
    <label for="pl-num">Vache (relis le numéro sur la boucle)</label><input id="pl-num" class="champ" inputmode="numeric" autocomplete="off" value="${escH(pre.animal || '')}">
    <div class="mut">Quartier(s)</div>${puces('quartiers', QUARTIERS, st.quartiers)}
    <div class="pl-pots"></div>
    <div class="mut">Pourquoi</div>${puces('motif', MOTIFS, [st.motif])}
    <div class="mut">Gravité de la mammite</div>${puces('gravite', GRAVITES, [st.gravite])}
    <div class="mut">Traitement déjà commencé ?</div>${puces('traite', [['non', 'Non'], ['oui', 'Oui']], [])}
    <div class="pl-lequel hide"><label for="pl-lequel">Lequel, et quand</label><input id="pl-lequel" class="champ" maxlength="120"></div>
    <details class="pl-plus"><summary>Heure, pots, CMT</summary>
      <label for="pl-quand">Date et heure du prélèvement</label><input id="pl-quand" type="datetime-local" class="champ" value="${isoLocal(new Date())}">
      <div class="mut">Où est le pot 1</div>${puces('pot1', [['frigo', 'Frigo'], ['congélateur', 'Congélateur'], ['glacière', 'Glacière'], ['déposé à la clinique', 'À la clinique']], [st.pot1])}
      <div class="mut">Où est le pot 2</div>${puces('pot2', [['frigo', 'Frigo'], ['congélateur', 'Congélateur']], [st.pot2])}
      ${QUARTIERS.map(([q, t]) => `<label for="pl-cmt-${q}">CMT ${t}</label>${sel('pl-cmt-' + q, ['0', '1', '2', '3', '4'])}`).join('')}
    </details>
    ${blocRappel(complet)}
    <div class="pl-msg"></div>
    <div class="btns deux"><button type="button" class="btn pri" data-enr>Enregistrer</button><button type="button" class="btn" data-annuler>Annuler</button></div></div>`;
  const num = z.querySelector('#pl-num'), msg = z.querySelector('.pl-msg'), enr = z.querySelector('[data-enr]');
  const pots = () => {
    z.querySelector('.pl-pots').innerHTML = st.quartiers.length ? `<p class="pl-ecrire">Écris sur les pots : ${st.quartiers.map(q => `<b>${escH(num.value.trim() || '?')} ${q} 1</b> et <b>${escH(num.value.trim() || '?')} ${q} 2</b>`).join(' ; ')}, avec la date et l'heure.</p>` : '';
  };
  num.addEventListener('input', pots); pots();
  z.querySelector('.pl-form').addEventListener('click', e => {
    const b = e.target.closest('.pl-choix button'); if (!b) return;
    const g = b.parentNode.dataset.g, v = b.dataset.v;
    if (g === 'quartiers') { st.quartiers = st.quartiers.includes(v) ? st.quartiers.filter(x => x !== v) : st.quartiers.concat(v); b.setAttribute('aria-pressed', st.quartiers.includes(v)); pots(); }
    else { st[g] = v; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); }
    if (g === 'traite') z.querySelector('.pl-lequel').classList.toggle('hide', v !== 'oui');
  });
  z.querySelector('[data-annuler]').addEventListener('click', () => apres(''));
  enr.addEventListener('click', async () => {
    const n = num.value.trim(), dire = t => { msg.innerHTML = `<div class="alert b">${escH(t)}</div>`; };
    if (!/^\d{2,6}$/.test(n)) return dire('Écris le numéro de la vache.');
    if (!st.quartiers.length) return dire('Touche le ou les quartiers prélevés.');
    if (!st.gravite) return dire('Touche la gravité (ou « Sans signe »).');
    if (!st.traite) return dire('Réponds : traitement déjà commencé ?');
    enr.disabled = true; msg.innerHTML = '';
    const d = {_ecriture: true, _id: id, id, animal: n, quartiers: st.quartiers, motif: st.motif, gravite: st.gravite, fait_le: z.querySelector('#pl-quand').value || isoLocal(new Date()),
      pots: st.quartiers.reduce((o, q) => { o[q] = [n + ' ' + q + ' 1', n + ' ' + q + ' 2']; return o; }, {}), traitement_commence: st.traite, conservation_pot_1: st.pot1, conservation_pot_2: st.pot2};
    if (st.traite === 'oui') d.traitement_lequel = z.querySelector('#pl-lequel').value.trim();
    QUARTIERS.forEach(([q]) => { const v = z.querySelector('#pl-cmt-' + q).value; if (v) d['cmt_' + q.toLowerCase()] = v; });
    try {
      const r = await ctx.api('sante.prelevement_noter', d);
      if (r && r.enAttente) ecrireLoc(lireLoc().concat({type: 'noter', id, animal: n, quartiers: st.quartiers, fait_le: d.fait_le}));
      apres(r && r.enAttente ? 'Pas de réseau : prélèvement gardé sur le téléphone, envoyé au retour du réseau.' : 'Prélèvement enregistré. Note-le aussi dans la remarque Horizon.', r && r.enAttente);
    } catch (e) {
      enr.disabled = false;
      dire(ctx.actionAbsente && ctx.actionAbsente(e) ? 'La base n\'est pas encore à jour : le prélèvement n\'est pas parti. Note-le sur la feuille.' : (e.message || String(e)));
    }
  });
}

function formResultat(z, ctx, x, apres) {
  const st = {resultat: ''};
  z.innerHTML = `<div class="pl-res"><div class="mut">Résultat du laboratoire</div>${puces('resultat', RESULTATS, [])}
    <div class="pl-germe hide"><label for="pl-fam">Famille du germe</label><select id="pl-fam" class="champ"><option value="">choisir</option>${FAMILLES.map(f => `<option value="${f[0]}">${escH(f[1])}</option>`).join('')}</select>
      <label for="pl-germes">Germe(s), comme écrit sur le résultat</label><input id="pl-germes" class="champ" maxlength="200">
      <label for="pl-abg">Antibiogramme (facultatif)</label><textarea id="pl-abg" rows="2" class="champ" maxlength="500"></textarea></div>
    <label for="pl-recu">Reçu le</label><input id="pl-recu" type="date" class="champ" value="${isoLocal(new Date()).slice(0, 10)}">
    <label for="pl-cond">Conduite décidée (facultatif)</label><textarea id="pl-cond" rows="2" class="champ" maxlength="500"></textarea>
    <div class="pl-msg"></div><div class="btns"><button type="button" class="btn pri" data-ok>Enregistrer le résultat</button></div></div>`;
  z.querySelector('.pl-res').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const msg = z.querySelector('.pl-msg'), dire = t => { msg.innerHTML = `<div class="alert b">${escH(t)}</div>`; };
    if (b.dataset.v) { st.resultat = b.dataset.v; b.parentNode.querySelectorAll('button').forEach(y => y.setAttribute('aria-pressed', y === b)); z.querySelector('.pl-germe').classList.toggle('hide', st.resultat !== 'germe'); return; }
    if (!b.hasAttribute('data-ok')) return;
    const v = i => z.querySelector(i).value.trim(), germe = st.resultat === 'germe';
    if (!st.resultat) return dire('Touche le résultat.');
    if (germe && (!v('#pl-fam') || !v('#pl-germes'))) return dire('Choisis la famille et écris le germe.');
    b.disabled = true;
    try {
      const r = await ctx.api('sante.prelevement_suivre', {_ecriture: true, id: x.id, evenement: 'resultat', recu_le: v('#pl-recu'), resultat: st.resultat,
        famille: germe ? v('#pl-fam') : null, germes: germe ? v('#pl-germes') : '', antibiogramme: germe ? v('#pl-abg') : '', conduite: v('#pl-cond')});
      apres(r && r.enAttente ? 'Pas de réseau : résultat gardé, envoyé au retour du réseau.' : 'Résultat enregistré.' + (st.resultat === 'contamine' ? ' Refais 2 pots.' : ''), r && r.enAttente);
    } catch (err) { b.disabled = false; dire(err.message || String(err)); }
  });
}

function carte(x, dir) {
  const q = quartierDe(x), res = !attend(x);
  return `<div class="card pl-c" data-id="${escH(x.id)}"><p class="pl-t"><b>${escH(x.animal)}</b> · ${escH(nom(QUARTIERS, q))} · prélevée le ${escH(jjmm(x.fait_le))}${x.qui ? ' par ' + escH(x.qui) : ''}</p>
    ${res ? `<p>Résultat : <b>${escH(x.resultat ? nom(RESULTATS, x.resultat) : 'clos')}</b>${x.germes ? ' · ' + escH(x.germes) : ''}${x.conduite ? '<br>Conduite : ' + escH(x.conduite) : ''}</p>
      ${x.resultat === 'contamine' ? '<div class="btns"><button type="button" class="btn" data-pl="refaire">Refaire 2 pots</button></div>' : ''}`
    : `<p class="mut">${x.envoye_le || x.statut === 'envoye' ? 'Pot 1 envoyé. Résultat attendu.' : 'Pot 1 pas encore envoyé.'}</p>
      <div class="btns deux">${x.envoye_le || x.statut === 'envoye' ? '' : '<button type="button" class="btn petit" data-pl="envoye">Pot 1 porté au labo</button>'}${x.pot2_congele_le ? '' : '<button type="button" class="btn petit" data-pl="congele">Pot 2 au congélateur</button>'}</div>
      ${dir ? '<div class="btns"><button type="button" class="btn pri" data-pl="resultat">Saisir le résultat</button></div>' : ''}`}
    <div class="pl-zone"></div></div>`;
}

A.prelevements = {etiquette};
A.modules.prelevements = {
  titre: 'Prélèvements de lait', groupe: 'sante', roles: ['salarie', 'kevin'],   // comme l'écran Santé : le serveur demande le même droit
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3h8M9 3v5l-3 8a4 4 0 0 0 4 5h4a4 4 0 0 0 4-5l-3-8V3M7 14h10"/></svg>',
  /* sans le serveur de la santé 2 : pas de tuile */
  ouvertPour: () => !!(A.santeAlertes && A.santeAlertes.serveurNeuf()),
  async rendre(el, ctx, message, garde) {
    /* venu d'une carte : la vache et le quartier sont pris une fois, puis oubliés */
    const p = ctx.params || {}, pre = p.animal ? {animal: p.animal, quartier: p.quartier, motif: p.motif} : null;
    delete p.animal; delete p.quartier; delete p.motif;
    const dir = !!(A.santeAlertes && A.santeAlertes.direction(ctx));
    let complet = '';
    try { const S6 = A.sante6, c = S6 && S6.complements ? await S6.complements(ctx) : null; const t = c && c.prelevement && c.prelevement.procedure; complet = Array.isArray(t) ? t.join('\n') : String(t || ''); } catch (e) { /* compléments absents */ }
    el.innerHTML = `<h2>Prélèvements de lait</h2>${message ? `<div class="alert ${garde ? 'w' : 'o'} pl-fait">${escH(message)}</div>` : ''}<div class="pl-haut"></div><div class="pl-liste"><p class="mut">Chargement…</p></div>`;
    const haut = el.querySelector('.pl-haut'), z = el.querySelector('.pl-liste');
    const retour = (m, g) => this.rendre(el, ctx, m, g);
    const bouton = () => { haut.innerHTML = '<div class="btns"><button type="button" class="btn pri" data-pl="nouveau">+ Noter un prélèvement</button></div>'; haut.querySelector('button').addEventListener('click', () => formulaire(haut, ctx, {}, complet, retour)); };
    if (pre) formulaire(haut, ctx, pre, complet, retour); else bouton();
    let l = [], rappels = [];
    try { const r = await ctx.api('sante.prelevements', {}); l = listeDe(r); rappels = (r && r.rappels) || []; }
    catch (e) {
      if (ctx.actionAbsente && ctx.actionAbsente(e)) { haut.innerHTML = ''; z.innerHTML = ''; throw e; }
      z.innerHTML = '<div class="alert w">Liste pas chargée (réseau). Tu peux quand même noter : ça partira tout seul.</div>';
      z.insertAdjacentHTML('beforeend', locaux());
      return;
    }
    function locaux() {
      return lireLoc().filter(x => x.type === 'noter').map(x => `<div class="card pl-c pl-loc"><p><b>${escH(x.animal)}</b> · ${escH((x.quartiers || []).map(q => nom(QUARTIERS, q)).join(', '))} · ${escH(jjmm(x.fait_le))}</p><p class="mut">Sur le téléphone, pas encore parti.</p></div>`).join('');
    }
    const att = l.filter(attend), fin = l.filter(x => !attend(x)).slice(-10).reverse();
    z.innerHTML = `${rappels.map(r => `<div class="alert w">${escH(typeof r === 'string' ? r : [r.animal, r.texte || r.message].filter(Boolean).join(' : '))}</div>`).join('')}${locaux()}
      <h3 class="bloc">En attente de résultat (${att.length})</h3>${att.map(x => carte(x, dir)).join('') || '<p class="mut">Aucun.</p>'}
      ${fin.length ? `<h3 class="bloc">Résultats</h3>${fin.map(x => carte(x, dir)).join('')}` : ''}`;
    z.addEventListener('click', async e => {
      const b = e.target.closest('[data-pl]'); if (!b || b.disabled) return;
      const c = b.closest('.pl-c'), x = l.find(y => String(y.id) === c.dataset.id), q = b.dataset.pl;
      if (q === 'resultat') return formResultat(c.querySelector('.pl-zone'), ctx, x, retour);
      if (q === 'refaire') { formulaire(haut, ctx, {animal: x.animal, quartier: quartierDe(x), motif: x.motif}, complet, retour); return haut.scrollIntoView(); }
      b.disabled = true;
      try { const r = await ctx.api('sante.prelevement_suivre', {_ecriture: true, id: x.id, evenement: q}); b.textContent = r && r.enAttente ? 'Gardé, envoi au retour du réseau' : 'Noté ✓'; }
      catch (err) { b.disabled = false; c.querySelector('.pl-zone').innerHTML = `<div class="alert w">${escH(err.message || err)}</div>`; }
    });
  }
};
})();
