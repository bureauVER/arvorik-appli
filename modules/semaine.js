/* Module « La semaine » (v0.6.5) – Ferme d'Arvorik. Kevin et les responsables seulement.
   - Une ligne par jour, une étiquette par mélangeuse : « pesée » (dans l'appli), « déclarée » (faite comme prévu, sans pesée), « reprise »
     (notée après coup par Claude) ; qui, à quelle heure, combien de kilos ; en haut « 3 pesées sur 18 ».
     Action melangeuse.semaine {du, au} (apps-script/Melangeuse.gs) → {jours: [{date, chargements: [{tournee, etiquette, par, heure, total, tapes}]}], compte}.
   - Messages urgents : qui a lu, qui n'a pas lu, qui n'a pas encore l'appli.
     Action socle.urgents (apps-script/Api.gs) → [{id, quand, texte, a, luPar, pasLu, sansAppli}] (l'API rend une liste dans « donnees »).
   Les deux parties sont indépendantes : si l'une ne répond pas, l'autre s'affiche. Serveur pas à jour : carte d'attente.
   v0.6.7 : les aliments « déclarés » (pas pesés) sont nommés ; Kevin corrige leur poids ici, même après « Terminé » (melangeuse.corriger, apresFin).
   Le reste est en lecture seule. Démo : données inventées (melangeuse.js, demoSemaine). */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const kg = n => Math.round(Number(n) || 0).toLocaleString('fr-FR');
const hFr = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) + ' h ' + m[2] : ''; };
const JOURS = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const date = iso => new Date(iso + 'T12:00:00');
const isoDe = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const plus = (iso, n) => { const d = date(iso); d.setDate(d.getDate() + n); return isoDe(d); };
const lundi = iso => plus(iso, -((date(iso).getDay() + 6) % 7));
const s = (n, mot) => n + ' ' + mot + (n > 1 ? 's' : '');
const TOURNEE = {PREMIX: 'Prémix', PLEMY: 'Plémy'};
const nomTournee = t => TOURNEE[t] || String(t || 'Mélangeuse').replace(/^VL(\d*)$/, (x, n) => n ? 'Vaches ' + n : 'Vaches');
const COULEUR = {'pesée': 'vert', 'déclarée': 'bleu', 'reprise': 'gris'};
/* du lundi au dimanche */
function periodeTxt(du) {
  const a = date(du), b = date(plus(du, 6)), m = a.getMonth() === b.getMonth();
  return `Du ${a.getDate()}${m ? '' : ' ' + MOIS[a.getMonth()]} au ${b.getDate()} ${MOIS[b.getMonth()]}`;
}
/* « pesée, 2 poids tapés » */
const etiquetteTxt = c => c.etiquette + (c.etiquette === 'pesée' && c.tapes > 0 ? `, ${c.tapes} poids tapé${c.tapes > 1 ? 's' : ''}` : '') + (c.declares > 0 ? `, ${c.declares} aliment${c.declares > 1 ? 's' : ''} déclaré${c.declares > 1 ? 's' : ''}` : '')
  + (c.corriges > 0 ? `, ${c.corriges} poids corrigé${c.corriges > 1 ? 's' : ''} par Kevin` : '');   // v0.6.7
const liste = x => (Array.isArray(x) ? x : String(x ?? '').split(',')).map(y => String(y).trim()).filter(Boolean);
const GROUPE = {tous: 'tout le monde', salarie: 'les salariés', chauffeur: 'les chauffeurs', nutritionniste: 'les nutritionnistes', kevin: 'Kevin'};
/* l'API range une liste dans « donnees » */
const urgentsDe = r => Array.isArray(r) ? r : (r && (Array.isArray(r.donnees) ? r.donnees : Array.isArray(r.urgents) ? r.urgents : null)) || [];

function semaineHtml(r, peut) {
  const C = r.compte || {}, n = C.total || 0;
  const puces = [['vert', s(C.pesee || 0, 'pesée')], ['bleu', s(C.declaree || 0, 'déclarée')], ['gris', s(C.reprise || 0, 'reprise')]].concat(C.autre ? [['orange', C.autre + ' à vérifier']] : []);
  const ligne = c => `<li><span class="sem-et ${COULEUR[c.etiquette] || 'orange'}">${esc(etiquetteTxt(c))}</span>
      <span class="sem-d"><b>${esc(nomTournee(c.tournee))} · ${kg(c.total)} kg</b><small>${esc([c.par, hFr(c.heure)].filter(Boolean).join(' · '))}</small></span>${(c.declare || []).map(x => `<div class="sem-decl"><span>Déclaré, pas pesé : <b>${esc(x.aliment)}, ${kg(x.kg)} kg</b></span>${peut ? `<button class="btn" type="button" data-cor="${esc(JSON.stringify({id: c.id, ordre: x.ordre, n: x.n, aliment: x.aliment, kg: x.kg}))}">Corriger</button>` : ''}</div>`).join('')}</li>`;
  return `<div class="card sem-tete"><div class="sem-gros">${n ? `${s(C.pesee || 0, 'pesée')} sur ${n}` : 'Aucune mélangeuse notée'}</div>
      ${n ? `<div class="sem-puces">${puces.map(p => `<span class="sem-et ${p[0]}">${esc(p[1])}</span>`).join('')}</div><p class="mut">Reprise = notée après coup par Claude.</p>` : ''}</div>
    <div class="card sem-jours"><h3>Jour par jour</h3>${(r.jours || []).map(j => `<div class="sem-jour" data-jour="${esc(j.date)}"><b class="sem-j">${JOURS[date(j.date).getDay()]} ${date(j.date).getDate()}</b>
      ${j.chargements.length ? `<ul>${j.chargements.map(ligne).join('')}</ul>` : '<span class="mut">Rien de noté</span>'}</div>`).join('')}</div>`;
}
function urgentsHtml(l) {
  if (!l.length) return '<div class="card"><h3>Messages urgents</h3><p>Aucun message urgent depuis 14 jours.</p></div>';
  const qui = (cls, titre, x) => x.length ? `<p class="sem-qui ${cls}"><b>${titre}</b> ${esc(x.join(', '))}</p>` : '';
  return `<div class="card"><h3>Messages urgents</h3>${l.map(m => {
    const lu = liste(m.luPar), pas = liste(m.pasLu), sans = liste(m.sansAppli);
    return `<div class="sem-urg${lu.length ? '' : ' rouge'}"><small>${esc([m.quand, liste(m.a).length ? 'pour ' + liste(m.a).map(x => GROUPE[x] || x).join(', ') : ''].filter(Boolean).join(' · '))}</small><p class="sem-txt">${esc(m.texte)}</p>
      ${lu.length ? qui('ok', 'Lu par', lu) : '<p class="sem-qui ko"><b>Lu par personne</b></p>'}${qui('ko', 'Pas lu :', pas)}${qui('', 'Pas encore l\'appli :', sans)}</div>`;
  }).join('')}</div>`;
}

let SEMAINE_VUE = '';
function rendre(el, ctx) {
  /* « Actualiser » (ctx.redessin) : on reste sur la semaine affichée ; ouvrir l'écran : la semaine en cours */
  let du = (ctx.redessin && SEMAINE_VUE) || lundi(ctx.aujourdhui), tour = 0;
  el.classList.add('sem');
  el.innerHTML = `<h2>La semaine</h2>
    <div class="sem-nav"><button class="btn" type="button" data-sem="-7" aria-label="Semaine d'avant">‹</button><b class="sem-per" aria-live="polite"></b><button class="btn" type="button" data-sem="7" aria-label="Semaine d'après">›</button></div>
    <div class="sem-mel" aria-live="polite"></div><div class="sem-msg" aria-live="polite"></div>`;
  const zMel = el.querySelector('.sem-mel'), zMsg = el.querySelector('.sem-msg');
  /* une partie de l'écran : attente, réponse, serveur pas à jour, ou panne avec « Réessayer » */
  async function partie(z, titre, appel, html, enAttendant, bonne) {
    z.innerHTML = `<div class="card"><h3>${titre}</h3><p class="mut">Je cherche…</p></div>`;
    let h;
    try { h = html(await appel()); }
    catch (e) {
      const absente = ctx.actionAbsente(e) || (ctx.demo && /non prévue/.test(String(e.message)));
      h = absente ? ctx.carteMajServeur(enAttendant)
        : `<div class="card"><h3>${titre}</h3><p>${ctx.enLigne() ? esc(e.message || e) : 'Pas de réseau.'}</p><button class="btn" type="button" data-encore>Réessayer</button></div>`;
    }
    if (!bonne()) return;
    z.innerHTML = h;
    const b = z.querySelector('[data-encore]'); if (b) b.addEventListener('click', () => partie(z, titre, appel, html, enAttendant, bonne));
  }
  function melangeuses() {
    const t = ++tour, d = SEMAINE_VUE = du;
    el.querySelector('.sem-per').textContent = periodeTxt(d);
    el.querySelector('[data-sem="7"]').disabled = d >= lundi(ctx.aujourdhui);
    return partie(zMel, 'Mélangeuses', () => ctx.api('melangeuse.semaine', {du: d, au: plus(d, 6)}), r => semaineHtml(r, ctx.utilisateur && /^(kevin|admin)$/.test(ctx.utilisateur.role)), 'l\'écran Mélangeuse marche comme avant.', () => t === tour);
  }
  /* Kevin corrige un aliment déclaré : le bon poids, puis « Garder ce poids ». Même poids renvoyé après un échec : même numéro d'envoi, compté une fois */
  zMel.addEventListener('click', async e => {
    const b = e.target.closest('[data-cor]'), g = e.target.closest('[data-garder]'), z = (b || g) && (b || g).closest('.sem-decl');
    if (b) {
      z.dataset.x = b.dataset.cor; const x = JSON.parse(b.dataset.cor);
      z.innerHTML = `<label>${esc(x.aliment)} : le bon poids, en kg<input inputmode="numeric" autocomplete="off" value="${esc(x.kg)}"></label><button class="btn p" type="button" data-garder>Garder ce poids</button><p role="status"></p>`; z.querySelector('input').focus();
    } else if (g) {
      const x = JSON.parse(z.dataset.x), t = z.querySelector('input').value.replace(/\s/g, '').replace(',', '.'), dit = z.querySelector('p');
      if (!/^\d+(\.\d+)?$/.test(t) || Number(t) > 20000) { dit.textContent = 'Tape d\'abord le poids, en kg.'; return; }
      if (z.dataset.t !== t) { z.dataset.t = t; z.dataset.env = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
      g.disabled = true; dit.textContent = 'J\'envoie…';
      try {
        const r = await ctx.api('melangeuse.corriger', {_ecriture: true, _id: z.dataset.env, apresFin: true, id: x.id, ordre: x.ordre, n: x.n, aliment: x.aliment, net: Number(t)});
        if (r && r.enAttente) dit.textContent = 'Gardé sur ce téléphone, pas encore parti.'; else await melangeuses();
      } catch (err) { g.disabled = false; dit.textContent = 'Pas corrigé : ' + (err.message || err); }
    }
  });
  el.querySelector('.sem-nav').addEventListener('click', e => { const b = e.target.closest('[data-sem]'); if (!b || b.disabled) return; du = plus(du, Number(b.dataset.sem)); melangeuses(); });
  return Promise.all([melangeuses(),
    partie(zMsg, 'Messages urgents', () => ctx.api('socle.urgents', {}), r => urgentsHtml(urgentsDe(r)), 'les messages sont dans l\'écran Messages.', () => true)]);
}

A.modules.semaine = {
  titre: 'La semaine',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 15l2 2 5-4"/></svg>',
  groupe: 'alim',
  roles: ['kevin'],
  responsables: true,   // Kevin et les responsables (réglage equipe.responsables) ; le serveur le vérifie aussi
  enAttendant: 'l\'écran Mélangeuse marche comme avant.',
  tuile: () => ({titre: 'La semaine', sous: 'mélangeuses, messages urgents', etat: 'ok'}),
  rendre,
  _test: {lundi, periodeTxt, etiquetteTxt, urgentsDe, semaineHtml, urgentsHtml}
};
})();
