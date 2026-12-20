/* Arvorik v0.6.0 – module « Santé du troupeau » (lot 7) : diagnostic collectif par les fiches T de l'encyclopédie santé v6.
   Pour qui : les salariés et Kevin, quand la santé v6 est ouverte pour eux (réglage sante.v6.ouvert_pour).
   Ce que montre l'écran (téléphone 390 × 844, gros boutons, phrases courtes) :
   - SEULEMENT ce qui est orange ou rouge, rouge d'abord. Pour chaque alerte : le constat (le chiffre), le seuil écrit dans la
     fiche (ou choisi par Kevin), depuis quand, et UN bouton « Suivre la fiche T-x » qui ouvre la fiche dans le joueur d'arbre de la
     santé v6 : ctx.aller('sante', {fiche, alerte}). Fiche suivie : « Suivie par Alexis à 13 h 20 » (l'alerte reste tant que le
     chiffre est mauvais) ;
   - rien d'orange ni de rouge : « Rien à signaler au passage de 13 h » (vert), et rien d'autre ;
   - en bas, replié : « Toutes les fiches » (ouvrir une fiche à la main) ; pour Kevin et la direction : les déclencheurs sans
     donnée et sans seuil (les seuils manquants se choisissent dans « Santé · à régler »).
   Les calculs sont faits par le serveur (apps-script/Sante6Troupeau.gs, aux passages de 5 h, 13 h et 17 h) : aucun seuil, aucune
   donnée de la ferme ici. Les routines (tarissement, naissance, pédiluve…) vont dans « Ma journée », pas sur cet écran.
   Actions : troupeau.etat (lecture gardée sur le téléphone : affichage immédiat), troupeau.suivi (écrit par l'écran de la fiche).
   La démo est inventée et marquée « exemple ». Voir docs/sante_v6.md § 10. */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICONE = IC('<path d="M3 12h4l3-7 4 14 3-7h4"/>');
const ACT_DEF = {TROUPEAU_ETAT: 'troupeau.etat', TROUPEAU_SUIVI: 'troupeau.suivi'};
const ACT = n => ((A.sante6 && A.sante6.C && A.sante6.C.ACTIONS) || {})[n] || ACT_DEF[n];
const escT = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const p2 = n => String(n).padStart(2, '0');

let DERNIER = null;            // dernier état lu (tuile sans attendre)

/* « 05:00 » → « 5 h » ; « 13:30 » → « 13 h 30 » */
function heureTexte(hm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hm || ''));
  return m ? Number(m[1]) + ' h' + (m[2] !== '00' ? ' ' + m[2] : '') : '';
}
/* « 2026-12-20T13:05:00 » → {jour: '2026-12-20', h: '13 h 05'} */
function instant(iso) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(String(iso || ''));
  return m ? {jour: m[1], h: heureTexte(m[2] + ':' + m[3]), dm: m[1].slice(8, 10) + '/' + m[1].slice(5, 7)} : null;
}
function depuisTexte(a, E) {
  const d = instant(a.depuis); if (!d) return '';
  return d.jour === E.jour ? 'Depuis ' + d.h : 'Depuis le ' + d.dm;
}
const rang = n => (n === 'rouge' ? 0 : n === 'orange' ? 1 : 2);
/* seulement l'orange et le rouge, rouge d'abord */
const aMontrer = E => ((E && E.alertes) || []).filter(a => a && (a.niveau === 'rouge' || a.niveau === 'orange')).sort((x, y) => rang(x.niveau) - rang(y.niveau));

/* la santé v6 est-elle ouverte pour cette personne ? même règle que l'écran Santé (ARVORIK.sante6.ouvertPour, S6.C.ouvert) */
function ouvert(ctx) {
  const S = A.sante6;
  if (S && typeof S.ouvertPour === 'function') return !!S.ouvertPour(ctx);
  const u = (ctx && ctx.utilisateur) || {};
  if (!S || !S.C || typeof S.C.ouvert !== 'function') return false;          // noyau absent : écran fermé
  const v = ctx && typeof ctx.reglage === 'function' ? ctx.reglage('sante.v6.ouvert_pour', '') : '';
  return !!S.C.ouvert(v, u.prenom, u.role);
}

/* ---------- l'écran ---------- */
function carteAlerte(a, E, vise) {
  const rouge = a.niveau === 'rouge';
  const suivi = a.suivi && a.suivi.par ? `<p class="st-suivi">✓ Fiche suivie par ${escT(a.suivi.par)}${a.suivi.a ? ' à ' + escT(heureTexte(a.suivi.a) || a.suivi.a) : ''}</p>` : '';
  return `<div class="st-alerte li ${rouge ? 'li-rouge st-rouge' : 'li-orange st-orange'}${vise ? ' st-vise' : ''}" data-id="${escT(a.id)}">
    <div class="t">
      <span class="etiq ${rouge ? 'rouge' : 'orange'}">${rouge ? 'Rouge' : 'Orange'}</span>
      <b class="st-titre">${escT(a.titre)}</b>
      ${a.detail ? `<p class="st-constat">${escT(a.detail)}</p>` : ''}
      ${a.seuil ? `<p class="st-seuil">${escT(a.seuil)}</p>` : ''}
      <p class="st-depuis">${escT(depuisTexte(a, E))}${a.fiche_titre ? ' · ' + escT(a.fiche_titre) : ''}</p>
      ${suivi}
      <button type="button" class="btn ${rouge ? 'p' : ''} st-suivre" data-fiche="${escT(a.fiche)}" data-alerte="${escT(a.id)}">Suivre la fiche ${escT(a.fiche)}</button>
    </div></div>`;
}
function vue(E, o = {}) {
  const passage = heureTexte(E.passage), calc = instant(E.calcule_le);
  let h = `<h2>Santé du troupeau</h2><p class="mut st-quand">${passage ? 'Passage de ' + escT(passage) : ''}${calc ? ' · calculé à ' + escT(calc.h) : ''}</p>`;
  if (E.erreur) {
    h += `<div class="card st-attente"><b>Pas encore prêt.</b><p>${escT(E.direction ? E.erreur : 'Les fiches du troupeau arrivent bientôt.')}</p>`
      + `<p class="mut">Un problème sur plusieurs animaux : ${escT(E.formule_appel || "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone")}.</p></div>`;
  } else {
    const l = aMontrer(E);
    if (!l.length) h += `<div class="card st-rien" role="status"><b>✓ Rien à signaler</b>${passage ? ' au passage de ' + escT(passage) : ''}.</div>`;
    else {
      const nr = l.filter(a => a.niveau === 'rouge').length, no = l.length - nr;
      h += `<p class="st-resume">${nr ? `<span class="etiq rouge">${nr} rouge${nr > 1 ? 's' : ''}</span>` : ''}${no ? `<span class="etiq orange">${no} orange${no > 1 ? 's' : ''}</span>` : ''}</p>`;
      h += `<div class="st-liste">${l.map(a => carteAlerte(a, E, o.alerte && o.alerte === a.id)).join('')}</div>`;
    }
  }
  const fiches = (E.fiches || []);
  if (fiches.length) {
    h += `<details class="st-plus st-fiches"><summary>Toutes les fiches (${fiches.length})</summary>
      <p class="mut">Ouvrir une fiche à la main : tarissement, naissance, pédiluve, problème de groupe…</p>
      <div class="st-fiches-l">${fiches.map(f => `<button type="button" class="btn st-fiche" data-fiche="${escT(f.id)}"><b>${escT(f.id)}</b> ${escT(f.titre)}</button>`).join('')}</div></details>`;
  }
  if (E.direction) {
    const sd = E.sans_donnee || [], ss = E.sans_seuil || [];
    if (sd.length || ss.length) {
      h += `<details class="st-plus st-dir"><summary>Pour Kevin : sans seuil (${ss.length}) · sans donnée (${sd.length})</summary>`;
      if (ss.length) h += `<h4>Sans seuil écrit</h4><p class="mut">Ils ne s'allument jamais tout seuls. Choisir un seuil dans « Santé · à régler ».</p>`
        + `<ul class="st-ul">${ss.map(x => `<li><b>${escT(x.fiche || '')}</b> ${escT(x.titre)}${x.raison ? ` <small>(${escT(x.raison)})</small>` : ''}</li>`).join('')}</ul>`
        + (o.voitDirection ? `<button type="button" class="btn st-regler">Choisir les seuils</button>` : '');
      if (sd.length) h += `<h4>Sans donnée</h4><p class="mut">La donnée n'arrive pas encore dans la base : pas d'alerte possible.</p>`
        + `<ul class="st-ul">${sd.map(x => `<li><b>${escT(x.fiche || '')}</b> ${escT(x.titre)}${x.raison ? ` <small>(${escT(x.raison)})</small>` : ''}</li>`).join('')}</ul>`;
      h += `</details>`;
    }
    h += `<button type="button" class="btn petit st-recalculer">Recalculer maintenant</button>`;
  }
  return h;
}

/* ---------- état : lecture (gardée sur le téléphone par le socle) ---------- */
async function lire(ctx, extra) {
  const E = await ctx.api(ACT('TROUPEAU_ETAT'), extra || {});
  if (E && typeof E === 'object') DERNIER = E;
  return E;
}

A.modules.troupeau = {
  titre: 'Santé du troupeau',
  icone: ICONE,
  groupe: 'sante',
  roles: ['salarie', 'kevin'],
  css: true,
  saisies: [],
  enAttendant: 'La santé du troupeau attend la mise à jour du serveur (v0.6.0). En attendant : un problème sur plusieurs animaux, appeler Kevin ou Xavier.',
  /* réglages (Administration › Réglages) ; les seuils se choisissent plutôt dans « Santé · à régler » */
  reglages: {
    'troupeau.passages': {defaut: '05:00 ; 13:00 ; 17:00', titre: 'Santé du troupeau : heures des passages (séparées par ;)'},
    'troupeau.seuils': {defaut: '', titre: 'Santé du troupeau : seuils choisis par Kevin pour les déclencheurs sans seuil écrit (JSON, rempli par « Santé · à régler »)', defautTexte: 'aucun'}
  },
  /* v0.6.0 : lue par voit() AVANT « Kevin voit tout » : fermé quand la santé v6 n'est pas ouverte pour la personne (« non » : pour tous) */
  ouvertPour(ctx) { try { return ouvert(ctx); } catch (e) { return false; } },
  async tuile(ctx) {
    let E = null;
    try { E = await Promise.race([lire(ctx), new Promise(r => setTimeout(() => r(null), 1500))]); } catch (e) { E = null; }
    E = E || DERNIER;
    if (!E || E.erreur) return {titre: 'Santé du troupeau', sous: 'Problèmes de groupe : lot, mammites, veaux…', etat: ''};
    const l = aMontrer(E), nr = l.filter(a => a.niveau === 'rouge').length, no = l.length - nr;
    return {titre: 'Santé du troupeau', sous: l.length ? [nr ? nr + ' rouge' + (nr > 1 ? 's' : '') : '', no ? no + ' orange' + (no > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') : 'Rien à signaler',
      etat: nr ? 'alerte' : no ? 'a_faire' : 'ok', badge: l.length ? String(l.length) : ''};
  },
  /* Ma journée : orange et rouge (le message rouge part du serveur, une fois par jour) + rappels des routines */
  async alertes(ctx) {
    const E = await lire(ctx);
    if (!E || E.erreur) return [];
    const out = aMontrer(E).map(a => ({id: a.id, niveau: a.niveau, texte: 'Santé du troupeau : ' + a.titre + ' → fiche ' + a.fiche, sous: a.detail || '',
      lien: 'troupeau?alerte=' + encodeURIComponent(a.id), messageEnvoye: a.niveau === 'rouge'}));
    (E.rappels || []).forEach(r => out.push({id: r.id, niveau: r.niveau || 'jaune', texte: r.titre + ' → fiche ' + r.fiche, sous: r.detail || '', lien: 'sante?fiche=' + encodeURIComponent(r.fiche)}));
    return out;
  },
  async rendre(el, ctx) {
    const p = ctx.params || {};
    const voitDir = typeof ctx.voit === 'function' && ctx.voit('sante_direction');
    const dessiner = E => {
      el.innerHTML = `<div class="st">${vue(E, {alerte: p.alerte, voitDirection: voitDir})}<div class="st-msg" aria-live="polite"></div></div>`;
      const v = p.alerte && el.querySelector('.st-vise');
      if (v && v.scrollIntoView) v.scrollIntoView({block: 'center'});
    };
    if (DERNIER) dessiner(DERNIER); else el.innerHTML = `<div class="st"><h2>Santé du troupeau</h2><p class="mut">Chargement…</p></div>`;
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.fiche) { ctx.aller('sante', b.dataset.alerte ? {fiche: b.dataset.fiche, alerte: b.dataset.alerte} : {fiche: b.dataset.fiche}); return; }
      if (b.classList.contains('st-regler')) { ctx.aller('sante_direction', {onglet: 'regles'}); return; }
      if (b.classList.contains('st-recalculer')) {
        b.disabled = true; const m = el.querySelector('.st-msg'); if (m) m.textContent = 'Calcul en cours…';
        try { dessiner(await lire(ctx, {recalculer: true})); }
        catch (x) { if (m) m.textContent = x.message || 'Calcul impossible.'; b.disabled = false; }
      }
    });
    dessiner(await lire(ctx));
  },
  /* démo : tout est inventé (« exemple ») ; l'état vit en mémoire. A.modules.troupeau._demo.calme = true : « Rien à signaler » */
  demo: (() => {
    const auj = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
    const SUIVIS = {};
    const fiches = () => {
      const P = A.sante6 && A.sante6.DEMO_PAQUET, l = [];
      if (P && P.arbres) Object.keys(P.arbres).forEach(k => { const a = P.arbres[k]; if (a && a.type === 'T') l.push({id: a.id || k, titre: a.titre || ''}); });
      return l.length ? l : [{id: 'T-1', titre: 'Lot qui décroche (exemple)'}, {id: 'T-7.1', titre: 'Flambée de mammites (exemple)'}];
    };
    const etat = (d, ctx) => {
      const j = auj(), dir = !!(ctx && ctx.utilisateur && (ctx.utilisateur.role === 'kevin' || /^xavier$/i.test(ctx.utilisateur.prenom || '')));
      const alertes = A.modules.troupeau._demo.calme ? [] : [
        /* chiffres et seuils de l'EXEMPLE (inventés) : ni « 5 cas en 7 jours » ni aucun autre seuil n'est pris pour un seuil de la fiche */
        {id: 'T-7.1/d1|' + j, declencheur: 'T-7.1/d1', fiche: 'T-7.1', fiche_titre: 'Flambée de mammites (exemple)', niveau: 'rouge', titre: 'Mammites cliniques (exemple)',
          detail: '5 vache(s) en mammite en 7 jour(s) (9901, 9902, 9903, 9904, 9905)', seuil: "Seuil de l'exemple : 5 ou plus (rouge)", valeur: 5, depuis: j + 'T05:00:00'},
        {id: 'T-1/d1|' + j, declencheur: 'T-1/d1', fiche: 'T-1', fiche_titre: 'Lot qui décroche (exemple)', niveau: 'orange', titre: 'Lot en alerte (exemple)',
          detail: '12 vache(s) sur 100 traites en alerte au passage', seuil: "Seuil de l'exemple : plus de 10 % (orange)", valeur: 12, depuis: j + 'T05:00:00'}
      ].map(a => Object.assign(a, {suivi: SUIVIS[a.id] || null}));
      const E = {calcule_le: j + 'T13:05:00', jour: j, passage: '13:00', paquet: 'démo', direction: dir, alertes, fiches: fiches(),
        rappels: [{id: 'T-12/d1|' + j, declencheur: 'T-12/d1', fiche: 'T-12', niveau: 'jaune', titre: 'Vaches à tarir bientôt (exemple)', detail: 'à tarir : 9910 (exemple)'}],
        formule_appel: "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone"};
      if (dir) { E.sans_seuil = [{id: 'T-7.1/d2', fiche: 'T-7.1', titre: 'Cellules du tank (exemple)', raison: 'pas de seuil écrit dans la fiche'}]; E.sans_donnee = [{id: 'T-X/d9', fiche: 'T-X', titre: 'Notation du lot (exemple)', raison: 'donnée absente'}]; }
      return E;
    };
    return {
      etat,
      suivi: (d, ctx) => {
        const n = new Date(), id = d.alerte || (d.fiche + '|' + auj() + '|main');
        SUIVIS[id] = {par: (ctx && ctx.utilisateur && ctx.utilisateur.prenom) || '?', a: p2(n.getHours()) + ':' + p2(n.getMinutes())};
        return {enregistre: true};
      },
      alertes: (d, ctx) => ({alertes: etat(d, ctx).alertes.map(a => ({id: a.id, niveau: a.niveau, texte: 'Santé du troupeau : ' + a.titre + ' → fiche ' + a.fiche, sous: a.detail, lien: 'troupeau?alerte=' + encodeURIComponent(a.id), messageEnvoye: a.niveau === 'rouge'}))})
    };
  })(),
  _demo: {calme: false},
  _test: {vue, aMontrer, heureTexte, depuisTexte, ouvert, escT}
};
})();
