/* Module « Planning mélangeuse » – Ferme d'Arvorik. Kevin seul (le serveur le revérifie à chaque action, apps-script/Planning.gs).
   Deux onglets : « Planning prévu » (la semaine, un jour se change dans sa carte) et « Règles ».
   - planning.etat {} → {date, regles, semaine, conso, dit, annulable, jourKg}
   - planning.essayer : la semaine telle qu'elle serait, rien n'est écrit (400 ms après le dernier geste)
   - planning.jour, planning.regle, planning.annuler : écritures ; sans réseau, elles partent par la file.
   Sans réseau ou serveur pas à jour : la dernière lecture gardée, datée. Démo : chiffres inventés. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const nb0 = n => Math.round(Number(n) || 0).toLocaleString('fr-FR');
const kg = n => nb0(Math.round((Number(n) || 0) / 10) * 10) + ' kg';
const mins = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const hFr = s => { const m = mins(s); return m === null ? '' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + pad(m % 60) : ''); };
const duree = h => { const m = Math.round((Number(h) || 0) * 12) * 5; return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + pad(m % 60) : ''); };
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const dateDe = iso => new Date(iso + 'T12:00:00');
const nomJour = iso => JOURS[dateDe(iso).getDay()] + ' ' + dateDe(iso).getDate();
const uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const borne = (x, a, b) => Math.min(b, Math.max(a, x));
const ORDRE_JOURS = [1, 2, 3, 4, 5, 6, 0];
const NB_TXT = {'1': '1', '2': '2', '1+': '1, 2 si besoin'};
const TAILLE_MIN = 3000, TAILLE_MAX = 11000;

/* ---------- démo : chiffres inventés ---------- */
const DEMO = {regles: null, jours: {}, annuler: null};
function demoEtat(ctx, essai) {
  const R = DEMO.regles || (DEMO.regles = {actif: true, depuis: '', nb: {1: '1', 2: '2', 3: '1', 4: '2', 5: '1', 6: '2', 0: '1+'}, tailleMax: 6000, vieillePct: 20, debut: '08:00', fin: '10:00', depart: null});
  const regles = Object.assign({}, R, essai && essai.regles), jours = Object.assign({}, DEMO.jours, essai && essai.jours), semaine = [];
  for (let i = 0; i < 8; i++) {
    const d = dateDe(ctx.aujourdhui); d.setDate(d.getDate() + i);
    const iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), c = jours[iso] || {}, regle = regles.nb[d.getDay()];
    const n = c.nb || (regle === '2' ? 2 : 1), total = n === 2 ? 8400 : 5600, voisin = Object.keys(jours).some(x => Math.abs(dateDe(x) - d) === 864e5) ? 300 : 0;
    const chaque = c.kg || Math.min(regles.tailleMax, Math.round((total + voisin) / n));
    semaine.push({date: iso, nb: n, mels: Array(n).fill(chaque), total: n * chaque, heure: c.heure || regles.debut, vieilleKg: n === 1 ? 620 : 240, vieilleH: n === 1 ? 2 : 0.75,
      prepaKg: i % 2 ? 0 : 260, choisi: c.nb || c.kg || c.heure ? {nb: c.nb || null, kg: c.kg || null, heure: c.heure || null} : null, faites: 0, commande: false});
  }
  return {date: ctx.aujourdhui, regles: Object.assign({enService: regles}, regles), semaine, conso: {kgH: 300, jours: 6, texte: 'mesuré sur 6 jours'}, dit: [], annulable: DEMO.annuler ? {id: 'demo', quoi: 'le dernier changement'} : null, jourKg: 7200};
}
async function demoAppel(ctx, action, d) {
  const copie = () => ({regles: JSON.parse(JSON.stringify(DEMO.regles)), jours: JSON.parse(JSON.stringify(DEMO.jours))});
  const jour = () => { const c = Object.assign({}, DEMO.jours[d.date]); ['nb', 'kg', 'heure'].forEach(k => { if (d[k] !== undefined) { if (d[k] === 'auto') delete c[k]; else c[k] = k === 'heure' ? d[k] : Number(d[k]); } }); return c; };
  const regles = () => { const c = d.cles || {}, o = {};
    if (c['planning.nb_semaine']) o.nb = c['planning.nb_semaine'];
    if (c['planning.taille_max_kg'] !== undefined) o.tailleMax = Number(c['planning.taille_max_kg']);
    if (c['planning.vieille_ration_pct'] !== undefined) o.vieillePct = Number(c['planning.vieille_ration_pct']);
    if (c['planning.heure_debut']) o.debut = c['planning.heure_debut'];
    if (c['planning.heure_fin']) o.fin = c['planning.heure_fin'];
    if (c['planning.actif']) o.actif = c['planning.actif'] === 'oui';
    return o; };
  demoEtat(ctx);
  if (action === 'planning.essayer') return demoEtat(ctx, d.date ? {jours: {[d.date]: jour()}} : {regles: regles()});
  if (action === 'planning.jour') { DEMO.annuler = copie(); DEMO.jours[d.date] = jour(); if (!Object.keys(DEMO.jours[d.date]).length) delete DEMO.jours[d.date]; }
  if (action === 'planning.regle') { DEMO.annuler = copie(); Object.assign(DEMO.regles, regles()); }
  if (action === 'planning.annuler' && DEMO.annuler) { DEMO.regles = DEMO.annuler.regles; DEMO.jours = DEMO.annuler.jours; DEMO.annuler = null; }
  return demoEtat(ctx);
}

/* ---------- dessin ---------- */
const melsTxt = j => !j.mels.length ? 'pas de mélangeuse' : j.mels.every(m => Math.abs(m - j.mels[0]) <= 10) ? j.mels.length + ' × ' + kg(j.mels[0]) : j.mels.map(m => nb0(Math.round(m / 10) * 10)).join(' + ') + ' kg';
const resume = j => melsTxt(j) + (j.heure ? ' · ' + hFr(j.heure) : '');
function sousTitre(j) {
  const l = [];
  if (j.vieilleKg !== null && j.vieilleKg !== undefined) l.push('vieille ration : ' + kg(j.vieilleKg) + ' (' + duree(j.vieilleH) + ')');
  if (j.prepaKg > 0) l.push('box 2 et 3 : ' + kg(j.prepaKg));
  return l.join(' · ');
}
const marque = j => j.commande ? 'commande faite dans Préparer' : j.faites ? 'déjà chargé' : j.choisi ? 'choisi par toi' : 'calculé';
const consoTxt = c => !c ? '' : `Les vaches mangent ${nb0(c.kgH)} kg à l'heure, ${c.texte || ''}`;
/* avant → après, pour les jours qui changent */
function changes(avant, apres) {
  const l = [];
  apres.forEach(b => { const a = avant.find(x => x.date === b.date); if (a && resume(a) !== resume(b)) l.push(`<li><b>${esc(nomJour(b.date))}</b><span>${esc(resume(a))}</span><span>→ <b>${esc(resume(b))}</b></span></li>`); });
  return l.length ? `<ul class="pl-chg">${l.join('')}</ul>` : '<p class="mut">Rien ne change dans la semaine.</p>';
}

function rendre(el, ctx) {
  const V = ctx.pl || {};
  let D = null, lu = null, vieux = '', onglet = (ctx.params && ctx.params.onglet) === 'regles' ? 'regles' : 'prevu';
  let ouvert = '', brouillon = {}, apercu = '', minuteur = 0, tour = 0, fait = null, erreur = '', regles = null, allumage = false, enCours = false;
  el.classList.add('pl');
  const appel = (a, d) => ctx.demo ? demoAppel(ctx, a, d || {}) : ctx.api(a, d || {});
  const coffre = ctx.coffre || {lire: async () => null, ecrire: async () => {}};
  const garder = r => { D = r; lu = new Date(); vieux = ''; if (!ctx.demo) coffre.ecrire('etat', {r, le: lu.getTime()}).catch(() => {}); };

  async function lire() {
    try { garder(await appel('planning.etat')); }
    catch (e) {
      const absente = ctx.actionAbsente(e);
      let g = null; try { g = await coffre.lire('etat'); } catch (x) {}
      if (g && g.r) { D = g.r; lu = new Date(g.le); vieux = absente ? 'Le serveur n\'est pas encore à jour.' : ctx.enLigne() ? String(e.message || e) : 'Pas de réseau.'; }
      else {
        el.innerHTML = `<h2>Planning mélangeuse</h2>` + (absente ? ctx.carteMajServeur('l\'écran Mélangeuse marche comme avant.')
          : `<div class="card"><p>${esc(ctx.enLigne() ? e.message || e : 'Pas de réseau.')}</p><button class="btn" type="button" data-encore>Réessayer</button></div>`);
        return;
      }
    }
    dessiner();
  }

  /* les valeurs du formulaire des règles : écrites, sinon celles en service */
  function formulaire() {
    const R = D.regles, S = R.enService || {}, nb = {};
    ORDRE_JOURS.forEach(d => { nb[d] = (R.nb && R.nb[d]) || (S.nb && S.nb[d]) || '1+'; });
    const v = k => R[k] === null || R[k] === undefined ? S[k] : R[k];
    return {nb, tailleMax: v('tailleMax'), vieillePct: v('vieillePct'), debut: v('debut'), fin: v('fin')};
  }
  const cles = () => ({'planning.nb_semaine': regles.nb, 'planning.taille_max_kg': regles.tailleMax, 'planning.vieille_ration_pct': regles.vieillePct, 'planning.heure_debut': regles.debut, 'planning.heure_fin': regles.fin});

  const message = () => (erreur ? `<div class="alert b" role="alert">${esc(erreur)}</div>` : '')
    + (fait ? `<div class="card pl-fait" role="status"><b>${esc(fait.texte)}</b><button class="btn pl-annuler" type="button" data-annuler="${esc(fait.id)}">Annuler</button></div>` : '');

  function carte(j) {
    const ferme = j.commande || j.faites, o = ouvert === j.date;
    let h = `<div class="card pl-jour${o ? ' ouvert' : ''}" data-jour="${esc(j.date)}">
      <button class="pl-tete" type="button" data-voir="${esc(j.date)}" aria-expanded="${o}"><span class="pl-l1">${esc(nomJour(j.date))} · <b>${esc(melsTxt(j))}</b>${j.heure ? ' · ' + esc(hFr(j.heure)) : ''}</span>
      <span class="pl-l2">${esc(sousTitre(j))}</span><span class="pl-marque${j.choisi ? ' toi' : ''}">${esc(marque(j))}</span></button>`;
    if (o && ferme) h += `<p class="pl-note">${j.commande ? 'Ce jour a déjà une commande : change-la dans Préparer.' : 'Aujourd\'hui est déjà chargé : on ne le change plus.'}</p>`;
    else if (o) {
      const b = brouillon, n = b.nb === 'auto' ? j.mels.length : Number(b.nb || j.mels.length);
      const k = b.kg === 'auto' ? 'comme calculé' : kg(b.kg || (j.choisi && j.choisi.kg) || j.mels[0] || 0);
      const heure = b.heure === 'auto' ? 'comme calculée' : hFr(b.heure || j.heure) || '–';
      h += `<div class="pl-regl">
        <div class="pl-ligne"><span>Mélangeuses</span><div class="pl-choix">${[1, 2].map(x => `<button class="btn${n === x ? ' p' : ''}" type="button" data-nb="${x}" aria-pressed="${n === x}">${x}</button>`).join('')}</div></div>
        <div class="pl-ligne"><span>Kilos chacune</span><div class="pl-plus"><button class="btn" type="button" data-kg="-100" aria-label="100 kg de moins">−</button><b data-v="kg">${esc(k)}</b><button class="btn" type="button" data-kg="100" aria-label="100 kg de plus">+</button></div></div>
        <div class="pl-ligne"><span>Distribution</span><div class="pl-plus"><button class="btn" type="button" data-min="-15" aria-label="15 minutes plus tôt">−</button><b data-v="heure">${esc(heure)}</b><button class="btn" type="button" data-min="15" aria-label="15 minutes plus tard">+</button></div></div>
        <button class="btn pl-large" type="button" data-calcule>Comme calculé</button>
        <div class="pl-apercu" aria-live="polite">${apercu}</div>
        <div class="btns deux"><button class="btn" type="button" data-fermer>Fermer</button><button class="btn p" type="button" data-garder-jour ${Object.keys(b).length && !enCours ? '' : 'disabled'}>Enregistrer</button></div></div>`;
    }
    return h + '</div>';
  }
  function vuePrevu() {
    if (!D.regles.actif) return `<div class="card"><p>Le planning n'est pas encore allumé. L'appli calcule comme avant.</p><button class="btn p pl-large" type="button" data-allumer>Allumer</button></div>`
      + (D.semaine.length ? `<div class="card"><h3>La semaine aujourd'hui</h3><ul class="pl-chg">${D.semaine.map(j => `<li><b>${esc(nomJour(j.date))}</b><span>${esc(resume(j))}</span></li>`).join('')}</ul></div>` : '');
    return (D.dit.length ? `<div class="alert w pl-dit">${D.dit.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : '')
      + (D.conso ? `<p class="pl-conso">${esc(consoTxt(D.conso))}</p>` : '') + D.semaine.map(carte).join('');
  }
  function environ() {
    const p = Number(regles.vieillePct), j = D.jourKg;
    return j && p >= 0 ? `soit environ ${kg(j * p / 100)} ou ${duree(24 * p / 100)}` : '';
  }
  function vueRegles() {
    if (!D.regles.actif && !allumage) return vuePrevu();
    if (!regles) regles = formulaire();
    const change = !D.regles.actif || JSON.stringify(regles) !== JSON.stringify(formulaire());
    return (D.dit.length ? `<div class="alert w pl-dit">${D.dit.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : '')
      + `<div class="card"><h3>Mélangeuses par jour</h3>${ORDRE_JOURS.map(d => `<div class="pl-ligne"><span>${JOURS[d]}</span><div class="pl-choix trois">${['1', '2', '1+'].map(x => `<button class="btn${regles.nb[d] === x ? ' p' : ''}" type="button" data-jourregle="${d}" data-val="${x}" aria-pressed="${regles.nb[d] === x}">${NB_TXT[x]}</button>`).join('')}</div></div>`).join('')}</div>
      <div class="card"><label class="pl-champ">Taille visée d'une mélangeuse, au plus (kg)<input type="number" inputmode="numeric" min="${TAILLE_MIN}" max="${TAILLE_MAX}" step="100" data-champ="tailleMax" value="${esc(regles.tailleMax)}"></label>
        <label class="pl-champ">Ancienne ration à l'auge en distribuant, au plus (% d'une journée)<input type="number" inputmode="numeric" min="0" max="50" data-champ="vieillePct" value="${esc(regles.vieillePct)}"></label><p class="mut" data-environ>${esc(environ())}</p>
        <div class="pl-deux"><label class="pl-champ">Distribution de<input type="time" min="05:00" max="20:00" data-champ="debut" value="${esc(regles.debut)}"></label><label class="pl-champ">à<input type="time" min="05:00" max="20:00" data-champ="fin" value="${esc(regles.fin)}"></label></div></div>
      <div class="card"><div class="pl-apercu" aria-live="polite">${apercu}</div>
        <button class="btn p pl-large" type="button" data-garder-regles ${change && !enCours ? '' : 'disabled'}>${D.regles.actif ? 'Enregistrer' : 'Confirmer et allumer'}</button>
        ${D.regles.depart ? '<button class="btn pl-large" type="button" data-depart>Revenir aux règles de départ</button>' : ''}</div>`;
  }
  function dessiner() {
    const haut = window.scrollY;
    el.innerHTML = `<h2>Planning mélangeuse</h2>
      <div class="pl-onglets" role="tablist">${[['prevu', 'Planning prévu'], ['regles', 'Règles']].map(([k, t]) => `<button class="btn${onglet === k ? ' p' : ''}" type="button" role="tab" aria-selected="${onglet === k}" data-onglet="${k}">${t}</button>`).join('')}</div>
      ${vieux ? `<div class="alert i">${esc(vieux)} Voici la dernière lecture, du ${pad(lu.getDate())}/${pad(lu.getMonth() + 1)} à ${lu.getHours()} h ${pad(lu.getMinutes())}. Tes changements restent sur ce téléphone et partiront plus tard.</div>` : ''}
      ${message()}${onglet === 'prevu' ? vuePrevu() : vueRegles()}`;
    window.scrollTo(0, haut);
  }

  /* la semaine telle qu'elle serait : gestes regroupés, la dernière réponse seule compte */
  function essayer(donnees) {
    clearTimeout(minuteur);
    const t = ++tour;
    const montrer = h => { if (t !== tour) return; apercu = h; const z = el.querySelector('.pl-apercu'); if (z) z.innerHTML = h; };
    montrer('<p class="mut">Je calcule…</p>');
    minuteur = setTimeout(async () => {
      try {
        const r = await appel('planning.essayer', donnees);
        montrer((r.dit && r.dit.length ? `<div class="alert w">${r.dit.map(x => `<p>${esc(x)}</p>`).join('')}</div>` : '') + changes(D.semaine, r.semaine));
      } catch (e) { montrer(`<p class="mut">${esc(ctx.enLigne() && !ctx.actionAbsente(e) ? e.message || e : 'Pas d\'aperçu maintenant : tu peux quand même enregistrer.')}</p>`); }
    }, 400);
  }
  async function ecrire(action, donnees, texte) {
    const id = uid(); enCours = true; erreur = ''; fait = null; clearTimeout(minuteur); tour++; dessiner();
    try {
      const r = await appel(action, Object.assign({_ecriture: true, id}, donnees));
      if (r && r.enAttente) fait = {id, texte: 'Gardé sur ce téléphone : le changement partira au retour du réseau.'};
      else { garder(r); fait = action === 'planning.annuler' ? null : {id: action === 'planning.regle' || action === 'planning.jour' ? id : '', texte}; if (action === 'planning.annuler') ctx.bandeau('C\'est annulé.', 'o'); }
      brouillon = {}; ouvert = ''; apercu = ''; regles = null; allumage = false;
    } catch (e) { erreur = 'Pas enregistré : ' + (e.message || e); }
    enCours = false; dessiner();
    const z = el.querySelector('.pl-fait, .alert.b'); if (z) z.scrollIntoView({block: 'center'});
  }

  function geste(j, champ, valeur) {
    brouillon[champ] = valeur;
    apercu = '';
    dessiner();
    essayer(Object.assign({date: j.date}, brouillon));
  }
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b || !el.contains(b) || b.disabled) return;
    const d = b.dataset, j = D && D.semaine.find(x => x.date === ouvert);
    if ('encore' in d) return lire();
    if (d.onglet) { onglet = d.onglet; ouvert = ''; brouillon = {}; apercu = ''; regles = null; tour++; clearTimeout(minuteur); return dessiner(); }
    if ('allumer' in d) { onglet = 'regles'; allumage = true; regles = null; apercu = ''; dessiner(); regles && essayer({cles: Object.assign({'planning.actif': 'oui'}, cles())}); return; }
    if (d.voir) { ouvert = ouvert === d.voir ? '' : d.voir; brouillon = {}; apercu = ''; erreur = ''; tour++; clearTimeout(minuteur); return dessiner(); }
    if ('fermer' in d) { ouvert = ''; brouillon = {}; apercu = ''; tour++; clearTimeout(minuteur); return dessiner(); }
    if ('annuler' in d) return d.annuler && ecrire('planning.annuler', {id: d.annuler}, '');
    const tailleMax = D && D.regles.tailleMax || TAILLE_MAX;
    if (d.nb && j) return geste(j, 'nb', d.nb);
    if (d.kg && j) { const de = Number(brouillon.kg) || (j.choisi && j.choisi.kg) || Math.round((j.mels[0] || tailleMax) / 100) * 100; return geste(j, 'kg', borne(de + Number(d.kg), 1000, tailleMax)); }
    if (d.min && j) { const de = mins(brouillon.heure !== 'auto' && brouillon.heure || j.heure) ?? mins(D.regles.debut) ?? 540; return geste(j, 'heure', hhmm(borne(de + Number(d.min), 300, 1200))); }
    if ('calcule' in d && j) { brouillon = {nb: 'auto', kg: 'auto', heure: 'auto'}; apercu = ''; dessiner(); return essayer(Object.assign({date: j.date}, brouillon)); }
    if ('garderJour' in d && j) return ecrire('planning.jour', Object.assign({date: j.date}, brouillon), 'C\'est changé : ' + nomJour(j.date).toLowerCase() + '.');
    const apercuRegles = () => { apercu = ''; dessiner(); essayer({cles: D.regles.actif ? cles() : Object.assign({'planning.actif': 'oui'}, cles())}); };
    if (d.jourregle !== undefined) { regles.nb = Object.assign({}, regles.nb, {[d.jourregle]: d.val}); return apercuRegles(); }
    if ('depart' in d) {
      const o = D.regles.depart;
      regles = {nb: typeof o['planning.nb_semaine'] === 'string' ? JSON.parse(o['planning.nb_semaine']) : o['planning.nb_semaine'], tailleMax: Number(o['planning.taille_max_kg']),
        vieillePct: Number(o['planning.vieille_ration_pct']), debut: o['planning.heure_debut'], fin: o['planning.heure_fin']};
      return apercuRegles();
    }
    if ('garderRegles' in d) return ecrire('planning.regle', {cles: D.regles.actif ? cles() : Object.assign({'planning.actif': 'oui'}, cles())}, D.regles.actif ? 'C\'est changé.' : 'C\'est allumé.');
  };
  el.onchange = e => {
    const i = e.target.closest('[data-champ]'); if (!i || !regles) return;
    const k = i.dataset.champ;
    regles[k] = k === 'debut' || k === 'fin' ? i.value : i.value === '' ? '' : Number(i.value);
    const env = el.querySelector('[data-environ]'); if (env) env.textContent = environ();
    /* pas de nouveau dessin : le champ suivant garde le doigt */
    const g = el.querySelector('[data-garder-regles]'); if (g) g.disabled = !!(D.regles.actif && JSON.stringify(regles) === JSON.stringify(formulaire()));
    essayer({cles: D.regles.actif ? cles() : Object.assign({'planning.actif': 'oui'}, cles())});
  };

  el.innerHTML = '<h2>Planning mélangeuse</h2><div class="card"><p class="mut">Je calcule la semaine…</p></div>';
  return lire();
}

A.modules.planning = {
  titre: 'Planning mélangeuse',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h4M7 17h8"/></svg>',
  groupe: 'alim',
  roles: ['kevin'],
  enAttendant: 'l\'écran Mélangeuse marche comme avant.',
  tuile: () => ({titre: 'Planning mélangeuse', sous: 'les règles et la semaine', etat: 'ok'}),
  rendre,
};
})();
