/* Arvorik – APPLI-18 (H-9, tâche 29) : « Cas santé ». La page de la semaine de Kevin (les erreurs, les changements à cocher, les cas
   mal remplis) et un cas en ligne de temps, avec d'où vient chaque chose. Serveur : apps-script/SanteCas.gs (sante.cas_semaine,
   sante.cas, sante.cas_completer, sante.cas_changement). Sans réseau : les saisies passent par la file du socle.
   Aucun pourcentage : sous 5 cas, « peu de cas ». Aucune donnée de la ferme, aucune dose ici. */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const escL = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const PAS_NOTE = 'pas noté', PAS_ENCORE = 'on ne sait pas encore';
const jjmm = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] : ''; };
const plus = (j, n) => { const d = new Date(j + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const noté = v => { const s = String(v ?? '').trim(); return s !== '' && s !== PAS_NOTE; };
const pluriel = (n, t, ts) => n + ' ' + (n > 1 ? (ts || t + 's') : t);
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/* qui a écrit quoi, en mots simples */
const SOURCES = {horizon: 'Mesuré par Horizon', salarie: 'Vu par le salarié', appli: "Pensé par l'appli", veterinaire: 'Dit par le vétérinaire', kevin: 'Décidé par Kevin', suite: 'La suite'};
const source = e => e.evenement === 'confirmation' ? 'Confirmé' : e.source === 'kevin' && e.par && norm(e.par) !== 'kevin' && !/^kevin \(/.test(norm(e.par)) ? 'Écrit par ' + e.par : SOURCES[e.source] || e.source;

function direction(ctx) {
  const u = (ctx && ctx.utilisateur) || ctx || {};
  if (u.role === 'kevin') return true;
  const r = ctx.reglage ? ctx.reglage('sante.v6.direction', 'Xavier') : 'Xavier';
  return String(r).split(';').map(norm).includes(norm(u.prenom));
}
const uid = () => 'cas_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* l'instantané d'Horizon : « clé : valeur », quelle que soit sa forme */
function lisible(v, cle) {
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return [];
  if (typeof v !== 'object') return [(cle ? cle.replace(/_/g, ' ') + ' : ' : '') + v];
  const l = Object.keys(v).flatMap(k => lisible(v[k], Array.isArray(v) ? '' : k));
  return l.length && cle ? [cle.replace(/_/g, ' ') + ' — ' + l.join(' ; ')] : l;
}
function valeurHTML(e, esc) {
  if (e.colonne === "Horizon à l'ouverture (JSON)") {
    try { return `<details><summary>Les chiffres de ce moment</summary><ul>${lisible(JSON.parse(e.valeur)).map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>`; } catch (x) { /* texte simple */ }
  }
  return `<div>${esc(e.valeur)}</div>`;
}

/* ---------- les vues (pures) ---------- */
function titreRaison(r) {
  const l = ['oui', 'en partie', 'non', 'on ne saura pas', PAS_ENCORE].filter(k => r[k] || k === 'oui' || k === 'non' || k === PAS_ENCORE);
  return "L'appli avait raison : " + l.map(k => (r[k] || 0) + ' ' + k).join(', ');
}
function ligneCas(c, esc) {
  return `<button type="button" class="btn sc-cas" data-cas="${esc(c.id)}"><b>${esc(c.animal)}</b> · ${esc(jjmm(c.ouvert_le))}${c.etat === 'clos' ? ' · clos' : ''}<span>${esc(noté(c.pensait) ? c.pensait : '')}</span></button>`;
}
function carteErreur(c, esc) {
  return `<div class="card sc-erreur"><h4>Vache ${esc(c.animal)} <span class="etiq ${c.raison === 'non' ? 'rouge' : 'orange'}">${c.raison === 'non' ? 'erreur' : 'en partie'}</span></h4>
    <p><b>L'appli pensait :</b> ${esc(c.pensait)}</p><p><b>Vu :</b> ${esc(noté(c.vu) ? c.vu : PAS_NOTE)}</p><p><b>Le signe qui aurait dû alerter :</b> ${esc(noté(c.signe) ? c.signe : PAS_NOTE)}</p>
    <div class="btns"><button type="button" class="btn" data-cas="${esc(c.id)}">Voir le cas</button></div></div>`;
}
const STATUTS = {oui: 'Oui', non: 'Non', plus_tard: 'Plus tard', a_surveiller: 'À surveiller'};
function carteChangement(x, decide, esc) {
  const infos = [pluriel(x.nb, 'cas', 'cas')].concat(x.peu ? ['peu de cas'] : []).concat(x.danger ? ['danger'] : []);
  return `<div class="card sc-chang" data-chang="${esc(x.id)}"><p class="sc-texte">${esc(x.texte)}</p>
    <p class="mut">${esc(x.arbre)} · ${esc(infos.join(' · '))}</p>
    ${x.medicament && !x.accord_veterinaire ? '<p class="alert w">Il faut l\'accord du vétérinaire.</p>' : ''}
    ${x.statut === 'oui' || x.statut === 'non' ? `<p><b>${STATUTS[x.statut]}</b>${x.decide_par ? ' · ' + esc(x.decide_par) : ''}${x.decide_le ? ' · ' + esc(jjmm(x.decide_le) || x.decide_le) : ''}</p>`
      : `${x.statut === 'plus_tard' ? '<p class="mut">Mis à plus tard.</p>' : ''}${decide ? `${x.medicament && !x.accord_veterinaire ? '<label class="sc-accord"><input type="checkbox" data-accord> Le vétérinaire est d\'accord</label>' : ''}
        <div class="sc-trois"><button type="button" class="btn ok" data-statut="oui">Oui</button><button type="button" class="btn" data-statut="non">Non</button><button type="button" class="btn" data-statut="plus_tard">Plus tard</button></div>` : ''}`}
    <div class="sc-msg" aria-live="polite"></div></div>`;
}
function vueSemaine(s, esc) {
  const ouverts = s.changements.filter(x => x.statut !== 'oui' && x.statut !== 'non'), faits = s.changements.filter(x => x.statut === 'oui' || x.statut === 'non');
  return `<h2>Cas santé</h2>
    <p class="sc-semaine">Semaine du ${esc(jjmm(s.lundi))} au ${esc(jjmm(s.dimanche))}</p>
    <div class="btns deux"><button type="button" class="btn" data-semaine="${esc(plus(s.lundi, -7))}">‹ Avant</button><button type="button" class="btn" data-semaine="${esc(plus(s.lundi, 7))}" ${s.cette_semaine && s.lundi >= s.cette_semaine ? 'disabled' : ''}>Après ›</button></div>
    ${s.nb ? `<div class="card sc-compte"><p class="sc-gros">${pluriel(s.nb, 'cas', 'cas')}, ${s.clos} clos</p><p>${esc(titreRaison(s.raison))}</p>${s.peu ? '<p class="alert i">Peu de cas : on ne peut pas encore juger.</p>' : ''}</div>`
      : '<p class="alert i">Aucun cas cette semaine.</p>'}
    ${s.erreurs.length ? `<h3 class="bloc">Les erreurs</h3>${s.erreurs.map(c => carteErreur(c, esc)).join('')}` : ''}
    <h3 class="bloc">Changements proposés (${ouverts.length})</h3>
    ${ouverts.length ? `<p class="mut">Un « oui » ne change rien tout seul. Il faut ${s.semblables} cas semblables, sauf danger.</p>${ouverts.map(x => carteChangement(x, s.decide, esc)).join('')}` : '<p class="mut">Aucun.</p>'}
    ${faits.length ? `<details class="sc-faits"><summary>Déjà décidés (${faits.length})</summary>${faits.map(x => carteChangement(x, false, esc)).join('')}</details>` : ''}
    ${s.mal_remplis.length ? `<h3 class="bloc">Cas mal remplis (${s.mal_remplis.length})</h3>${s.mal_remplis.map(c => `<div class="sc-mal">${ligneCas(c, esc)}<p class="mut">Il manque : ${esc(c.manque.join(', '))}.</p></div>`).join('')}` : ''}
    ${s.cas.length ? `<details class="sc-tous"><summary>Tous les cas de la semaine (${s.cas.length})</summary>${s.cas.map(c => ligneCas(c, esc)).join('')}</details>` : ''}`;
}
const CHOIX = {'Suite J+3': ['mieux', 'pareil', 'pire', 'morte', 'réformée'], 'Suite J+30': ['guérie', 'rechute', 'réformée', 'morte'], "L'appli avait raison": ['oui', 'en partie', 'non', 'on ne saura pas']};
const PREUVES = ['analyse', "examen du vétérinaire", 'réponse au traitement', 'jamais confirmé'];
const TITRES = {'Suite J+3': 'À 3 jours', 'Suite J+30': 'À 30 jours', "L'appli avait raison": "L'appli avait-elle raison ?"};
function question(col, c, esc) {
  return `<div class="sc-q" data-col="${esc(col)}"><h4>${esc(TITRES[col] || col)}</h4>${noté(c[col]) && c[col] !== PAS_ENCORE ? `<p class="sc-rempli">Noté : <b>${esc(c[col])}</b></p>` : ''}
    <div class="sc-choix">${CHOIX[col].map(v => `<button type="button" class="btn" data-valeur="${esc(v)}" aria-pressed="${c[col] === v}">${esc(v)}</button>`).join('')}</div></div>`;
}
function texteChamp(col, c, esc, ligne) {
  return `<div class="sc-q" data-col="${esc(col)}"><h4><label>${esc(col)}</label></h4><input class="champ" type="text" maxlength="500" data-texte="${esc(col)}" value="${esc(noté(c[col]) ? c[col] : '')}">
    ${ligne || ''}<div class="btns"><button type="button" class="btn" data-enr="${esc(col)}">Enregistrer</button></div></div>`;
}
function vueCas(r, dir, esc) {
  const c = r.cas, court = r.court;
  const temps = r.journal.filter(e => !['proposition', 'clôture'].includes(e.evenement));
  return `<div class="btns"><button type="button" class="btn" data-retour>‹ La semaine</button></div>
    <h2>Vache ${esc(c.Animal)}</h2>
    <p class="mut">Cas ouvert le ${esc(jjmm(c['Ouvert le']))} · ${esc(c['État'])}${noté(c['Jours de lait']) ? ' · ' + esc(c['Jours de lait']) + ' jours de lait' : ''}${noté(c.Gestation) ? ' · ' + esc(c.Gestation) : ''}</p>
    <div class="card"><p><b>L'appli pensait :</b> ${esc(c["L'appli pensait"])}</p><p><b>Réussite du soin :</b> ${esc(court.reussite)}</p>
      ${court.manque.length ? `<p class="mut">Il manque : ${esc(court.manque.join(', '))}.</p>` : ''}</div>
    <h3 class="bloc">Dans l'ordre</h3>
    <ol class="sc-temps">${temps.map(e => `<li><span class="sc-src sc-${esc(e.source)}">${esc(source(e))}</span> <span class="mut">${esc(jjmm(e.quand))} ${esc(String(e.quand).slice(11, 16))}${e.par && e.par !== 'appli' ? ' · ' + esc(e.par) : ''}</span>
      <div class="sc-col">${esc(e.colonne ? e.colonne.replace(' (JSON)', '') : e.evenement)}</div>${valeurHTML(e, esc)}</li>`).join('') || '<li>Rien pour le moment.</li>'}</ol>
    ${r.photos.length ? `<h3 class="bloc">Photos</h3><div class="sc-photos">${r.photos.filter(f => f.url).map(f => `<img src="${esc(f.url)}" alt="${esc(f.etape || 'photo')}">`).join('')}</div>` : ''}
    <h3 class="bloc">Compléter</h3><div class="sc-msg" aria-live="polite"></div>
    ${question('Suite J+3', c, esc)}${question('Suite J+30', c, esc)}
    ${dir ? `${court.proposition ? `<p class="alert i">L'appli propose : « ${esc(court.proposition)} ». À toi de confirmer.</p>` : ''}${question("L'appli avait raison", c, esc)}
      ${texteChamp('Signe qui aurait dû alerter', c, esc)}${texteChamp('Diagnostic final', c, esc)}
      <div class="sc-q" data-col="Preuve"><h4>Preuve</h4><div class="sc-choix">${PREUVES.map(v => `<button type="button" class="btn" data-valeur="${esc(v)}" aria-pressed="${c.Preuve === v}">${esc(v)}</button>`).join('')}</div></div>
      ${texteChamp('Décision de Kevin', c, esc)}` : ''}
    ${noté(c['Vu par le salarié']) && c['Vu par le salarié'] !== 'Pas vue' ? '' : texteChamp('Vu par le salarié', c, esc)}`;
}

A.modules.sante_cas = {
  titre: 'Cas santé', groupe: 'sante', roles: ['salarie', 'responsable', 'kevin'],
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6v3H9zM7 4H5v17h14V4h-2M8 11h8M8 15h5"/></svg>',
  ouvertPour: direction,
  tuile() { return {titre: 'Cas santé', sous: 'la semaine, les erreurs, les changements'}; },
  async rendre(el, ctx) {
    const esc = ctx.esc || escL;
    const p = ctx.params || {};
    const etat = el._cas = {lundi: p.lundi || '', cas: p.id || '', ids: {}, n: (el._cas && el._cas.n) || 0};
    delete p.id;
    const erreur = e => ctx.actionAbsente && ctx.actionAbsente(e) ? '<p class="alert i">Pas encore disponible : le serveur n\'est pas à jour.</p>'
      : `<p class="alert w">${esc((e && e.message) || e)}</p>`;
    /* même choix retouché avant la réponse = même identifiant */
    const idDe = cle => etat.ids[cle] || (etat.ids[cle] = uid());
    async function montrer(message) {
      const n = ++etat.n;
      try {
        if (etat.cas) {
          const r = await ctx.api('sante.cas', {id: etat.cas});
          if (n !== etat.n) return;
          el.innerHTML = `<div class="sc">${vueCas(r, direction(ctx), esc)}</div>`;
        } else {
          const s = await ctx.api('sante.cas_semaine', etat.lundi ? {lundi: etat.lundi} : {});
          if (n !== etat.n) return;
          el.innerHTML = `<div class="sc">${vueSemaine(s, esc)}</div>`;
        }
        if (message) { const z = el.querySelector('.sc > .sc-msg'); if (z) z.innerHTML = message; }
      } catch (e) {
        if (n !== etat.n) return;
        el.innerHTML = `<div class="sc"><h2>Cas santé</h2>${erreur(e)}<div class="btns"><button type="button" class="btn" data-retour>‹ La semaine</button></div></div>`;
      }
    }
    async function completer(bloc, colonne, valeur) {
      const cle = [etat.cas, colonne, valeur].join('|'), z = el.querySelector('.sc > .sc-msg');
      const boutons = bloc.querySelectorAll('button'); boutons.forEach(b => { b.disabled = true; });
      try {
        const r = await ctx.api('sante.cas_completer', {_ecriture: true, _id: idDe(cle), cas: etat.cas, colonne, valeur});
        if (r && r.enAttente) { bloc.insertAdjacentHTML('beforeend', '<p class="alert w">Gardé sur le téléphone, pas encore parti.</p>'); return; }
        delete etat.ids[cle];
        const m = r && r.ecrit === false ? '<p class="alert w">Déjà noté avant : la case ne change pas. Ta réponse est gardée dans l\'histoire du cas.</p>' : '<p class="alert o">Noté ✓</p>';
        const y = window.scrollY; await montrer(m); window.scrollTo(0, y);
      } catch (e) { boutons.forEach(b => { b.disabled = false; }); if (z) { z.innerHTML = erreur(e); z.scrollIntoView({block: 'center'}); } }
    }
    async function decider(carte, statut) {
      const id = carte.dataset.chang, acc = carte.querySelector('[data-accord]'), accord = !!(acc && acc.checked), z = carte.querySelector('.sc-msg');
      const cle = ['chg', id, statut, accord].join('|'), boutons = carte.querySelectorAll('[data-statut]'); boutons.forEach(b => { b.disabled = true; });
      try {
        const d = {_ecriture: true, _id: idDe(cle), id, statut};
        if (accord) d.accord_veterinaire = true;
        const r = await ctx.api('sante.cas_changement', d);
        if (r && r.enAttente) { z.innerHTML = '<p class="alert w">Gardé sur le téléphone, pas encore parti.</p>'; return; }
        delete etat.ids[cle];
        const y = window.scrollY; await montrer(); window.scrollTo(0, y);
      } catch (e) { delete etat.ids[cle]; boutons.forEach(b => { b.disabled = false; }); z.innerHTML = erreur(e); }
    }
    if (el._casClic) el.removeEventListener('click', el._casClic);
    el._casClic = e => {
      const b = e.target.closest('button'); if (!b || b.disabled || !el.contains(b) || !el.querySelector('.sc')) return;
      if (b.dataset.cas) { etat.cas = b.dataset.cas; window.scrollTo(0, 0); return montrer(); }
      if (b.hasAttribute('data-retour')) { etat.cas = ''; window.scrollTo(0, 0); return montrer(); }
      if (b.dataset.semaine) { etat.lundi = b.dataset.semaine; return montrer(); }
      if (b.dataset.statut) return decider(b.closest('[data-chang]'), b.dataset.statut);
      const q = b.closest('.sc-q'); if (!q) return;
      if (b.dataset.valeur) return completer(q, q.dataset.col, b.dataset.valeur);
      if (b.dataset.enr) { const v = q.querySelector('input').value.trim(); if (v) return completer(q, b.dataset.enr, v); }
    };
    el.addEventListener('click', el._casClic);
    el.innerHTML = '<div class="sc"><h2>Cas santé</h2><p class="mut">Chargement…</p></div>';
    await montrer();
  }
};
A.santeCas = A.modules.sante_cas;
A.modules.sante_cas._test = {vueSemaine, vueCas, lisible, titreRaison, direction, source};
})();
