/* Arvorik v0.5.4 – « Accueil Arvorik » : tous les KPI de la ferme en tuiles, pour voir d'un coup d'œil ce qui va et ce qui
   ne va pas (comme les KPI du tableau de bord Lely Horizon). On y arrive en touchant « Arvorik » en haut à gauche.
   - Une tuile = un KPI. Donnée qui arrive une fois par jour (exports Horizon du matin, Infolabo) : « Hier » + moyenne des
     7 jours complets d'avant. Donnée de l'appli (refus, ration, alertes) : « Aujourd'hui » + 24 h (ou hier) + moyenne 7 jours.
   - Flèche = sens de l'écart à la moyenne 7 jours ; couleur : vert = normal, orange = à surveiller, rouge = problème
     (seuils réglables par Kevin : « Paramètres des tuiles »). Le mot est écrit sur la tuile : jamais la couleur seule.
   - Toucher une tuile = le graphique (7 jours, 30 jours, 12 mois, depuis 2024) avec la moyenne 7 jours ;
     données « estimées » (avant le premier jour réel de la synthèse des traites) en gris pointillé.
   - Salariés : seulement les KPI cochés par Kevin. Kevin : état des sources et « Relire maintenant ».
   Données servies par apps-script/Kpi.gs (aucun prix). Le calcul des tuiles est ici (fonction pure, testée). */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const GROUPES = ['Lait', 'Traite', 'Alimentation', 'Santé et alertes', 'Stocks'];
const NIVEAU = {vert: 'Normal', orange: 'À surveiller', rouge: 'Problème', neutre: '', vide: ''};
const PERIODES = [['7j', '7 j', 7], ['30j', '30 j', 30], ['12m', '12 mois', 365], ['tout', 'Depuis 2024', 0]];

/* ---------- dates « aaaa-mm-jj » ---------- */
const dDe = iso => { const p = String(iso).split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); };
const isoDe = d => d.toISOString().slice(0, 10);
const dec = (iso, n) => { const d = dDe(iso); d.setUTCDate(d.getUTCDate() + n); return isoDe(d); };
const ecartJ = (a, b) => Math.round((dDe(b) - dDe(a)) / 864e5);
const frJ = iso => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : String(iso || ''); };
const frJA = iso => { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || ''); };

/* ---------- nombres ---------- */
function nb(v, d) {
  if (v === null || v === undefined || !isFinite(v)) return '–';
  return Number(v).toLocaleString('fr-FR', {minimumFractionDigits: d || 0, maximumFractionDigits: d || 0}).replace(/\u202f/g, '\u00a0');
}
function valTexte(def, v) {
  if (v === null || v === undefined) return '–';
  if (def.id === 'ration_8h') return v >= 1 ? 'Oui' : 'Non';
  return nb(v, def.dec);
}
const unite = def => def.id === 'ration_8h' ? '' : (def.unite || '');

/* ---------- calcul d'une tuile (fonction pure) ----------
   D = réponse de kpi.tuiles : {aujourdhui, jours: {iso: {s, v}}, il24h: {heure, v}} */
function calcTuile(def, D) {
  const auj = D.aujourdhui, hier = dec(auj, -1), J = D.jours || {};
  const val = d => { const j = J[d]; const v = j && j.v ? j.v[def.id] : undefined; return typeof v === 'number' && isFinite(v) ? v : null; };
  const est = d => !!def.estimable && !!J[d] && J[d].s === 'estimé';
  const t = {id: def.id, def, valeur: null, date: '', l1: '', v2: null, l2: '', moy7: null, n7: 0, somme7: 0, ecart: null, niveau: 'vide', fleche: '', estime: false, note: '', vieux: false};
  let fin;
  if (def.mode === 'hier') {
    const d = Object.keys(J).filter(x => x <= hier && val(x) !== null).sort().pop();
    if (d) {
      t.valeur = val(d); t.date = d; t.estime = est(d); fin = d;
      const collecte = def.source === 'donnees' && /livr|^tb$|^tp$|cellules|ecart/.test(def.id);
      t.l1 = collecte ? 'Collecte du ' + frJ(d) : (d === hier ? 'Hier' : 'Le ' + frJ(d)) + ' · export du matin';
      t.vieux = ecartJ(d, auj) > (collecte ? 5 : 3);
    }
    t.note = t.vieux ? 'pas de donnée depuis le ' + frJ(d) : '';
  } else {
    t.valeur = val(auj); t.date = auj; t.l1 = 'Aujourd\'hui'; fin = auj;
    if (def.source === 'releve') {
      t.l2 = 'il y a 24 h';
      const h = D.il24h && D.il24h.v ? D.il24h.v[def.id] : undefined;
      t.v2 = typeof h === 'number' ? h : val(hier);
      t.note = 'relevé de l\'heure (comme « Ma journée » de Kevin)';
    } else {
      t.l2 = 'hier'; t.v2 = val(hier);
      t.note = 'saisi dans l\'appli';
    }
  }
  if (fin) {
    const ref = [];
    for (let k = 1; k <= 7; k++) { const v = val(dec(fin, -k)); if (v !== null) ref.push(v); }
    t.n7 = ref.length; t.somme7 = ref.reduce((a, b) => a + b, 0);
    if (ref.length >= (def.mode === 'hier' ? 4 : 3)) t.moy7 = t.somme7 / ref.length;
  }
  if (t.valeur !== null && t.moy7 !== null && t.moy7 !== 0) t.ecart = (t.valeur - t.moy7) / Math.abs(t.moy7) * 100;
  if (t.ecart !== null) t.fleche = t.ecart > 1 ? '↑' : t.ecart < -1 ? '↓' : '→';
  t.niveau = niveauDe(def, t);
  return t;
}
function niveauDe(def, t) {
  if (t.valeur === null) return 'vide';
  if (t.vieux || def.sens === 'info') return 'neutre';
  const s = def.seuil || {}, o = s.orange, r = s.rouge, a = x => x !== null && x !== undefined && isFinite(x);
  if (s.type === 'abs') {
    const v = t.valeur, haut = def.sens !== 'bas';
    if (a(r) && (haut ? v >= r : v <= r)) return 'rouge';
    if (a(o) && (haut ? v >= o : v <= o)) return 'orange';
    return 'vert';
  }
  if (t.ecart === null) return 'neutre';
  const m = def.sens === 'haut' ? t.ecart : def.sens === 'bas' ? -t.ecart : Math.abs(t.ecart);
  if (a(r) && m >= r) return 'rouge';
  if (a(o) && m >= o) return 'orange';
  return 'vert';
}
function calcTuiles(D) { return (D.defs || []).map(d => calcTuile(d, D)); }

/* ---------- moyenne glissante 7 jours (calendaires, au moins 4 valeurs) ---------- */
function moyenne7(points) {
  const m = new Map(points.map(p => [p[0], p[1]]));
  return points.map(p => {
    let s = 0, n = 0;
    for (let k = 0; k < 7; k++) { const v = m.get(dec(p[0], -k)); if (typeof v === 'number') { s += v; n++; } }
    return [p[0], n >= 4 ? s / n : null];
  });
}

/* ---------- état ---------- */
let D = null, attente = false, vue = 'tuiles', ouvert = '', periode = '30j', erreur = '';
const SERIES = {};
let EL = null, CTX = null;

/* ---------- tuiles ---------- */
function tuileHtml(ctx, t) {
  const {esc} = ctx, d = t.def;
  const fl = t.fleche ? `<span class="kt-f" aria-hidden="true">${t.fleche}</span>` : '';
  const moy = t.moy7 === null ? '' : d.id === 'ration_8h' ? `${Math.round(t.somme7)}/${t.n7} j` : `${valTexte(d, t.moy7)}${unite(d) ? ' ' + esc(unite(d)) : ''}`;
  const ec = t.ecart === null || d.id === 'ration_8h' ? '' : ` · ${t.ecart > 0 ? '+' : ''}${nb(t.ecart, Math.abs(t.ecart) < 10 ? 1 : 0)} %`;
  const etat = NIVEAU[t.niveau] ? `<span class="kt-n">${t.niveau === 'rouge' ? '⚠ ' : t.niveau === 'orange' ? '● ' : '✓ '}${NIVEAU[t.niveau]}</span>` : '';
  return `<button type="button" class="kt kt-${t.niveau}" data-kpi="${esc(d.id)}" aria-label="${esc(d.titre)} : ${esc(t.l1)} ${esc(valTexte(d, t.valeur))} ${esc(unite(d))}${NIVEAU[t.niveau] ? ', ' + NIVEAU[t.niveau] : ''}">
    <span class="kt-t">${esc(d.titre)}</span>
    ${t.valeur === null
      ? `<span class="kt-vide">${d.mode === 'jour' && d.id === 'ration_8h' ? 'pas encore (avant 8 h)' : 'pas encore de données'}</span>`
      : `<span class="kt-l1">${esc(t.l1)}${t.estime ? ' <span class="etiq">estimé</span>' : ''}</span>
         <span class="kt-v"><b>${esc(valTexte(d, t.valeur))}</b>${unite(d) ? `<small>${esc(unite(d))}</small>` : ''}${fl}</span>`}
    ${t.l2 ? `<span class="kt-l">${esc(t.l2)} : <b>${esc(valTexte(d, t.v2))}</b></span>` : ''}
    <span class="kt-l">moy. 7 j : <b>${moy || '–'}</b>${esc(ec)}</span>
    ${etat}
    ${t.note && t.vieux ? `<span class="kt-note">${esc(t.note)}</span>` : ''}
  </button>`;
}
function vueTuiles(ctx) {
  const {esc} = ctx, T = calcTuiles(D);
  const prets = T.filter(t => !t.def.attente), enAttente = T.filter(t => t.def.attente);
  const n = {rouge: prets.filter(t => t.niveau === 'rouge').length, orange: prets.filter(t => t.niveau === 'orange').length};
  const resume = n.rouge || n.orange
    ? `<div class="kpi-resume">${n.rouge ? `<span class="etiq rouge">${n.rouge} problème${n.rouge > 1 ? 's' : ''}</span>` : ''}${n.orange ? `<span class="etiq orange">${n.orange} à surveiller</span>` : ''}</div>`
    : (prets.some(t => t.niveau === 'vert') ? '<div class="kpi-resume"><span class="etiq vert">Tout est normal</span></div>' : '');
  const groupes = GROUPES.concat([...new Set(prets.map(t => t.def.groupe))].filter(g => !GROUPES.includes(g)));
  const corps = groupes.map(g => {
    const l = prets.filter(t => t.def.groupe === g); if (!l.length) return '';
    return `<h3 class="kpi-g">${esc(g)}</h3><div class="kpi-grille">${l.map(t => tuileHtml(ctx, t)).join('')}</div>`;
  }).join('');
  const att = enAttente.length ? `<details class="card kpi-attente"><summary><b>En attente de données (${enAttente.length})</b> <span class="mut">ces tuiles s'allumeront quand la donnée arrivera</span></summary>
    <ul>${enAttente.map(t => `<li><b>${esc(t.def.titre)}</b>${t.def.aide ? ` <span class="mut">– ${esc(t.def.aide)}</span>` : ''}</li>`).join('')}</ul></details>` : '';
  return `${resume}${corps || '<p class="mut">Aucun KPI pour l\'instant. Kevin choisit ceux que tu vois.</p>'}${att}${D.kevin ? vueEtat(ctx) : ''}`;
}
function vueEtat(ctx) {
  const {esc} = ctx, e = D.etat || {}, L = [];
  const s = e.synthese;
  L.push(['Synthèse des traites', !s ? 'pas encore lue' : s.erreur ? 'erreur : ' + s.erreur : s.absent ? `fichier « ${s.nom} » pas trouvé dans le Drive (ou pas partagé avec le compte de la base)`
    : `lue le ${s.quand} : ${s.jours} jours, dernier jour ${frJ(s.dernier)}${s.premierReel ? ', réel depuis le ' + frJA(s.premierReel) : ''}`]);
  const t = e.traites;
  L.push(['Liste des dernières traites', !t ? 'pas encore lue' : t.erreur ? 'erreur sur « ' + t.fichier + ' » : ' + t.erreur : `« ${t.fichier} » lu le ${t.quand} (${t.jours} jours complets)`]);
  const inf = e.infolabo;
  L.push(['Infolabo (Claude de Kevin)', e.infolaboDossier === false ? `dossier « ${e.infolaboNom || 'Infolabo – Lait livré et qualité'} » pas trouvé` : !inf ? 'aucun fichier pour l\'instant' : inf.erreur ? 'erreur sur « ' + inf.fichier + ' » : ' + inf.erreur : `« ${inf.fichier} » lu le ${inf.quand} : ${inf.collectes} collecte${inf.collectes > 1 ? 's' : ''}`]);
  const d = e.donnees;
  L.push(['Dossier « ' + (e.donneesNom || 'KPI – données') + ' »', e.donneesDossier === false ? 'pas encore créé : MG/MP des robots… arriveront là' : !d ? 'aucun fichier pour l\'instant' : d.erreur ? 'erreur sur « ' + d.fichier + ' » : ' + d.erreur : `« ${d.fichier} » (${d.source || '?'}) lu le ${d.quand} : ${d.jours} jours, ${d.format}`]);
  L.push(['Relevé (alertes, santé, stocks)', D.releve ? 'dernier relevé ' + D.releve + ' (toutes les heures)' + ((e.releveNotes || []).length ? ' · ' + e.releveNotes.join(' · ') : '') : 'pas encore fait']);
  if (e.veilleInstallee === false) L.push(['Relevé automatique', 'pas lancé : Kevin lance une fois « rapportsInstallerDeclencheur » dans Apps Script']);
  return `<div class="card kpi-etat"><h3>Sources des tuiles</h3>${L.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
    <div class="btns"><button class="btn" type="button" data-relire>Relire maintenant</button><button class="btn" type="button" data-regler>Paramètres des tuiles</button></div></div>`;
}

/* ---------- graphique ---------- */
function vueDetail(ctx) {
  const {esc} = ctx, def = (D.defs || []).find(x => x.id === ouvert);
  if (!def) { vue = 'tuiles'; return vueTuiles(ctx); }
  const t = calcTuile(def, D), S = SERIES[def.id];
  const chips = PERIODES.map(([k, l]) => `<button type="button" class="chip" data-periode="${k}" aria-pressed="${periode === k}">${l}</button>`).join('');
  let graphe = '<p class="mut">Chargement du graphique…</p>';
  if (S && S.erreur) graphe = `<div class="alert b">${esc(S.erreur)}</div>`;
  else if (S) graphe = grapheHtml(ctx, def, S.points);
  const s = def.seuil || {};
  const seuilTxt = def.sens === 'info' ? 'pas de couleur (pour information)'
    : s.type === 'abs' ? `orange ${s.orange === null || s.orange === undefined ? '–' : 'à ' + nb(s.orange, def.dec)}, rouge ${s.rouge === null || s.rouge === undefined ? '–' : 'à ' + nb(s.rouge, def.dec)} ${esc(unite(def))}`
    : `orange à ${nb(s.orange, 0)} %, rouge à ${nb(s.rouge, 0)} % d'écart à la moyenne 7 jours (${def.sens === 'haut' ? 'en hausse' : def.sens === 'bas' ? 'en baisse' : 'hausse ou baisse'})`;
  return `<div class="kpi-detail">
    <div class="kpi-dh">${tuileHtml(ctx, t).replace('<button type="button" class="kt', '<div class="kt kt-seule').replace(/<\/button>\s*$/, '</div>')}</div>
    ${def.aide ? `<p class="mut">${esc(def.aide)}</p>` : ''}
    <div class="chips" role="group" aria-label="Période">${chips}</div>
    ${graphe}
    <p class="mut">Seuils : ${seuilTxt}.${D.kevin ? ' <button type="button" class="btn petit" data-regler>Régler</button>' : ''}</p>
  </div>`;
}
function grapheHtml(ctx, def, tous) {
  const {esc} = ctx;
  if (!tous || !tous.length) return '<p class="mut">Pas encore de valeurs pour ce KPI.</p>';
  const m7 = moyenne7(tous), jours = (PERIODES.find(p => p[0] === periode) || PERIODES[1])[2];
  const fin = tous[tous.length - 1][0], debut = jours ? dec(D.aujourdhui, -jours) : tous[0][0];
  const P = [], M = [];
  tous.forEach((p, i) => { if (p[0] >= debut) { P.push(p); M.push(m7[i]); } });
  if (!P.length) return `<p class="mut">Pas de valeur sur cette période (dernière valeur : ${frJA(fin)}).</p>`;
  const W = Math.round(Math.max(300, Math.min(1100, ((EL && EL.getBoundingClientRect().width) || 380) - 12))), H = W < 520 ? 230 : 300, g = 46, dr = 14, h = 14, b = 30;
  const x0 = P[0][0], x1 = P[P.length - 1][0], nj = Math.max(ecartJ(x0, x1), 1);
  const vals = P.map(p => p[1]).concat(M.map(m => m[1]).filter(v => v !== null));
  let mn = Math.min(...vals), mx = Math.max(...vals);
  if (mn === mx) { mn -= Math.abs(mn) * 0.1 || 1; mx += Math.abs(mx) * 0.1 || 1; }
  const pad = (mx - mn) * 0.08; mn -= pad; mx += pad;
  if (mn < 0 && Math.min(...vals) >= 0) mn = 0;
  const X = d => g + (P.length === 1 ? (W - g - dr) / 2 : ecartJ(x0, d) / nj * (W - g - dr));
  const Y = v => h + (1 - (v - mn) / (mx - mn)) * (H - h - b);
  /* morceaux : coupés quand un jour manque ; le style change entre réel et estimé (point de jonction partagé) */
  const morceaux = [];
  P.forEach((p, i) => {
    const prec = P[i - 1], c = morceaux[morceaux.length - 1];
    if (!prec || ecartJ(prec[0], p[0]) > 1) { morceaux.push({e: p[2], l: [p]}); return; }
    if (!!p[2] !== !!c.e) { morceaux.push({e: p[2], l: [prec, p]}); return; }
    c.l.push(p);
  });
  const chemin = l => l.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
  const mm = []; let cur = [];
  M.forEach((m, i) => { if (m[1] === null || (i && ecartJ(M[i - 1][0], m[0]) > 1)) { if (cur.length) mm.push(cur); cur = []; } if (m[1] !== null) cur.push(m); });
  if (cur.length) mm.push(cur);
  const ticksY = [0, 1, 2, 3].map(k => mn + (mx - mn) * k / 3);
  const nT = Math.min(5, P.length), ticksX = [];
  for (let k = 0; k < nT; k++) ticksX.push(dec(x0, Math.round(nj * (nT === 1 ? 0 : k / (nT - 1)))));
  const lblX = d => jours === 0 || jours >= 365 ? MOIS[+d.slice(5, 7) - 1] + ' ' + d.slice(2, 4) : jours === 7 ? JOURS[dDe(d).getUTCDay()] + ' ' + frJ(d).slice(0, 2) : frJ(d);
  const decY = (mx - mn) < 3 ? Math.max(def.dec, 2) : (mx - mn) < 30 ? Math.max(def.dec, 1) : 0;
  const aEst = P.some(p => p[2]);
  const pts = P.length <= 31 ? P.map(p => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="4" class="${p[2] ? 'kg-pe' : 'kg-p'}"/>`).join('') : '';
  const resume = `${P.length} jour${P.length > 1 ? 's' : ''} · moyenne ${nb(P.reduce((a, p) => a + p[1], 0) / P.length, def.dec)} · min ${nb(Math.min(...P.map(p => p[1])), def.dec)} · max ${nb(Math.max(...P.map(p => p[1])), def.dec)} ${unite(def)}`;
  const derniers = P.slice(-31).reverse();
  const MD = new Map(M.map(m => [m[0], m[1]]));
  return `<div class="kpi-graphe" data-x0="${x0}" data-nj="${nj}">
    <div class="kg-leg"><span><i class="kg-s1"></i>${esc(def.titre)}</span><span><i class="kg-s2"></i>Moyenne 7 jours</span>${aEst ? '<span><i class="kg-s3"></i>Estimé</span>' : ''}</div>
    <div class="kg-boite">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(def.titre)} du ${frJA(x0)} au ${frJA(x1)} : ${esc(resume)}">
        ${ticksY.map(v => `<line x1="${g}" x2="${W - dr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="kg-grille"/><text x="${g - 6}" y="${(Y(v) + 4).toFixed(1)}" class="kg-ty">${esc(nb(v, decY))}</text>`).join('')}
        ${ticksX.map((d, k) => `<text x="${X(d).toFixed(1)}" y="${H - 8}" class="kg-tx" text-anchor="${k === 0 ? 'start' : k === ticksX.length - 1 ? 'end' : 'middle'}">${esc(lblX(d))}</text>`).join('')}
        ${P.length > 120 ? '' : mm.map(l => `<path d="${chemin(l)}" class="kg-m7"/>`).join('')}
        ${morceaux.map(c => c.l.length === 1 ? '' : `<path d="${chemin(c.l)}" class="${c.e ? 'kg-est' : 'kg-l'}${P.length > 120 ? ' kg-fin' : ''}"/>`).join('')}
        ${P.length > 120 ? mm.map(l => `<path d="${chemin(l)}" class="kg-m7 kg-m7-long"/>`).join('') : ''}
        ${pts}
        <line class="kg-curseur hide" y1="${h}" y2="${H - b}"/>
        <rect class="kg-zone" x="${g}" y="${h}" width="${W - g - dr}" height="${H - h - b}" fill="transparent"/>
      </svg>
      <div class="kg-info hide" role="status"></div>
    </div>
    <p class="mut kg-resume">${esc(resume)}</p>
    <script type="application/json" class="kg-donnees">${JSON.stringify({p: P, m: M, W, g, dr, nj, x0, dec: def.dec, unite: unite(def), id: def.id, mn, mx, h, b, H}).replace(/</g, '\\u003c')}</script>
    <details class="kg-table"><summary>Voir les valeurs (${derniers.length} derniers jours de la période)</summary>
      <table class="tableau"><thead><tr><th>Jour</th><th>Valeur</th><th>Moy. 7 j</th></tr></thead><tbody>
      ${derniers.map(p => `<tr><td>${JOURS[dDe(p[0]).getUTCDay()]} ${frJA(p[0])}</td><td>${esc(valTexte(def, p[1]))} ${esc(unite(def))}${p[2] ? ' <span class="etiq">estimé</span>' : ''}</td><td>${MD.get(p[0]) === null || MD.get(p[0]) === undefined ? '–' : esc(nb(MD.get(p[0]), def.dec))}</td></tr>`).join('')}
      </tbody></table></details>
  </div>`;
}
/* curseur + bulle : survol à la souris, doigt sur le téléphone */
function brancherGraphe(el) {
  const G = el.querySelector('.kpi-graphe'); if (!G) return;
  const svg = G.querySelector('svg'), zone = G.querySelector('.kg-zone'), info = G.querySelector('.kg-info'), cur = G.querySelector('.kg-curseur');
  let K; try { K = JSON.parse(G.querySelector('.kg-donnees').textContent); } catch (e) { return; }
  const def = (D.defs || []).find(x => x.id === K.id) || {dec: K.dec, id: K.id};
  const montrer = ev => {
    const r = svg.getBoundingClientRect(); if (!r.width) return;
    const xs = (ev.clientX - r.left) / r.width * K.W;
    const j = Math.round((xs - K.g) / (K.W - K.g - K.dr) * K.nj);
    let best = 0, bd = 1e9;
    K.p.forEach((p, i) => { const e = Math.abs(ecartJ(K.x0, p[0]) - j); if (e < bd) { bd = e; best = i; } });
    const p = K.p[best], m = K.m[best], x = K.g + (K.p.length === 1 ? (K.W - K.g - K.dr) / 2 : ecartJ(K.x0, p[0]) / K.nj * (K.W - K.g - K.dr));
    cur.setAttribute('x1', x); cur.setAttribute('x2', x); cur.classList.remove('hide');
    info.innerHTML = `<b>${JOURS[dDe(p[0]).getUTCDay()]} ${frJA(p[0])}</b><span>${valTexte(def, p[1])} ${K.unite}${p[2] ? ' (estimé)' : ''}</span><span>moy. 7 j : ${m && m[1] !== null ? nb(m[1], K.dec) + ' ' + K.unite : '–'}</span>`;
    info.classList.remove('hide');
    const px = x / K.W * r.width, w = info.offsetWidth || 150;
    info.style.left = Math.max(0, Math.min(r.width - w, px - w / 2)) + 'px';
  };
  const cacher = () => { cur.classList.add('hide'); info.classList.add('hide'); };
  zone.addEventListener('pointermove', montrer);
  zone.addEventListener('pointerdown', montrer);
  zone.addEventListener('pointerleave', cacher);
}

/* ---------- paramètres (Kevin) ---------- */
function vueRegler(ctx) {
  const {esc} = ctx, R = D.reglages || {seuils: {}, salaries: []}, sal = new Set(R.salaries || []);
  const ligne = d => {
    const s = (R.seuils || {})[d.id] || {}, df = d.seuilDefaut || d.seuil || {};
    const champ = k => d.sens === 'info' ? '' : `<label class="kr-c"><span>${k === 'orange' ? 'Orange' : 'Rouge'}</span><input type="number" step="any" min="0" inputmode="decimal" data-s="${esc(d.id)}" data-k="${k}" value="${s[k] === undefined || s[k] === null ? '' : esc(String(s[k]))}" placeholder="${df[k] === null || df[k] === undefined ? '–' : esc(String(df[k]))}"></label>`;
    const quoi = d.sens === 'info' ? 'pour information, pas de couleur' : (df.type === 'abs' ? 'valeur (' + esc(unite(d) || 'nombre') + ')' : '% d\'écart à la moyenne 7 jours') + (d.sens === 'haut' ? ', en hausse' : d.sens === 'bas' ? ', en baisse' : '');
    return `<div class="kr-l"><div class="kr-t"><b>${esc(d.titre)}</b><small>${quoi}</small></div>${champ('orange')}${champ('rouge')}
      <label class="kr-sal"><input type="checkbox" data-sal="${esc(d.id)}"${sal.has(d.id) ? ' checked' : ''}><span>Salariés</span></label></div>`;
  };
  const groupes = [...new Set((D.defs || []).map(d => d.groupe))];
  return `<div class="card"><p>Seuils de couleur de chaque tuile (vide = valeur par défaut, en gris) et KPI que voient les salariés.</p>
    ${groupes.map(g => `<h3 class="kpi-g">${esc(g)}</h3>${D.defs.filter(d => d.groupe === g).map(ligne).join('')}`).join('')}
    <div class="btns kr-btns"><button class="btn p" type="button" data-enregistrer>Enregistrer</button><button class="btn" type="button" data-defaut>Seuils par défaut</button><button class="btn" type="button" data-retour>Annuler</button></div>
  </div>`;
}

/* ---------- dessin ---------- */
function dessiner() {
  const el = EL, ctx = CTX; if (!el) return;
  const {esc} = ctx;
  if (attente) { el.innerHTML = '<h2>Accueil Arvorik</h2>' + ctx.carteMajServeur('les tuiles des KPI arriveront avec la mise à jour du serveur (v0.5.4).'); return; }
  let corps = '<p class="mut">Chargement…</p>';
  if (D) corps = vue === 'detail' ? vueDetail(ctx) : vue === 'regler' ? vueRegler(ctx) : vueTuiles(ctx);
  const titre = vue === 'regler' ? 'Paramètres des tuiles' : 'Accueil Arvorik';
  const nav = vue !== 'tuiles' ? '<button class="btn petit" type="button" data-retour>‹ Toutes les tuiles</button>' : '';
  el.innerHTML = `<h2>${titre}</h2>
    <p class="mut kpi-sous">${nav}${D && vue === 'tuiles' ? `KPI de la ferme · mis à jour ${esc(D.maj || '–')}` : ''}${vue === 'tuiles' ? ' <button class="btn petit" type="button" data-actualiser>Actualiser</button>' : ''}</p>
    <div class="kpi-msg" role="status">${erreur ? `<div class="alert b">${esc(erreur)}</div>` : ''}</div>${corps}`;
  if (vue === 'detail') brancherGraphe(el);
}
async function charger() {
  try { D = await CTX.api('kpi.tuiles', {}); attente = false; erreur = ''; }
  catch (e) { if (CTX.actionAbsente(e)) attente = true; else erreur = e.message; }
  dessiner();
}
async function ouvrirSerie(id) {
  ouvert = id; vue = 'detail'; dessiner(); scrollTo(0, 0);
  if (!SERIES[id]) {
    try { SERIES[id] = await CTX.api('kpi.serie', {id}); }
    catch (e) { SERIES[id] = {erreur: e.message}; }
    if (vue === 'detail' && ouvert === id) dessiner();
  }
}

/* le graphique suit la largeur de l'écran (téléphone tourné, fenêtre du PC) */
let attenteTaille = null;
if (typeof addEventListener === 'function') addEventListener('resize', () => { clearTimeout(attenteTaille); attenteTaille = setTimeout(() => { if (vue === 'detail' && EL && EL.isConnected && D) dessiner(); }, 250); });

/* ---------- démo : séries INVENTÉES (aucune vraie donnée), calées sur aujourd'hui ---------- */
let DEMO_R = null;
function demoAlea(n) { let s = n; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function demoTable(auj) {
  const r = demoAlea(42), T = {}, debut = '2024-01-01', reel = dec(auj, -21);
  for (let d = debut; d <= auj; d = dec(d, 1)) {
    const k = ecartJ(debut, d), saison = Math.sin(k / 58), v = {};
    if (d < auj) {
      const vaches = Math.round(196 + 14 * Math.sin(k / 120) + r() * 4), lv = 36.5 + 2.2 * saison + (r() - .5) * 1.4;
      v.vaches = vaches; v.lait_vache = lv; v.lait_l = vaches * lv;
      v.egout_l = 35 + 22 * r() + (d === dec(auj, -1) ? 70 : 0); v.veaux_l = 210 + 60 * r();
      v.egout_lv = v.egout_l / vaches; v.veaux_lv = v.veaux_l / vaches; v.egout_pct = v.egout_l / v.lait_l * 100; v.veaux_pct = v.veaux_l / v.lait_l * 100;
      v.traites_vache = 2.9 + .25 * r(); v.refus_vache = 1.3 + .4 * r(); v.echecs = Math.round(38 + 18 * r()); v.vitesse = 2.55 + .2 * r();
      v.conc_100 = 12 + 1.2 * r() + (d === dec(auj, -1) ? 1.4 : 0);
    }
    if (d >= dec(auj, -60)) {
      v.refus_vl = Math.round(120 + 160 * r()); if (d === auj) v.refus_vl = 310;
      v.ration_8h = r() > .12 ? 1 : 0; if (d === auj) v.ration_8h = 1;
      v.alertes_rouges = Math.floor(r() * 2.2); v.alertes_oranges = Math.floor(2 + r() * 5); v.sante_revoir = Math.floor(3 + r() * 6);
      v.velages_7j = Math.floor(4 + r() * 6); v.stocks_bas = Math.floor(r() * 1.6);
      if (d === auj) { v.alertes_rouges = 1; v.sante_revoir = 6; v.stocks_bas = 0; }
    }
    T[d] = {s: d < reel ? 'estimé' : 'réel', v};
  }
  return T;
}
const DEMO_DEFS = [
  ['lait_l', 'Lait produit (robots)', 'Lait', 'L/j', 0, 'bas', 'hier', 'pct', 5, 10, 'synthese', 0, 'Lait total des robots (Horizon, kg ÷ densité).'],
  ['vaches', 'Vaches traites', 'Lait', 'vaches', 0, 'bas', 'hier', 'pct', 3, 6, 'synthese', 1, ''],
  ['lait_vache', 'Lait par vache traite', 'Lait', 'L/vache', 1, 'bas', 'hier', 'pct', 5, 10, 'synthese', 1, ''],
  ['egout_l', 'Lait à l\'égout', 'Lait', 'L/j', 0, 'haut', 'hier', 'pct', 25, 50, 'synthese', 1, 'Destination « Égout » des robots.'],
  ['egout_lv', 'Égout par vache traite', 'Lait', 'L/vache', 2, 'haut', 'hier', 'pct', 25, 50, 'synthese', 1, ''],
  ['egout_pct', 'Égout en % du lait produit', 'Lait', '%', 2, 'haut', 'hier', 'pct', 25, 50, 'synthese', 1, ''],
  ['veaux_l', 'Lait aux veaux', 'Lait', 'L/j', 0, 'haut', 'hier', 'pct', 25, 50, 'synthese', 1, 'M4Use + tank à lait 2 + canne à lait veau.'],
  ['veaux_lv', 'Lait aux veaux par vache traite', 'Lait', 'L/vache', 2, 'haut', 'hier', 'pct', 25, 50, 'synthese', 1, ''],
  ['veaux_pct', 'Lait aux veaux en % du lait produit', 'Lait', '%', 2, 'haut', 'hier', 'pct', 25, 50, 'synthese', 1, ''],
  ['l7_prod', 'Lait 7 % produit', 'Lait', 'L/j', 0, 'bas', 'hier', 'pct', 5, 10, 'donnees', 0, 'Lait des robots × (MG % + MP %) ÷ 7.'],
  ['l7_livre', 'Lait 7 % livré', 'Lait', 'L', 0, 'bas', 'hier', 'pct', 5, 10, 'donnees', 0, 'Lait livré × (TB + TP) ÷ 70 (Infolabo).'],
  ['ecart_pct', 'Écart produit − livré', 'Lait', '%', 1, 'haut', 'hier', 'abs', 2, 4, 'donnees', 0, ''],
  ['traites_vache', 'Traites par vache', 'Traite', '/vache/j', 2, 'bas', 'hier', 'pct', 5, 10, 'traites', 0, ''],
  ['refus_vache', 'Refus par vache', 'Traite', '/vache/j', 2, 'deux', 'hier', 'pct', 20, 40, 'traites', 0, ''],
  ['echecs', 'Échecs de traite', 'Traite', '/j', 0, 'haut', 'hier', 'pct', 25, 50, 'traites', 0, ''],
  ['vitesse', 'Vitesse de traite', 'Traite', 'kg/min', 2, 'bas', 'hier', 'pct', 5, 10, 'traites', 0, ''],
  ['mg', 'MG robots', 'Traite', '%', 2, 'bas', 'hier', 'pct', 3, 6, 'donnees', 0, ''],
  ['conc_100', 'Concentré pour 100 kg de lait', 'Alimentation', 'kg', 1, 'haut', 'hier', 'pct', 5, 10, 'traites', 0, ''],
  ['refus_vl', 'Refus du matin (vaches laitières)', 'Alimentation', 'kg', 0, 'deux', 'jour', 'pct', 30, 60, 'appli', 0, ''],
  ['ration_8h', 'Ration validée avant 8 h', 'Alimentation', 'oui/non', 0, 'bas', 'jour', 'abs', null, 0, 'appli', 0, ''],
  ['alertes_rouges', 'Alertes rouges', 'Santé et alertes', '', 0, 'haut', 'jour', 'abs', 1, 3, 'releve', 0, ''],
  ['alertes_oranges', 'Alertes orange', 'Santé et alertes', '', 0, 'haut', 'jour', 'abs', 5, 10, 'releve', 0, ''],
  ['sante_revoir', 'Vaches à revoir (santé)', 'Santé et alertes', 'vaches', 0, 'haut', 'jour', 'pct', 25, 50, 'releve', 0, ''],
  ['velages_7j', 'Vêlages attendus (7 j)', 'Santé et alertes', '', 0, 'info', 'jour', 'abs', null, null, 'releve', 0, ''],
  ['stocks_bas', 'Alertes de stock', 'Stocks', '', 0, 'haut', 'jour', 'abs', 1, 3, 'releve', 0, '']
].map(x => ({id: x[0], titre: x[1], groupe: x[2], unite: x[3], dec: x[4], sens: x[5], mode: x[6], seuil: {type: x[7], orange: x[8], rouge: x[9]},
  seuilDefaut: {type: x[7], orange: x[8], rouge: x[9]}, source: x[10], estimable: !!x[11], aide: x[12]}));
const DEMO_SAL = ['lait_l', 'vaches', 'lait_vache', 'egout_l', 'veaux_l', 'traites_vache', 'refus_vache', 'refus_vl', 'ration_8h', 'alertes_rouges'];
function demoEtat(ctx) {
  if (!DEMO_R) DEMO_R = {seuils: {}, salaries: DEMO_SAL.slice(), table: demoTable(ctx.aujourdhui)};
  return DEMO_R;
}
function demoTuiles(d, ctx) {
  const R = demoEtat(ctx), kev = ctx.utilisateur.role === 'kevin', auj = ctx.aujourdhui;
  const ids = kev ? DEMO_DEFS.map(x => x.id) : R.salaries;
  const defs = DEMO_DEFS.filter(x => ids.includes(x.id)).map(x => {
    const s = R.seuils[x.id] || {}, y = JSON.parse(JSON.stringify(x));
    ['orange', 'rouge'].forEach(k => { if (s[k] !== undefined) y.seuil[k] = s[k]; });
    y.attente = ['l7_prod', 'l7_livre', 'ecart_pct', 'mg'].includes(x.id);
    return y;
  });
  const jours = {};
  for (let k = -16; k <= 0; k++) { const j = dec(auj, k), t = R.table[j]; if (t) { const v = {}; ids.forEach(i => { if (t.v[i] !== undefined) v[i] = t.v[i]; }); jours[j] = {s: t.s, v}; } }
  const h = R.table[dec(auj, -1)].v, il = {};
  ['alertes_rouges', 'alertes_oranges', 'sante_revoir', 'velages_7j', 'stocks_bas'].forEach(i => { if (ids.includes(i)) il[i] = h[i]; });
  const out = {aujourdhui: auj, maj: frJ(auj) + ' 07:10', releve: frJ(auj) + ' 07:00', defs, jours, il24h: {heure: dec(auj, -1) + ' 07', v: il}, kevin: kev};
  if (kev) {
    out.reglages = {seuils: JSON.parse(JSON.stringify(R.seuils)), salaries: R.salaries.slice()};
    out.etat = {synthese: {quand: frJ(auj) + ' 06:40', jours: 1071, dernier: dec(auj, -1), premierReel: dec(auj, -21)},
      traites: {quand: frJ(auj) + ' 05:30', fichier: auj + ' – Liste des dernières traites (Horizon) – v1.csv', jours: 7},
      donnees: null, donneesDossier: false, donneesNom: 'KPI – données', infolabo: null, infolaboDossier: true, releveNotes: [], veilleInstallee: true};
  }
  return out;
}

A.modules.kpi = {
  titre: 'Accueil Arvorik',
  icone: IC('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  groupe: 'plus',
  roles: ['salarie', 'chauffeur', 'kevin'],
  css: true,
  saisies: [],
  reglages: {
    salaries: {defaut: DEMO_SAL.join(' ; '), titre: 'Accueil Arvorik : KPI vus par les salariés (réglés depuis « Paramètres des tuiles »)'},
    seuils: {defaut: '', titre: 'Accueil Arvorik : seuils des tuiles (réglés depuis « Paramètres des tuiles »)'},
    densite: {defaut: 1.03, titre: 'Accueil Arvorik : densité du lait (kg Horizon ÷ densité = litres, comme le Rationneur)'}
  },
  enAttendant: 'les KPI restent dans Lely Horizon (tableau de bord) et la synthèse des traites du Drive.',
  async rendre(el, ctx) {
    EL = el; CTX = ctx;
    const p = ctx.params || {};
    vue = 'tuiles'; erreur = '';
    if (p.kpi) { ouvert = String(p.kpi); vue = 'detail'; }
    dessiner();
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || !el.contains(b)) return;
      if (b.dataset.kpi && vue === 'tuiles') { ouvrirSerie(b.dataset.kpi); return; }
      if (b.dataset.periode) { periode = b.dataset.periode; dessiner(); return; }
      if (b.dataset.retour !== undefined) { vue = 'tuiles'; erreur = ''; dessiner(); return; }
      if (b.dataset.actualiser !== undefined) { await charger(); return; }
      if (b.dataset.regler !== undefined) { vue = 'regler'; erreur = ''; dessiner(); scrollTo(0, 0); return; }
      if (b.dataset.relire !== undefined) {
        b.disabled = true; b.textContent = 'Relecture…';
        try { D = await ctx.api('kpi.actualiser', {}); Object.keys(SERIES).forEach(k => delete SERIES[k]); erreur = ''; dessiner();
          ctx.bandeau('Relu' + (D.relu && D.relu.changes && D.relu.changes.length ? ' : ' + D.relu.changes.join(', ') : '') + '.', 'o'); }
        catch (x) { erreur = x.message; dessiner(); }
        return;
      }
      if (b.dataset.defaut !== undefined) { el.querySelectorAll('input[data-s]').forEach(i => { i.value = ''; }); return; }
      if (b.dataset.enregistrer !== undefined) {
        const seuils = {}, salaries = [];
        el.querySelectorAll('input[data-s]').forEach(i => { if (i.value !== '') (seuils[i.dataset.s] = seuils[i.dataset.s] || {})[i.dataset.k] = Number(i.value.replace(',', '.')); });
        el.querySelectorAll('input[data-sal]').forEach(i => { if (i.checked) salaries.push(i.dataset.sal); });
        b.disabled = true;
        try { D = await ctx.api('kpi.regler', {seuils, salaries}); vue = 'tuiles'; erreur = ''; dessiner(); ctx.bandeau('Paramètres des tuiles enregistrés.', 'o'); }
        catch (x) { b.disabled = false; erreur = x.message; const z = el.querySelector('.kpi-msg'); if (z) z.innerHTML = `<div class="alert b">${ctx.esc(x.message)}</div>`; }
      }
    });
    await charger();
    if (vue === 'detail' && ouvert) ouvrirSerie(ouvert);
  },
  demo: {
    tuiles: demoTuiles,
    serie: (d, ctx) => {
      const R = demoEtat(ctx), kev = ctx.utilisateur.role === 'kevin', id = String(d.id || '');
      if (!kev && !R.salaries.includes(id)) throw new Error('Ce KPI n\'est pas dans ta liste. Demande à Kevin.');
      const def = DEMO_DEFS.find(x => x.id === id); if (!def) throw new Error('KPI inconnu : ' + id);
      return {id, points: Object.keys(R.table).sort().filter(j => typeof R.table[j].v[id] === 'number').map(j => [j, R.table[j].v[id], def.estimable && R.table[j].s === 'estimé' ? 1 : 0])};
    },
    regler: (d, ctx) => {
      if (ctx.utilisateur.role !== 'kevin') throw new Error('Réservé à Kevin.');
      const R = demoEtat(ctx);
      Object.keys(d.seuils || {}).forEach(id => { const def = DEMO_DEFS.find(x => x.id === id), s = d.seuils[id]; if (def && def.seuil.type === 'pct' && s.orange !== undefined && s.rouge !== undefined && s.orange > s.rouge) throw new Error(def.titre + ' : le seuil orange doit être plus petit que le rouge.'); });
      if (d.seuils) R.seuils = JSON.parse(JSON.stringify(d.seuils));
      if (d.salaries) R.salaries = d.salaries.slice();
      return demoTuiles({}, ctx);
    },
    actualiser: (d, ctx) => { if (ctx.utilisateur.role !== 'kevin') throw new Error('Réservé à Kevin.'); return {...demoTuiles(d, ctx), relu: {changes: ['démo'], lignes: 0}}; }
  },
  /* pour les tests (fonctions pures) */
  _calc: {calcTuile, calcTuiles, niveauDe, moyenne7, dec}
};
})();
