/* « Bilan de la semaine », lundi → lundi (refonte rations, vague 2). Kevin et responsables.
   Une carte : MS ingérée (estimée) par vache, efficacité, semaine d'avant / d'après, les trous avec un bouton vers le rattrapage.
   Aucun calcul ici : tout vient de bilan.semaine (apps-script/Bilan.gs). Ouvrir l'écran n'écrit rien ;
   « Garder ces chiffres » (bilan.garder) ajoute une ligne seulement si un chiffre a changé. Inconnu = « — », jamais 0. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const nb = (v, d) => v === '' || v === null || v === undefined ? '—' : Number(v).toLocaleString('fr-FR', {minimumFractionDigits: d || 0, maximumFractionDigits: d || 0}).replace(/\u202f/g, '\u00a0');
const jj = iso => String(iso).slice(8, 10) + '/' + String(iso).slice(5, 7);
const plus = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const borne = t => t ? jj(t) + ' à ' + Number(t.slice(11, 13)) + ' h ' + t.slice(14, 16) : 'pas connu';
const BOUTONS = {historique: ['Noter la mélangeuse', {rattrapage: 1}], melangeuse: ['Voir la mélangeuse', {}], auge_lundi: ['Noter le nettoyage', {}], auge_jete: ['Donner le poids du godet', {poids: 1}]};

let CTX = null, EL = null, LUNDI = '', R = null, MSG = null, TOUR = 0, OCCUPE = false;

const bouton = (f, t, o = {}) => `<button type="button" class="bil-b${o.p ? ' p' : ''}" data-f="${f}"${o.v !== undefined ? ` data-v="${esc(o.v)}"` : ''}${o.off ? ' disabled' : ''}>${t}</button>`;
const ligne = (nom, val) => `<tr><th scope="row">${esc(nom)}</th><td>${esc(val)}</td></tr>`;
const kg = v => v === '' || v === null || v === undefined ? '—' : nb(v) + ' kg';

function carte() {
  if (!R) return MSG ? '' : '<p class="bil-n" role="status">Je calcule…</p>';
  const trous = R.trous || [], pistes = R.pistes || [];
  const deux = trous.map((t, i) => {
    const e = pistes[i], x = BOUTONS[e];
    return `<li><span>${esc(t)}</span>${x && CTX.voit && CTX.voit(e) ? bouton('aller', x[0], {v: e}) : ''}</li>`;
  }).join('');
  const g = R.garde || {};
  return `<div class="bil-carte">
    <p class="bil-bornes">Du ${esc(borne(R.debut))} au ${esc(borne(R.fin))}</p>
    <div class="bil-gros"><small>MS ingérée (estimée), à l'auge</small><b data-v="ms_vache">${R.ms_vache === '' ? '—' : nb(R.ms_vache, 2)}</b><small>kg par vache et par jour</small></div>
    <div class="bil-gros"><small>Efficacité (lait à 7 % ÷ MS, robot compris)</small><b data-v="efficacite">${R.efficacite === '' ? '—' : nb(R.efficacite, 2)}</b>${R.efficacite === '' ? '<small>pas affichée : voir ci-dessous</small>' : ''}</div>
    <p class="bil-etat ${trous.length ? 'orange' : 'vert'}">${trous.length ? 'Semaine incomplète : chiffres estimés.' : 'Semaine complète.'}</p>
    <table>
      ${ligne('Distribué aux vaches', kg(R.distribue_kg))}
      ${ligne('Reste du début', kg(R.reste_debut_kg))}
      ${ligne('Reste de la fin', kg(R.reste_fin_kg))}
      ${ligne('Jeté', kg(R.jete_kg))}
      ${ligne('MS ingérée à l\'auge', kg(R.ms_ingeree_kg))}
      ${ligne('Vaches-jours', nb(R.vaches_jours))}
      ${ligne('Concentré robot (MS)', kg(R.robot_kg_ms))}
      ${ligne('Lait à 7 %', kg(R.lait_7_kg))}
    </table></div>`
    + (deux ? `<div class="bil-carte"><h3>Ce qui manque</h3><ul class="bil-trous">${deux}</ul></div>` : '')
    + (g.change ? bouton('garder', g.le ? 'Les chiffres ont changé : garder' : 'Garder ces chiffres', {p: true, off: OCCUPE})
      : g.le ? `<p class="bil-n">Chiffres gardés le ${esc(jj(g.le))}.</p>` : '');
}
function dessiner() {
  if (!EL || !EL.isConnected) return;
  const lundi = (R && R.lundi) || LUNDI, suite = lundi && plus(lundi, 7) <= CTX.aujourdhui;
  EL.innerHTML = `<div class="bil">
    <h2>${lundi ? 'Semaine du ' + jj(lundi) + ' au ' + jj(plus(lundi, 7)) : 'Bilan de la semaine'}</h2>
    <div class="bil-nav">${bouton('avant', '‹ Semaine d\'avant', {off: !lundi})}${bouton('apres', 'Semaine d\'après ›', {off: !suite})}</div>
    ${MSG ? `<p class="bil-n ${MSG[0]}" role="status">${esc(MSG[1])}</p>` : ''}
    ${MSG && MSG[2] ? bouton('relire', 'Réessayer') : ''}
    ${carte()}</div>`;
}
async function lire() {
  const tour = ++TOUR;
  R = null; MSG = null; dessiner();
  try {
    const r = await CTX.api('bilan.semaine', LUNDI ? {lundi: LUNDI} : {});
    if (tour !== TOUR) return;
    R = r; LUNDI = r.lundi;
  } catch (e) {
    if (tour !== TOUR) return;
    if (CTX.actionAbsente && CTX.actionAbsente(e)) MSG = ['orange', 'Le bilan attend la mise à jour du serveur.'];
    else MSG = ['rouge', e.message || String(e), true];
  }
  dessiner();
}
async function garder() {
  if (OCCUPE || !R) return;
  OCCUPE = true; dessiner();
  const id = 'B' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10), lundi = R.lundi;
  try {
    const r = await CTX.api('bilan.garder', {id, lundi, _id: id, _ecriture: true});
    if (lundi === LUNDI) {
      if (r && r.enAttente) { R.garde = {le: '', change: false}; MSG = ['orange', 'Gardé sur le téléphone : partira au retour du réseau.']; }
      else { R = r; MSG = ['vert', 'Chiffres gardés.']; }
    }
  } catch (e) { MSG = ['rouge', 'Pas gardé : ' + (e.message || String(e))]; }
  OCCUPE = false; dessiner();
}
function clic(e) {
  const x = e.target.closest('[data-f]'); if (!x || x.disabled) return;
  const f = x.dataset.f;
  if (f === 'avant' || f === 'apres') { LUNDI = plus((R && R.lundi) || LUNDI, f === 'avant' ? -7 : 7); lire(); }
  else if (f === 'relire') lire();
  else if (f === 'garder') garder();
  else if (f === 'aller') CTX.aller(x.dataset.v, Object.assign({t: Date.now()}, BOUTONS[x.dataset.v][1]));
}

async function rendre(el, ctx) {
  CTX = ctx;
  if (EL !== el) { EL = el; el.addEventListener('click', clic); }
  if (!ctx.redessin) LUNDI = (ctx.params && ctx.params.lundi) || '';
  await lire();
}

/* démo : une semaine inventée, rien n'est enregistré */
let gardeDemo = '';
const lundiDemo = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const demoSemaine = d => {
  const lundi = (d && d.lundi) || lundiDemo();
  return {lundi, debut: lundi + 'T09:00', fin: plus(lundi, 7) + 'T09:00', distribue_kg: 56000, reste_debut_kg: 500, reste_fin_kg: 700, jete_kg: 300,
    ms_ingeree_kg: 22200, vaches_jours: 1050, robot_kg_ms: '', lait_7_kg: 31500, efficacite: '', ms_vache: 21.14, complet: 'non', finie: true,
    trous: ['Concentré du robot absent. Efficacité pas affichée.'], pistes: [''], garde: {le: gardeDemo, change: !gardeDemo}};
};

A.modules.bilan = {
  titre: 'Bilan de la semaine',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4v16h16"/><path d="M8 16v-4M13 16V8M18 16v-7"/></svg>',
  groupe: 'alim',
  roles: ['kevin'],
  responsables: true,
  css: true,
  enAttendant: 'le bilan de la semaine arrivera avec la mise à jour.',
  rendre,
  decrireSaisie: a => a === 'bilan.garder' ? 'Bilan de la semaine' : '',
  demo: {semaine: demoSemaine, garder: d => { gardeDemo = new Date().toISOString().slice(0, 10); return demoSemaine(d); }}
};
})();
