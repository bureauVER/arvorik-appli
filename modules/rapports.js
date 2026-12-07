/* Arvorik v0.5.1 – module « Rapports » : comptes rendus des passages de Claude sur le PC des robots
   (exports Horizon de 5 h, relance de 6 h, passage santé…), déposés en JSON dans le dossier Drive « Rapports Claude »
   et servis par apps-script/Rapports.gs. Format des fichiers : docs/rapports.md.
   - Par jour, du plus récent au plus ancien ; bord vert (ok), orange (à regarder), rouge (échec) ; toucher = le détail.
   - « À regarder » : seulement les passages à regarder ou en échec. Lien d'une alerte : rapports?id=<compte rendu>.
   - Données de l'appli : dernier export « Traitements saisis » relu (Santé), exports du dossier 08 préparés (Repro), dernier
     relevé automatique (toutes les 10 min). Kevin : « Relire maintenant ».
   - Les alertes des comptes rendus arrivent dans « Ma journée » par la base (onglet Alertes ; rouge = message aussi).
   - Base pas encore à jour : carte « attend la mise à jour du serveur ».
   Visible par Kevin ; Kevin peut cocher d'autres personnes (Administration › Droits). Aucun prix (la base retire les montants). */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const STATUT = {ok: {c: 'vert', t: 'OK'}, attention: {c: 'orange', t: 'À regarder'}, echec: {c: 'rouge', t: 'Échec'}};
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const fr = iso => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : String(iso || ''); };
const dateDe = iso => { const p = String(iso).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); };
function jourTitre(iso, auj) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return String(iso || '');
  const e = Math.round((dateDe(auj) - dateDe(iso)) / 864e5);
  const nom = JOURS[dateDe(iso).getDay()] + ' ' + fr(iso);
  return e === 0 ? 'Aujourd\'hui, ' + nom : e === 1 ? 'Hier, ' + nom : nom.charAt(0).toUpperCase() + nom.slice(1);
}

let D = null, filtre = 'tous', attente = false, ouvert = '';

function carte(ctx, r) {
  const {esc} = ctx, s = STATUT[r.statut] || STATUT.attention;
  return `<details class="rap rap-${s.c}" data-id="${esc(r.id)}"${ouvert === r.id ? ' open' : ''}>
    <summary><span class="rap-h">${esc(r.heure)}</span><span class="rap-t"><b>${esc(r.titre || r.passage)}</b><small>${esc(r.passage)}</small></span><span class="etiq ${s.c}">${s.t}</span></summary>
    <div class="rap-corps">
      ${r.resume ? `<p>${esc(r.resume)}</p>` : ''}
      ${(r.points || []).length ? `<ul class="rap-points">${r.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${(r.alertes || []).length ? `<div class="rap-alertes">${r.alertes.map(a => `<div class="li li-${ctx.niveau(a.niveau)}"><div class="t"><b>${esc(a.texte)}</b>${a.pour ? `<small>pour ${esc(a.pour)} · aussi dans « Ma journée »</small>` : ''}</div></div>`).join('')}</div>` : ''}
      ${(r.fichiers || []).length ? `<p class="mut">Fichiers : ${r.fichiers.map(esc).join(' · ')}</p>` : ''}
      <p class="mut">${esc(r.auteur || 'Claude du PC des robots')}${r.recu ? ' · déposé le ' + esc(r.recu) : ''}</p>
    </div></details>`;
}

function vueEtat(ctx) {
  const {esc} = ctx, e = (D && D.etat) || {}, L = [];
  if (e.veille) L.push(['Relevé automatique', 'dernier passage ' + e.veille + ' (toutes les 10 min)']);
  else L.push(['Relevé automatique', D.veilleInstallee === false
    ? 'pas encore lancé : Kevin lance une fois « rapportsInstallerDeclencheur » dans Apps Script'
    : 'pas encore passé']);
  const s = e.sante;
  if (s && !s.absent) L.push(['Santé (traitements saisis)', s.erreur ? 'erreur : ' + s.erreur
    : `${s.fichier ? '« ' + s.fichier + ' » ' : ''}relu le ${s.quand} (${s.raison || 'relevé'}) : ${s.nouvelles || 0} ligne${s.nouvelles > 1 ? 's' : ''} nouvelle${s.nouvelles > 1 ? 's' : ''}${s.manquent ? ', ' + s.manquent + ' soin' + (s.manquent > 1 ? 's' : '') + ' pas trouvé' + (s.manquent > 1 ? 's' : '') : ''}`]);
  const m = e.matin;
  if (m && !m.erreur) L.push(['Exports Horizon du jour', m.recu && m.dernier
    ? `compte rendu reçu (${m.dernier.heure}, ${m.dernier.passage}${m.dernier.statut !== 'ok' ? ', ' + (STATUT[m.dernier.statut] || STATUT.attention).t.toLowerCase() : ''})`
    : m.alerte ? `aucun compte rendu à ${m.controle} : alerte envoyée (${m.alerte})` : `pas encore (contrôle automatique à ${m.controle || '07:15'})`]);
  const r = e.repro;
  if (r && !r.absent) L.push(['Repro (dossier 08)', r.erreur ? 'erreur : ' + r.erreur : `exports du ${fr(r.dateExport)} prêts (${r.quand})`]);
  return `<div class="card rap-etat"><h3>Données de l'appli</h3>${L.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
    ${D.kevin ? '<div class="btns"><button class="btn" type="button" data-relire>Relire maintenant</button></div>' : ''}</div>`;
}

function dessiner(el, ctx) {
  const {esc} = ctx;
  if (attente) {
    el.innerHTML = '<h2>Rapports</h2>' + ctx.carteMajServeur('les comptes rendus des passages du PC des robots (exports Horizon du matin, relance de 6 h) restent dans le Drive, dossier « Rapports Claude », et les alertes arrivent par notification.');
    return;
  }
  let corps = '<p class="mut">Chargement…</p>';
  if (D) {
    const L = (D.rapports || []).filter(r => filtre === 'tous' || r.statut !== 'ok');
    const jours = [];
    L.forEach(r => { const j = jours[jours.length - 1]; if (j && j.date === r.date) j.l.push(r); else jours.push({date: r.date, l: [r]}); });
    const nAvoir = (D.rapports || []).filter(r => r.statut !== 'ok').length;
    corps = `${D.dossier === false ? `<div class="alert w">Le dossier Drive « ${esc(D.dossierNom || 'Rapports Claude')} » n'est pas encore là : le premier compte rendu du PC le crée.</div>` : ''}
      <div class="chips"><button type="button" class="chip" data-filtre="tous" aria-pressed="${filtre === 'tous'}">Tous</button><button type="button" class="chip" data-filtre="avoir" aria-pressed="${filtre === 'avoir'}">À regarder${nAvoir ? ' (' + nAvoir + ')' : ''}</button></div>
      ${jours.length ? jours.map(j => `<h3 class="rap-jour">${esc(jourTitre(j.date, ctx.aujourdhui))}</h3>${j.l.map(r => carte(ctx, r)).join('')}`).join('')
        : `<p class="mut">${filtre === 'tous' ? 'Aucun compte rendu sur les 30 derniers jours.' : 'Rien à regarder sur les 30 derniers jours.'}</p>`}
      ${vueEtat(ctx)}`;
  }
  el.innerHTML = `<h2>Rapports</h2><p class="mut rap-sous">Comptes rendus des passages de Claude sur le PC des robots <button class="btn petit" type="button" data-actualiser>Actualiser</button></p>
    <div class="rap-msg" role="status"></div>${corps}`;
  if (ouvert) { const d = el.querySelector(`details[data-id="${CSS.escape(ouvert)}"]`); if (d) d.scrollIntoView({block: 'start'}); }
}

async function charger(ctx, el) {
  try { D = await ctx.api('rapports.liste', {}); attente = false; dessiner(el, ctx); }
  catch (e) {
    if (ctx.actionAbsente(e)) { attente = true; dessiner(el, ctx); return; }
    dessiner(el, ctx);
    const z = el.querySelector('.rap-msg'); if (z) z.innerHTML = `<div class="alert b">${ctx.esc(e.message)}</div>`;
  }
}

/* ---------- démo : comptes rendus INVENTÉS (vaches 99xx), datés d'après aujourd'hui ---------- */
function demoListe(d, ctx) {
  const auj = ctx.aujourdhui, j = k => { const x = dateDe(auj); x.setDate(x.getDate() + k); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const R = [
    {id: 'demo4', date: j(0), heure: '06:52', passage: 'Exports Horizon – relance 6 h', statut: 'attention', titre: 'Exports du jour complets après la relance',
      resume: 'L\'export de 5 h s\'était arrêté après la liste des traites. La relance a fini les traitements, l\'inventaire et les exports repro du lundi (démo).',
      points: ['Liste des dernières traites : faite à 5 h', 'Traitements saisis : 104 lignes (démo)', 'Inventaire tous troupeaux : 512 animaux (démo)', 'Dossier 08 : 5 tableaux, sans prix'],
      alertes: [{niveau: 'orange', texte: 'Pendant la relance, la fiche « Modifier infos vache » de la 9901 (démo) s\'est ouverte sans Claude : vérifier dans Horizon qu\'elle n\'a pas été modifiée.', pour: 'kevin'}],
      fichiers: ['Traitements saisis (Horizon)', 'Effectifs par catégorie et troupeau', 'Vaches – état repro'], recu: fr(j(0)) + ' 06:53'},
    {id: 'demo3', date: j(0), heure: '05:21', passage: 'Exports Horizon 5 h', statut: 'echec', titre: 'Export de 5 h arrêté en route',
      resume: 'Arrêt après l\'export brut des traitements (démo). Relance prévue à 6 h.', points: [], alertes: [], fichiers: [], recu: fr(j(0)) + ' 05:22'},
    {id: 'demo2', date: j(-1), heure: '05:14', passage: 'Exports Horizon 5 h', statut: 'ok', titre: 'Exports du matin faits',
      resume: 'Les 3 exports du jour sont dans Drive (démo).', points: ['Liste des dernières traites', 'Traitements saisis', 'Effectifs du jour'], alertes: [], fichiers: [], recu: fr(j(-1)) + ' 05:15'},
    {id: 'demo1', date: j(-2), heure: '05:16', passage: 'Exports Horizon 5 h', statut: 'ok', titre: 'Exports du matin faits',
      resume: 'Les 3 exports du jour sont dans Drive (démo).', points: [], alertes: [], fichiers: [], recu: fr(j(-2)) + ' 05:17'}
  ];
  return {dossier: true, dossierNom: 'Rapports Claude', rapports: R, veilleInstallee: true, kevin: ctx.utilisateur.role === 'kevin',
    etat: {veille: fr(auj) + ' 07:00', matin: {date: auj, controle: '07:15', recu: true, dernier: {heure: '06:52', passage: 'Exports Horizon – relance 6 h', statut: 'attention'}}, sante: {fichier: auj + ' – Traitements saisis (Horizon) – v1.csv', quand: fr(auj) + ' 06:20', raison: 'nouvel export', nouvelles: 3, manquent: 0},
      repro: {dateExport: auj, quand: fr(auj) + ' 07:00'}}};
}

A.modules.rapports = {
  titre: 'Rapports',
  icone: IC('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6M10 9h2"/>'),
  groupe: 'journee',
  roles: ['kevin'],                        // Kevin ; il coche d'autres personnes s'il veut (Administration › Droits)
  css: true,
  saisies: [],
  reglages: {heure_controle: {defaut: '07:15', titre: 'Rapports : heure du contrôle des exports Horizon du matin (alerte à Kevin si aucun compte rendu du jour)'}},
  enAttendant: 'les comptes rendus restent dans le Drive, dossier « Rapports Claude ».',
  tuile() { return {titre: 'Rapports', sous: 'comptes rendus des passages du PC des robots', etat: ''}; },
  async rendre(el, ctx) {
    const p = ctx.params || {};
    ouvert = p.id ? String(p.id) : '';
    if (ouvert) filtre = 'tous';
    dessiner(el, ctx);
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.filtre) { filtre = b.dataset.filtre; dessiner(el, ctx); return; }
      if (b.dataset.actualiser !== undefined) { charger(ctx, el); return; }
      if (b.dataset.relire !== undefined) {
        b.disabled = true; b.textContent = 'Relecture…';
        try { await ctx.api('rapports.veille', {}); await charger(ctx, el); ctx.bandeau('Relu : comptes rendus, export santé et dossier 08.', 'o'); }
        catch (x) { b.disabled = false; b.textContent = 'Relire maintenant'; const z = el.querySelector('.rap-msg'); if (z) z.innerHTML = `<div class="alert b">${ctx.esc(x.message)}</div>`; }
      }
    });
    el.addEventListener('toggle', e => { const d = e.target; if (d && d.matches && d.matches('details.rap')) { if (d.open) ouvert = d.dataset.id; else if (ouvert === d.dataset.id) ouvert = ''; } }, true);
    await charger(ctx, el);
  },
  demo: {
    liste: demoListe,
    veille: (d, ctx) => { if (ctx.utilisateur.role !== 'kevin') throw new Error('Réservé à Kevin.'); return {etat: demoListe(d, ctx).etat}; }
  }
};
})();
