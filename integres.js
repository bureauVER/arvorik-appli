/* Arvorik v0.3 – écrans INTÉGRÉS au socle : les écrans de la v0.2 encore utiles, écrits comme des modules.
   Les écrans v0.2 Refus, Pesée, 6 h et Valider sont RETIRÉS : les modules refus et melangeuse les remplacent.
   Restent (aucun module équivalent pour l'instant) :
   - tableau     (Alimentation, Kevin) : indicateurs du jour (aucun prix)
   - vaches_voir (Santé) : liste du passage santé de 5 h 30, lecture seule
   + la carte « Mes tâches du jour » de l'accueil (v0.5 : seulement si le module « Ma journée » n'est pas là),
   et les réponses du mode démo des actions v0.2 « jour » et « tache ». */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.integres = A.integres || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

/* ---------- la journée (action « jour » de l'API v0.2), partagée par les écrans intégrés ---------- */
let J = null, Jt = 0, Jp = null;
function jour(ctx, force) {
  if (!force && J && Date.now() - Jt < 60000) return Promise.resolve(J);
  if (!Jp) Jp = ctx.api('jour').then(r => { J = r; Jt = Date.now(); return J; }).finally(() => { Jp = null; });
  return Jp;
}
async function ecrire(ctx, action, d, zone) {
  try {
    const r = await ctx.api(action, {...d, _ecriture: true});
    if (r.enAttente) { if (zone) zone.innerHTML = '<div class="alert w">Pas de réseau : gardé, envoyé au retour du réseau.</div>'; return r; }
    J = r; Jt = Date.now(); return r;
  } catch (e) { if (zone) zone.innerHTML = `<div class="alert b">${ctx.esc(e.message)}</div>`; else ctx.bandeau(e.message); return null; }
}
/* ---------- tableau du jour (Kevin) : indicateurs de la mélangeuse, aucun prix ---------- */
A.integres.tableau = {
  titre: 'Tableau', groupe: 'alim', roles: ['kevin'], integre: true,
  icone: IC('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  async rendre(el, ctx) {
    const {esc} = ctx, j = await jour(ctx), R = j.reglage || {};
    const t = (a, v, s) => `<div class="tile"><span>${esc(a)}</span><b>${esc(v)}</b><span>${esc(s)}</span></div>`;
    const P = j.refus && j.refus.porcherie, al = (j.alertes || []).slice();
    if (P !== undefined && P !== null && P !== '' && Number(P) < 72) al.unshift({niveau: 'b', texte: `Porcherie : la ration ne tient plus que ${P} h (sous 3 jours).`});
    el.innerHTML = `<h2>Tableau du jour</h2><p class="mut">${esc(R.date || '')} · VL à la traite : ${esc(R.vaches || '—')}</p><div class="tiles">
      ${t('Ration du jour', R.pctRetenu || '—', 'calculé ' + (R.pctCalcule || '—'))}${t('Rumination VL', (R.rumination || '—') + ' min', 'repère 560-580')}
      ${t('Lait 50-200 j', (R.lait50200 || '—') + ' kg', 'par VL')}${t('Concentré robot', (R.concentreRobot || '—') + ' kg', 'par VL')}
      ${t('Distribution', R.distribAujourdhui || '—', 'auge vide vers ' + (R.augeVide || '—'))}${t('Bouses', R.bouses || '—', 'question de 6 h')}</div>
      <div class="card" style="margin-top:12px"><h3>À regarder</h3>${al.map(a => `<div class="alert ${esc(a.niveau || 'w')}">${esc(a.texte)}</div>`).join('') || '<div class="alert o">Rien à signaler.</div>'}</div>
      <p class="mut">Source : base Arvorik (mélangeuse), ${esc(j.maj || '')}</p>`;
  }
};

/* ---------- vaches à voir (liste santé de 5 h 30, lecture seule) ---------- */
A.integres.vaches_voir = {
  titre: 'Vaches à voir', groupe: 'sante', integre: true,
  icone: IC('<path d="M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/><path d="M12 9v6M9 12h6"/>'),
  async tuile(ctx) { const j = await jour(ctx), n = ((j.sante || {}).vaches || []).length; return {titre: 'Santé', sous: n ? n + ' vache(s) sur la liste de 5 h 30' : 'liste du matin', etat: n ? 'alerte' : '', badge: n || ''}; },
  async rendre(el, ctx) {
    const {esc} = ctx, j = await jour(ctx), S = j.sante;
    if (!S || S.erreur) { el.innerHTML = `<h2>Vaches à voir</h2><div class="alert w">${esc((S && S.erreur) || 'Liste santé pas encore disponible.')}</div>`; return; }
    const g = S.genere ? new Date(S.genere) : null;
    el.innerHTML = `<h2>Vaches à voir</h2><p class="mut" style="margin:0 2px 8px">Liste du passage santé${g ? ' du ' + g.toLocaleDateString('fr-FR') + ' à ' + ctx.heure(g) : ''} (Lely Horizon). Lecture seule.</p>
      ${(S.laitSepare || []).length ? `<div class="card"><h3>Lait séparé (vaches de la liste)</h3>${S.laitSepare.map(l => `<div class="kv"><span>${esc(l.numero)}</span><b>jusqu'au ${esc(new Date(l.jusquau).toLocaleDateString('fr-FR'))}</b></div>`).join('')}<p class="mut">Ce lait ne part ni au tank ni aux veaux.</p></div>` : ''}
      ${(S.vaches || []).map(v => `<div class="vache"><div class="h"><span class="n">${esc(v.numero)}</span><span class="badge ${v.niveau >= 40 ? 'b' : v.niveau >= 15 ? 'w' : ''}">attention ${esc(v.niveau)}${v.changement ? ' · ' + esc(String(v.changement).toLowerCase()) : ''}</span></div>
        <div class="mut" style="font-size:13px">${esc([v.nom, v.lactation ? v.lactation + 'e lactation' : '', v.jours !== undefined ? v.jours + ' j' : '', v.robot ? 'robot ' + v.robot : ''].filter(Boolean).join(' · '))}</div>
        <ul>${(v.pourquoi || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('') || '<div class="alert o">Aucune vache sur la liste.</div>'}
      ${(S.rappels || []).length ? `<div class="card"><h3>Rappels des robots</h3>${S.rappels.map(r => `<div>${esc(r)}</div>`).join('')}</div>` : ''}`;
  }
};

/* ---------- carte « Mes tâches du jour » de l'accueil ---------- */
A.tachesAccueil = async (carte, ctx) => {
  if (!['salarie', 'chauffeur', 'kevin'].includes(ctx.utilisateur.role)) { carte.classList.add('hide'); return; }
  let j; try { j = await jour(ctx); } catch (e) { carte.classList.add('hide'); return; }
  const T = j.taches || [], {esc} = ctx;
  carte.classList.toggle('hide', !T.length);
  const box = carte.querySelector('#taches');
  box.innerHTML = T.map(t => `<label class="tache ${t.fait ? 'ok' : ''}"><input type="checkbox" data-t="${esc(t.id)}" ${t.fait ? 'checked disabled' : ''}>
    <span class="t"><b>${esc(t.libelle)}</b><small>${t.fait ? 'fait par ' + esc(t.fait.par) + ' à ' + esc(t.fait.a) : esc(t.detail)}</small></span>
    ${t.vue && !t.fait ? `<button class="btn petit" type="button" data-aller="${esc(t.vue)}">Ouvrir</button>` : ''}</label>`).join('');
  box.querySelectorAll('input[data-t]').forEach(c => c.addEventListener('change', async () => {
    if (!c.checked) return; c.disabled = true;
    const r = await ecrire(ctx, 'tache', {id: c.dataset.t});
    if (r && !r.enAttente) A.tachesAccueil(carte, ctx);
  }));
};

/* ---------- mode démo des actions v0.2 (chiffres de la mélangeuse et d'Horizon, 03/12/2026 vers 7 h ; aucun prix) ---------- */
const heure = () => new Date().toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
const DEMO_JOUR = {
  utilisateur: {prenom: 'Kevin', role: 'kevin', melangeuse: true}, maj: '03/12/2026 07:00',
  reglage: {date: '03/12/2026', vaches: '204', pctCalcule: '54,2%', pctRetenu: '70,0%', pctVeille: '65,3%', augeVide: '12:00', distribAujourdhui: '12:00', bouses: '', rumination: '556', lait50200: '47,1', concentreRobot: '5,11'},
  ration: [['Paille de blé', 1.30, 1.48], ['Maïs silo 4', 6.33, 15.98], ['Maïs Plémy', 5.00, 13.97], ['Herbe silo 2', 3.80, 15.83], ['Tourteau de soja 48', 3.20, 3.64], ['Farine de maïs', 0.80, 0.93], ['Minéral vache silo 8 VIS 1', 1.55, 1.63], ['Kaolin', 0.20, 0.20], ['Concentré robot', 4.57, 5.20]].map(a => ({aliment: a[0], kgMS: a[1], kgBrut: a[2]})),
  alertes: [{niveau: 'b', texte: 'Minéral : aucune valeur archivée le 02/12 (0,34 kg/VL le 01/12). Pesée à vérifier.'}, {niveau: 'w', texte: 'Analyses de MS à refaire : maïs silo 4 (20/11), Maïs Plémy (28/10), herbe silo 2 (01/11).'}],
  taches: [{id: 'refus', libelle: 'Refus de tous les lots', detail: 'avant de charger la mélangeuse', vue: 'refus', fait: null}, {id: 'buvee_matin', libelle: 'Buvées des veaux, matin', detail: '', vue: '', fait: null}, {id: 'bottes', libelle: 'Bottes coupées', detail: 'foin, paille : nombre et ration en remarque', vue: '', fait: null}],
  refus: null,
  sante: {genere: '2026-12-03T05:30:00', vaches: [{numero: '4521', nom: 'Praline', lactation: 3, jours: 12, robot: '102', niveau: 45, changement: 'Nouvelle', pourquoi: ['Rumination en baisse de 30 %', 'Lait en baisse de 6 kg']}, {numero: '3987', lactation: 2, jours: 140, robot: '104', niveau: 18, pourquoi: ['Conductivité quartier AG en hausse']}], laitSepare: [], rappels: []}
};
let DJ = null;
const dj = () => DJ || (DJ = JSON.parse(JSON.stringify(DEMO_JOUR)));
const copie = u => { const j = JSON.parse(JSON.stringify(dj())); j.utilisateur = {prenom: u.prenom, role: u.role, melangeuse: ['kevin', 'chauffeur'].includes(u.role) || ['Matteo', 'Alexis'].includes(u.prenom)}; return j; };
A.demoLegacy = {
  jour: (d, u) => copie(u),
  tache: (d, u) => { const t = dj().taches.find(x => x.id === d.id); if (t) t.fait = {par: u.prenom, a: heure()}; return copie(u); }
};
})();
