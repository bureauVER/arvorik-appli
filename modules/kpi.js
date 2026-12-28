/* Arvorik v0.5.5 – « Accueil Arvorik » : la page où tout le monde arrive en ouvrant l'appli (et en touchant « Arvorik » en
   haut à gauche). Des chiffres qu'Horizon ne montre pas, présentés autrement, dans cet ordre :
   1. À surveiller : les indicateurs d'Horizon et les alertes, SEULEMENT quand ils sont orange ou rouges (rien si tout va bien ;
      « Voir les indicateurs normaux » en bas).
   2. Écrans : raccourcis selon le métier (santé, veaux ; mélangeuse, refus, stocks), avec leur état du moment.
   3. Lait : hier (export du matin) + moyenne 7 jours (vaches traites, lait 7 %, égout et lait aux veaux par vache et en %).
   4. Ration : moyenne des 3 derniers jours (MS distribuée par vache avec le robot, efficacité, concentré total, rumination…).
   5. Santé du mois : dernier mois complet, mois en cours, même mois l'an dernier, repère (mammites, maladies du vêlage,
      cellules, boiteries, veaux, antibiotiques, lait jeté).
   - Couleur + mot (Normal / À surveiller / Problème) : jamais la couleur seule. Seuils réglables par Kevin.
   - Toucher une tuile = le graphique : courbe + moyenne 7 jours (7 j, 30 j, 12 mois, depuis 2024, estimé en gris pointillé),
     ou barres par mois avec le repère pour la santé du mois.
   - Kevin et Xavier voient tout ; salariés aux vaches / à la mélangeuse / aux robots : ce que Kevin coche (« Paramètres des tuiles »),
     un salarié peut avoir plusieurs profils (Alexis : mélangeuse + robots, décision de Kevin du 07/12).
   Données servies par apps-script/Kpi.gs (aucun prix). Le calcul des tuiles est ici (fonctions pures, testées). */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const NIVEAU = {vert: 'Normal', orange: 'À surveiller', rouge: 'Problème', neutre: '', vide: ''};
const PERIODES = [['7j', '7 j', 7], ['30j', '30 j', 30], ['12m', '12 mois', 365], ['tout', 'Depuis 2024', 0]];
const PERIODES_MOIS = [['12m', '12 mois', 12], ['tout', 'Depuis 2024', 0]];
const BLOCS = {alertes: 'À surveiller (indicateurs Horizon et alertes : montrés seulement en orange ou rouge)', lait: 'Lait', ration: 'Ration (moyenne des 3 derniers jours)', sante: 'Santé du mois'};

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

/* tuiles de la ration : sans valeur récente (il manque le robot ou une mélangeuse), ni vieux chiffre ni 0 */
const TUILES_RATION = ['ms_vache', 'efficacite', 'conc_total_vache', 'conc_total_100'];
const PAS_AFFICHE_LAIT = 'Pas affiché : il manque le robot, une mélangeuse, ou le lait et ses taux. Touche pour voir.';
const PAS_AFFICHE = 'Pas affiché : il manque le robot ou une mélangeuse. Touche pour voir.';

const pasAffiche = t => /^(efficacite|conc_total_100)$/.test(t.id) ? PAS_AFFICHE_LAIT : PAS_AFFICHE;

/* ---------- calcul d'une tuile (fonction pure) ----------
   D = réponse de kpi.tuiles : {aujourdhui, jours: {iso: {s, v}}, il24h: {heure, v}} */
const MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const moisNom = mo => MOIS_LONG[+String(mo).slice(5, 7) - 1] || String(mo);
const moisDec = (mo, n) => { const a = +mo.slice(0, 4), m = +mo.slice(5, 7) - 1 + n, d = new Date(Date.UTC(a, m, 1)); return d.toISOString().slice(0, 7); };
function calcTuile(def, D) {
  if (def.mode === 'mois') return calcMois(def, D);
  const auj = D.aujourdhui, hier = dec(auj, -1), J = D.jours || {}, ration = TUILES_RATION.includes(def.id);
  const val = d => { const j = J[d]; const v = j && j.v ? j.v[def.id] : undefined; return typeof v === 'number' && isFinite(v) && (!ration || v > 0) ? v : null; };
  const est = d => !!def.estimable && !!J[d] && J[d].s === 'estimé';
  const t = {id: def.id, def, valeur: null, date: '', l1: '', v2: null, l2: '', moy7: null, n7: 0, somme7: 0, ecart: null, niveau: 'vide', fleche: '', estime: false, note: '', vieux: false};
  let fin;
  if (def.mode === 'trois') {
    /* moyenne des 3 derniers jours connus (jusqu'à hier), comparée aux 7 jours d'avant */
    const ds = Object.keys(J).filter(x => x <= hier && val(x) !== null).sort().slice(-3);
    if (ds.length >= 2) {
      t.valeur = ds.reduce((a, x) => a + val(x), 0) / ds.length; t.date = ds[ds.length - 1];
      t.l1 = 'Moy. ' + ds.length + ' derniers jours';
      t.vieux = ecartJ(t.date, auj) > 3;
      fin = ds[0];
    } else if (ds.length === 1) { t.valeur = val(ds[0]); t.date = ds[0]; t.l1 = frJ(ds[0]); fin = ds[0]; t.vieux = ecartJ(t.date, auj) > 3; }
    t.note = t.vieux ? 'dernières données du ' + frJ(t.date) : '';
    /* jours sans mélangeuse dans les 7 jours d'une des valeurs moyennées (colonne _ration_trous du serveur) : « estimé » */
    if (ration && ds.length) { t.trous = Math.max(0, ...ds.map(x => Number(J[x].v._ration_trous) || 0)); t.estime = t.trous > 0; }
    t.l7 = 'moy. 7 j d\'avant';
  } else if (def.mode === 'hier') {
    const d = Object.keys(J).filter(x => x <= hier && val(x) !== null).sort().pop();
    if (d) {
      t.valeur = val(d); t.date = d; t.estime = est(d); fin = d;
      const collecte = def.source === 'donnees' && /livr|^tb$|^tp$|^cellules$|ecart/.test(def.id);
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
    if (ref.length >= (def.mode === 'jour' ? 3 : 4)) t.moy7 = t.somme7 / ref.length;
  }
  if (t.valeur !== null && t.moy7 !== null && t.moy7 !== 0) t.ecart = (t.valeur - t.moy7) / Math.abs(t.moy7) * 100;
  if (t.ecart !== null) t.fleche = t.ecart > 1 ? '↑' : t.ecart < -1 ? '↓' : '→';
  if (ration && (t.valeur === null || t.vieux)) Object.assign(t, {masque: true, valeur: null, date: '', l1: '', moy7: null, ecart: null, fleche: '', note: '', vieux: false, estime: false, trous: 0});
  t.niveau = niveauDe(def, t);
  return t;
}
/* santé du mois : le dernier mois complet (couleur, repère), le mois en cours, le même mois l'an dernier, la moyenne 12 mois */
function calcMois(def, D) {
  const M = D.mois || {}, auj = D.aujourdhui, cour = auj.slice(0, 7), prec = moisDec(cour, -1);
  const val = mo => { const v = M[mo] && M[mo][def.id]; return typeof v === 'number' && isFinite(v) ? v : null; };
  const nb = mo => def.nb && M[mo] && typeof M[mo][def.nb] === 'number' ? M[mo][def.nb] : null;
  const t = {id: def.id, def, mois: true, valeur: val(prec), date: prec, l1: moisNom(prec), nb: nb(prec), v2: val(cour), l2: moisNom(cour) + ' (en cours)', nb2: nb(cour), l3: MOIS[+prec.slice(5, 7) - 1] + ' ' + (+prec.slice(0, 4) - 1),
    n1: val(moisDec(prec, -12)), moy7: null, ecart: null, niveau: 'vide', fleche: '', note: '', vieux: false};
  const ref = [];
  for (let k = 1; k <= 12; k++) { const v = val(moisDec(prec, -k)); if (v !== null) ref.push(v); }
  if (ref.length >= 6) t.moy12 = ref.reduce((a, b) => a + b, 0) / ref.length;
  t.moy7 = t.moy12 === undefined ? null : t.moy12;
  if (t.valeur !== null && t.moy7 !== null && t.moy7 !== 0) t.ecart = (t.valeur - t.moy7) / Math.abs(t.moy7) * 100;
  if (t.ecart !== null) t.fleche = t.ecart > 5 ? '↑' : t.ecart < -5 ? '↓' : '→';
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
function repere(d) {
  const s = d.seuil || {};
  if (s.type !== 'abs' || d.sens === 'info' || s.orange === null || s.orange === undefined) return '';
  return (d.sens === 'bas' ? 'au moins ' : 'moins de ') + nb(s.orange, d.dec) + (d.unite && /%/.test(d.unite) ? ' %' : d.unite ? ' ' + d.unite : '');
}
function tuileHtml(ctx, t) {
  const {esc} = ctx, d = t.def;
  const fl = t.fleche ? `<span class="kt-f" aria-hidden="true">${t.fleche}</span>` : '';
  const u = esc(unite(d)), uCourt = /^%/.test(unite(d)) ? '%' : u;
  const moyLbl = d.mode === 'trois' ? 'moy. 7 j d\'avant' : d.mode === 'mois' ? 'moy. 12 mois' : 'moy. 7 j';
  const moy = t.moy7 === null ? '' : d.id === 'ration_8h' ? `${Math.round(t.somme7)}/${t.n7} j` : `${valTexte(d, t.moy7)}${uCourt ? ' ' + uCourt : ''}`;
  const ec = t.ecart === null || d.id === 'ration_8h' ? '' : ` · ${t.ecart > 0 ? '+' : ''}${nb(t.ecart, Math.abs(t.ecart) < 10 ? 1 : 0)} %`;
  const etat = NIVEAU[t.niveau] ? `<span class="kt-n">${t.niveau === 'rouge' ? '⚠ ' : t.niveau === 'orange' ? '● ' : '✓ '}${NIVEAU[t.niveau]}</span>` : '';
  const cas = (n, titre) => n === null || n === undefined ? '' : ` · ${nb(n, 0)} ${esc(titre || d.nbTitre || 'cas')}`;
  let lignes = '';
  if (t.mois) {
    lignes = `${t.v2 !== null && t.v2 !== undefined ? `<span class="kt-l">${esc(t.l2)} : <b>${esc(valTexte(d, t.v2))}${uCourt ? ' ' + uCourt : ''}</b>${cas(t.nb2)}</span>` : ''}
      ${t.n1 !== null && t.n1 !== undefined ? `<span class="kt-l">${esc(t.l3)} : <b>${esc(valTexte(d, t.n1))}${uCourt ? ' ' + uCourt : ''}</b></span>` : ''}
      ${repere(d) ? `<span class="kt-l">repère : <b>${esc(repere(d))}</b></span>` : `<span class="kt-l">${moyLbl} : <b>${moy || '–'}</b>${esc(ec)}</span>`}`;
  } else {
    /* v0.5.9 (Kevin, 10/12) : sous le chiffre, « hier · 7 j » */
    const quand = String(t.l1 || '').split(' · ')[0].toLowerCase(), court = d.mode === 'trois' ? '7 j d\'avant' : '7 j';
    lignes = `${t.l2 ? `<span class="kt-l">${esc(t.l2)} : <b>${esc(valTexte(d, t.v2))}</b></span>` : ''}
      <span class="kt-l">${esc(quand || 'hier')} · ${court} : <b>${moy || '–'}</b>${esc(ec)}</span>`;
  }
  return `<button type="button" class="kt kt-${t.niveau}${t.mois ? ' kt-mois' : ''}" data-kpi="${esc(d.id)}" aria-label="${esc(d.titre)} : ${t.masque ? esc(pasAffiche(t)) : `${esc(t.l1)} ${esc(valTexte(d, t.valeur))} ${u}`}${NIVEAU[t.niveau] ? ', ' + NIVEAU[t.niveau] : ''}">
    <span class="kt-t">${esc(d.titre)}${!t.mois && u ? ` <span class="kt-u">(${u})</span>` : ''}</span>
    ${t.masque ? `<span class="kt-vide">${esc(pasAffiche(t))}</span>` : t.valeur === null
      ? `<span class="kt-vide">${d.id === 'ration_8h' ? 'pas encore (avant 8 h)' : t.mois ? 'pas de donnée pour ' + esc(t.l1) : 'pas encore de données'}</span>`
      : `${t.mois || t.estime ? `<span class="kt-l1">${t.mois ? esc(t.l1) : ''}${t.estime ? ' <span class="etiq">estimé</span>' : ''}${t.trous ? ` ${t.trous} jour${t.trous > 1 ? 's' : ''} sans mélangeuse` : ''}</span>` : ''}
         <span class="kt-v"><b>${esc(valTexte(d, t.valeur))}</b>${u && t.mois ? `<small>${u}</small>` : ''}${fl}</span>${t.mois && t.nb !== null && t.nb !== undefined ? `<span class="kt-l">${esc(String(nb(t.nb, 0)))} ${esc(d.nbTitre || 'cas')}</span>` : ''}`}
    ${t.masque ? '' : lignes}
    ${d.objectif !== undefined && d.objectif !== null ? `<span class="kt-l kt-obj" title="${esc(d.objectifSource || '')}">objectif : <b>${esc(valTexte(d, d.objectif))}${uCourt ? ' ' + uCourt : ''}</b></span>` : ''}
    ${etat}
    ${t.note && t.vieux ? `<span class="kt-note">${esc(t.note)}</span>` : ''}
  </button>`;
}
/* raccourcis vers les écrans, selon le profil (les tuiles des modules, avec leur état du moment) */
const RACCOURCIS = {direction: ['sante', 'melangeuse', 'refus', 'veaux', 'stocks'], vaches: ['sante', 'veaux'], melangeuse: ['melangeuse', 'refus', 'stocks'], robots: ['sante']};   // « Ma journée » est dans la barre du bas
let voirTout = false;
function blocHtml(ctx, titre, sous, T, vide) {
  const {esc} = ctx;
  if (!T.length) return vide ? `<h3 class="kpi-g">${esc(titre)}</h3><p class="mut kpi-rien">${esc(vide)}</p>` : '';
  return `<h3 class="kpi-g">${esc(titre)}${sous ? ` <small>${esc(sous)}</small>` : ''}</h3><div class="kpi-grille">${T.map(t => tuileHtml(ctx, t)).join('')}</div>`;
}
function vueTuiles(ctx) {
  const {esc} = ctx, T = calcTuiles(D);
  /* une tuile de la ration jamais calculée reste à sa place, avec la phrase : on ne la range pas « en attente » */
  const attend = t => t.def.attente && !TUILES_RATION.includes(t.id);
  const prets = T.filter(t => !attend(t)), enAttente = T.filter(attend);
  const alerte = t => t.niveau === 'rouge' || t.niveau === 'orange';
  const n = {rouge: prets.filter(t => t.niveau === 'rouge').length, orange: prets.filter(t => t.niveau === 'orange').length};
  const resume = n.rouge || n.orange
    ? `<div class="kpi-resume">${n.rouge ? `<span class="etiq rouge">${n.rouge} problème${n.rouge > 1 ? 's' : ''}</span>` : ''}${n.orange ? `<span class="etiq orange">${n.orange} à surveiller</span>` : ''}</div>`
    : (prets.some(t => t.niveau === 'vert') ? '<div class="kpi-resume"><span class="etiq vert">Tout est normal</span></div>' : '');
  /* 1. indicateurs d'Horizon et alertes : seulement orange ou rouges ; si tout est normal, rien (tout voir sur demande, en bas) */
  const al = prets.filter(t => t.def.bloc === 'alertes'), alV = al.filter(alerte).sort((a, b) => (a.niveau === 'rouge' ? 0 : 1) - (b.niveau === 'rouge' ? 0 : 1));
  const caches = al.length - alV.length, montres = voirTout ? al : alV;
  const bAl = montres.length ? blocHtml(ctx, voirTout ? 'Indicateurs Horizon et alertes' : 'À surveiller', voirTout ? 'tous' : 'seulement ce qui est orange ou rouge', montres) : '';
  const bVoir = caches ? `<p class="kpi-voir"><button type="button" class="btn petit" data-voirtout>${voirTout ? 'Cacher les indicateurs normaux' : 'Voir les ' + caches + ' indicateurs Horizon normaux'}</button></p>` : '';
  /* 2. lait, 3. ration (3 derniers jours), 4. santé du mois (par groupe) */
  const bLait = blocHtml(ctx, 'Lait', 'hier et moyenne 7 jours', prets.filter(t => t.def.bloc === 'lait'));
  const bRation = blocHtml(ctx, 'Ration', 'vaches laitières, moyenne des 3 derniers jours', prets.filter(t => t.def.bloc === 'ration'));
  const sante = prets.filter(t => t.def.bloc === 'sante');
  const groupes = [...new Set(sante.map(t => t.def.groupe))];
  const bSante = sante.length ? `<h3 class="kpi-g">Santé du mois <small>dernier mois complet, mois en cours, repère</small></h3>` +
    groupes.map(g => `<h4 class="kpi-sg">${esc(g)}</h4><div class="kpi-grille">${sante.filter(t => t.def.groupe === g).map(t => tuileHtml(ctx, t)).join('')}</div>`).join('') : '';
  const bRacc = `<div class="kpi-racc" data-racc></div>`;
  const att = enAttente.length ? `<details class="card kpi-attente"><summary><b>En attente de données (${enAttente.length})</b> <span class="mut">ces tuiles s'allumeront quand la donnée arrivera</span></summary>
    <ul>${enAttente.map(t => `<li><b>${esc(t.def.titre)}</b>${t.def.aide ? ` <span class="mut">– ${esc(t.def.aide)}</span>` : ''}</li>`).join('')}</ul></details>` : '';
  const rien = !prets.length ? '<p class="mut">Aucun indicateur pour l\'instant. Kevin choisit ceux que tu vois.</p>' : '';
  return `${resume}${bAl}${bRacc}${bLait}${bRation}${bSante}${bVoir}${rien}${att}${D.kevin ? vueEtat(ctx) : ''}`;
}
/* tuiles des écrans (raccourcis) : remplies après coup, chaque module donne son état */
async function remplirRaccourcis(el, ctx) {
  const z = el.querySelector('[data-racc]'); if (!z || !D) return;
  const S = window.ARVORIK && window.ARVORIK.socle, MODS = S && S.modules ? S.modules() : {};
  const l = [...new Set((D.profils || [D.profil]).flatMap(p => RACCOURCIS[p] || []))].filter(n => MODS[n] && ctx.voit(n));
  if (!l.length) return;
  const T = await Promise.all(l.map(async n => { let t = null; try { t = await ctx.tuileModule(n); } catch (e) { t = null; } return [n, t || {titre: MODS[n].titre || n}]; }));
  if (!z.isConnected) return;
  z.innerHTML = `<h3 class="kpi-g">Écrans</h3><div class="kpi-racc-l">${T.map(([n, t]) => {
    const etat = ['a_faire', 'ok', 'alerte'].includes(t.etat) ? t.etat : '';
    const pil = t.badge !== undefined && t.badge !== null && t.badge !== '' ? t.badge : etat === 'a_faire' ? 'À faire' : etat === 'ok' ? 'Fait' : '';
    return `<button type="button" class="tuile ${etat}" data-aller="${ctx.esc(n)}"><span class="ic">${MODS[n].icone || ''}</span><span class="tx"><b>${ctx.esc(t.titre || MODS[n].titre || n)}</b>${t.sous ? `<span>${ctx.esc(t.sous)}</span>` : ''}</span>${pil !== '' ? `<span class="pil">${ctx.esc(pil)}</span>` : ''}</button>`;
  }).join('')}</div>`;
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
  const t = calcTuile(def, D), S = SERIES[def.id], mois = def.mode === 'mois';
  if (mois && !PERIODES_MOIS.some(p => p[0] === periode)) periode = '12m';
  const chips = (mois ? PERIODES_MOIS : PERIODES).map(([k, l]) => `<button type="button" class="chip" data-periode="${k}" aria-pressed="${periode === k}">${l}</button>`).join('');
  let graphe = '<p class="mut">Chargement du graphique…</p>';
  if (S && S.erreur) graphe = `<div class="alert b">${esc(S.erreur)}</div>`;
  else if (S) graphe = mois ? grapheMoisHtml(ctx, def, S.points) : grapheHtml(ctx, def, S.points);
  const s = def.seuil || {};
  const seuilTxt = def.sens === 'info' ? 'pas de couleur (pour information)'
    : s.type === 'abs' ? `orange ${s.orange === null || s.orange === undefined ? '–' : 'à ' + nb(s.orange, def.dec)}, rouge ${s.rouge === null || s.rouge === undefined ? '–' : 'à ' + nb(s.rouge, def.dec)} ${esc(unite(def))}`
    : `orange à ${nb(s.orange, 0)} %, rouge à ${nb(s.rouge, 0)} % d'écart à la moyenne ${mois ? '12 mois' : '7 jours'} (${def.sens === 'haut' ? 'en hausse' : def.sens === 'bas' ? 'en baisse' : 'hausse ou baisse'})`;
  return `<div class="kpi-detail">
    <div class="kpi-dh">${tuileHtml(ctx, t).replace('<button type="button" class="kt', '<div class="kt kt-seule').replace(/<\/button>\s*$/, '</div>').split(' Touche pour voir.').join('')}</div>
    ${def.aide ? `<p class="mut">${esc(def.aide)}</p>` : ''}
    <div class="chips" role="group" aria-label="Période">${chips}</div>
    ${def.objectif !== undefined && def.objectif !== null ? `<p class="kpi-objtxt">Objectif : <b>${esc(valTexte(def, def.objectif))} ${esc(unite(def))}</b>${def.objectifSource ? ' (' + esc(def.objectifSource) + ')' : ''}${D.kevin ? ' · réglage « kpi.objectif_' + esc(def.id) + ' »' : ''}</p>` : ''}
    ${def.detail ? detailHtml(ctx, def) : ''}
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
/* santé du mois : une barre par mois (bleu), le mois en cours plus clair, le repère en trait tireté */
function grapheMoisHtml(ctx, def, tous) {
  const {esc} = ctx;
  if (!tous || !tous.length) return '<p class="mut">Pas encore de valeurs pour ce KPI.</p>';
  const cour = D.aujourdhui.slice(0, 7), debut = periode === 'tout' ? '2024-01' : moisDec(cour, -12);
  const P = tous.filter(p => p[0] >= debut && p[0] <= cour && typeof p[1] === 'number');
  if (!P.length) return '<p class="mut">Pas de valeur sur cette période.</p>';
  const W = Math.round(Math.max(300, Math.min(1100, ((EL && EL.getBoundingClientRect().width) || 380) - 12))), H = W < 520 ? 230 : 300, g = 46, dr = 14, h = 14, b = 30;
  const s = def.seuil || {}, rep = s.type === 'abs' && s.orange !== null && s.orange !== undefined ? s.orange : null;
  let mx = Math.max(...P.map(p => p[1]), rep === null ? 0 : rep * 1.15); if (!(mx > 0)) mx = 1; mx *= 1.08;
  const n = P.length, pas = (W - g - dr) / n, lb = Math.max(4, Math.min(38, pas - 2));
  const X = i => g + pas * i + (pas - lb) / 2, Y = v => h + (1 - v / mx) * (H - h - b);
  const ticksY = [0, 1, 2, 3].map(k => mx * k / 3), decY = mx < 3 ? Math.max(def.dec, 1) : 0;
  const tous12 = n <= 13, lbl = mo => MOIS[+mo.slice(5, 7) - 1] + (mo.slice(5, 7) === '01' || !tous12 ? ' ' + mo.slice(2, 4) : '');
  const montre = i => tous12 ? (n <= 7 || i % 2 === n % 2 || i === n - 1) : (+P[i][0].slice(5, 7) - 1) % 6 === 0;
  const u = unite(def), cas = p => p[3] === null || p[3] === undefined ? '' : ` · ${nb(p[3], 0)} ${def.nbTitre || 'cas'}`;
  const resume = `${n} mois · moyenne ${nb(P.reduce((a, p) => a + p[1], 0) / n, def.dec)} · max ${nb(Math.max(...P.map(p => p[1])), def.dec)} ${u}${rep !== null ? ' · repère ' + repere(def) : ''}`;
  return `<div class="kpi-graphe kpi-graphe-mois" data-mois="1">
    <div class="kg-leg"><span><i class="kg-b1"></i>${esc(def.titre)}</span>${P.some(p => p[0] === cour) ? '<span><i class="kg-b2"></i>Mois en cours</span>' : ''}${rep !== null ? `<span><i class="kg-s4"></i>Repère (${esc(repere(def))})</span>` : ''}</div>
    <div class="kg-boite">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(def.titre)}, par mois : ${esc(resume)}">
        ${ticksY.map(v => `<line x1="${g}" x2="${W - dr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="kg-grille"/><text x="${g - 6}" y="${(Y(v) + 4).toFixed(1)}" class="kg-ty">${esc(nb(v, decY))}</text>`).join('')}
        ${P.map((p, i) => `<path d="M${X(i).toFixed(1)} ${Y(0).toFixed(1)}V${(Y(p[1]) + Math.min(4, (Y(0) - Y(p[1])) / 2)).toFixed(1)}q0 -4 4 -4h${(lb - 8).toFixed(1)}q4 0 4 4V${Y(0).toFixed(1)}Z" class="${p[0] === cour ? 'kg-bar kg-bar-cours' : 'kg-bar'}"/>`).join('')}
        ${P.map((p, i) => montre(i) ? `<text x="${(X(i) + lb / 2).toFixed(1)}" y="${H - 8}" class="kg-tx" text-anchor="middle">${esc(lbl(p[0]))}</text>` : '').join('')}
        ${rep !== null ? `<line x1="${g}" x2="${W - dr}" y1="${Y(rep).toFixed(1)}" y2="${Y(rep).toFixed(1)}" class="kg-rep"/>` : ''}
        <line class="kg-curseur hide" y1="${h}" y2="${H - b}"/>
        <rect class="kg-zone" x="${g}" y="${h}" width="${W - g - dr}" height="${H - h - b}" fill="transparent"/>
      </svg>
      <div class="kg-info hide" role="status"></div>
    </div>
    <p class="mut kg-resume">${esc(resume)}</p>
    <script type="application/json" class="kg-donnees">${JSON.stringify({mois: 1, p: P, W, g, dr, pas, lb, dec: def.dec, unite: u, id: def.id, cour, nbTitre: def.nbTitre || 'cas'}).replace(/</g, '\\u003c')}</script>
    <details class="kg-table"><summary>Voir les valeurs (${n} mois)</summary>
      <table class="tableau"><thead><tr><th>Mois</th><th>Valeur</th><th>Cas</th></tr></thead><tbody>
      ${P.slice().reverse().map(p => `<tr><td>${esc(moisNom(p[0]))} ${p[0].slice(0, 4)}${p[0] === cour ? ' <span class="etiq">en cours</span>' : ''}</td><td>${esc(nb(p[1], def.dec))} ${esc(u)}</td><td>${p[3] === null || p[3] === undefined ? '–' : esc(nb(p[3], 0))}</td></tr>`).join('')}
      </tbody></table></details>
  </div>`;
}
/* curseur + bulle : survol à la souris, doigt sur le téléphone */
function brancherGraphe(el) {
  const G = el.querySelector('.kpi-graphe'); if (!G) return;
  const svg = G.querySelector('svg'), zone = G.querySelector('.kg-zone'), info = G.querySelector('.kg-info'), cur = G.querySelector('.kg-curseur');
  let K; try { K = JSON.parse(G.querySelector('.kg-donnees').textContent); } catch (e) { return; }
  const def = (D.defs || []).find(x => x.id === K.id) || {dec: K.dec, id: K.id};
  if (K.mois) {
    const montrerM = ev => {
      const r = svg.getBoundingClientRect(); if (!r.width) return;
      const xs = (ev.clientX - r.left) / r.width * K.W, i = Math.max(0, Math.min(K.p.length - 1, Math.floor((xs - K.g) / K.pas))), p = K.p[i];
      const x = K.g + K.pas * i + K.pas / 2;
      cur.setAttribute('x1', x); cur.setAttribute('x2', x); cur.classList.remove('hide');
      info.innerHTML = `<b>${moisNom(p[0])} ${p[0].slice(0, 4)}${p[0] === K.cour ? ' (en cours)' : ''}</b><span>${nb(p[1], K.dec)} ${K.unite}</span>${p[3] === null || p[3] === undefined ? '' : `<span>${nb(p[3], 0)} ${K.nbTitre}</span>`}`;
      info.classList.remove('hide');
      const px = x / K.W * r.width, w = info.offsetWidth || 150;
      info.style.left = Math.max(0, Math.min(r.width - w, px - w / 2)) + 'px';
    };
    zone.addEventListener('pointermove', montrerM); zone.addEventListener('pointerdown', montrerM);
    zone.addEventListener('pointerleave', () => { cur.classList.add('hide'); info.classList.add('hide'); });
    return;
  }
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
  const {esc} = ctx, R = D.reglages || {seuils: {}, profils: {}}, P = R.profils || {};
  const pv = new Set(P.vaches || R.salaries || []), pm = new Set(P.melangeuse || []), pr = new Set(P.robots || []);
  const ligne = d => {
    const s = (R.seuils || {})[d.id] || {}, df = d.seuilDefaut || d.seuil || {};
    const champ = k => d.sens === 'info' ? '' : `<label class="kr-c"><span>${k === 'orange' ? 'Orange' : 'Rouge'}</span><input type="number" step="any" min="0" inputmode="decimal" data-s="${esc(d.id)}" data-k="${k}" value="${s[k] === undefined || s[k] === null ? '' : esc(String(s[k]))}" placeholder="${df[k] === null || df[k] === undefined ? '–' : esc(String(df[k]))}"></label>`;
    const quoi = d.sens === 'info' ? 'pour information, pas de couleur'
      : (df.type === 'abs' ? 'valeur' + (d.mode === 'mois' ? ' du mois' : '') + ' (' + esc(unite(d) || 'nombre') + ')' : '% d\'écart à la moyenne ' + (d.mode === 'mois' ? '12 mois' : '7 jours')) + (d.sens === 'haut' ? ', en hausse' : d.sens === 'bas' ? ', en baisse' : '');
    return `<div class="kr-l"><div class="kr-t"><b>${esc(d.titre)}</b><small>${quoi}</small></div>${champ('orange')}${champ('rouge')}
      <div class="kr-p"><label><input type="checkbox" data-pv="${esc(d.id)}"${pv.has(d.id) ? ' checked' : ''}><span>Vaches</span></label><label><input type="checkbox" data-pm="${esc(d.id)}"${pm.has(d.id) ? ' checked' : ''}><span>Mélangeuse</span></label><label><input type="checkbox" data-pr="${esc(d.id)}"${pr.has(d.id) ? ' checked' : ''}><span>Robots</span></label></div></div>`;
  };
  const blocs = Object.keys(BLOCS).filter(k => (D.defs || []).some(d => d.bloc === k));
  const PN = {vaches: 'Vaches', melangeuse: 'Mélangeuse', robots: 'Robots'};
  const pers = (R.personnes || []).length ? `<h3 class="kpi-g">Profil de chaque salarié</h3><p class="mut">Kevin et les responsables voient tout. Un salarié peut avoir plusieurs profils : il voit tout ce qu'ils cochent.</p>
    ${R.personnes.map(x => `<div class="kr-l kr-pers"><div class="kr-t"><b>${esc(x.prenom)}</b><small>${x.role === 'chauffeur' ? 'chauffeur' : 'salarié'}</small></div>
      <div class="kr-p">${Object.keys(PN).map(k => `<label><input type="checkbox" data-pers="${esc(x.prenom)}" data-prof="${k}"${(x.profils || []).includes(k) ? ' checked' : ''}><span>${PN[k]}</span></label>`).join('')}</div></div>`).join('')}` : '';
  return `<div class="card"><p>Seuils de couleur de chaque tuile (vide = valeur par défaut, en gris). <b>Kevin et Xavier voient tout.</b> Coche ce que voient les salariés <b>aux vaches</b>, <b>à la mélangeuse</b> et <b>aux robots</b>.</p>
    ${pers}
    ${blocs.map(k => `<h3 class="kpi-g">${esc(BLOCS[k])}</h3>${D.defs.filter(d => d.bloc === k).map(ligne).join('')}`).join('')}
    <div class="btns kr-btns"><button class="btn p" type="button" data-enregistrer>Enregistrer</button><button class="btn" type="button" data-defaut>Seuils par défaut</button><button class="btn" type="button" data-retour>Annuler</button></div>
  </div>`;
}

/* ---------- dessin ---------- */
function dessiner() {
  const el = EL, ctx = CTX; if (!el) return;
  const {esc} = ctx;
  if (attente) { el.innerHTML = '<h2>Accueil Arvorik</h2>' + ctx.carteMajServeur('les tuiles des KPI arriveront avec la mise à jour du serveur (v0.5.5).'); return; }
  let corps = '<p class="mut">Chargement…</p>';
  if (D) corps = vue === 'detail' ? vueDetail(ctx) : vue === 'regler' ? vueRegler(ctx) : vueTuiles(ctx);
  const titre = vue === 'regler' ? 'Paramètres des tuiles' : 'Accueil Arvorik';
  const nav = vue !== 'tuiles' ? '<button class="btn petit" type="button" data-retour>‹ Toutes les tuiles</button>' : '';
  el.innerHTML = `<h2>${titre}</h2>
    <p class="mut kpi-sous">${nav}${D && vue === 'tuiles' ? `KPI de la ferme · mis à jour ${esc(D.maj || '–')}` : ''}${vue === 'tuiles' ? ' <button class="btn petit" type="button" data-actualiser>Actualiser</button>' : ''}</p>
    <div class="kpi-msg" role="status">${erreur ? `<div class="alert b">${esc(erreur)}</div>` : ''}</div>${corps}`;
  if (vue === 'detail') brancherGraphe(el);
  if (vue === 'tuiles' && D) remplirRaccourcis(el, ctx);
}
async function charger() {
  try { D = await CTX.api('kpi.tuiles', {}); attente = false; erreur = ''; }
  catch (e) { if (CTX.actionAbsente(e)) attente = true; else erreur = e.message; }
  dessiner();
}
async function ouvrirSerie(id) {
  const def = D && (D.defs || []).find(x => x.id === id);
  ouvert = id; vue = 'detail'; periode = def && def.mode === 'mois' ? '12m' : '30j'; dessiner(); scrollTo(0, 0);
  /* v0.5.6b : la liste derrière le chiffre (vaches, robots, jours) et des pistes, en même temps que le graphique */
  const det = def && def.detail && !DETAILS[id] ? CTX.api('kpi.detail', {id}).then(r => { DETAILS[id] = r || {vide: true}; }).catch(e => { DETAILS[id] = {erreur: CTX.actionAbsente && CTX.actionAbsente(e) ? 'Détail bientôt disponible (mise à jour de la base).' : e.message}; }).then(() => { if (vue === 'detail' && ouvert === id) dessiner(); }) : null;
  if (!SERIES[id]) {
    try { SERIES[id] = await CTX.api('kpi.serie', {id}); }
    catch (e) { SERIES[id] = {erreur: e.message}; }
    if (vue === 'detail' && ouvert === id) dessiner();
  }
  if (det) await det;
}
const DETAILS = {};
function detailHtml(ctx, def) {
  const {esc} = ctx, X = DETAILS[def.id];
  if (!X) return '<div class="kpi-det"><p class="mut">Chargement du détail…</p></div>';
  if (X.erreur) return `<div class="kpi-det"><div class="alert b">${esc(X.erreur)}</div></div>`;
  if (X.vide) return `<div class="kpi-det"><p class="mut">${esc(X.note || 'Pas de détail.')}</p></div>`;
  const cols = X.colonnes || [];
  return `<div class="kpi-det">
    <h3>${esc(X.titre || 'Détail')}</h3>${X.resume ? `<p class="mut">${esc(X.resume)}</p>` : ''}
    ${(X.pistes || []).length ? `<div class="kpi-pistes"><b>Pistes</b><ul>${X.pistes.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
    ${(X.lignes || []).length ? `<div class="kpi-detl">${X.lignes.map(l => `<div class="kpi-dl">${l.map((v, i) => v === '' || v === null || v === undefined ? '' : `<span${i === 0 ? ' class="kpi-d0"' : ''}>${cols[i] && i > 0 ? '<small>' + esc(cols[i]) + ' </small>' : ''}${esc(String(v))}</span>`).join('')}</div>`).join('')}</div>` : '<p class="mut">Rien à montrer.</p>'}
    ${X.source ? `<p class="mut">Source : ${esc(X.source)}</p>` : ''}</div>`;
}

/* le graphique suit la largeur de l'écran (téléphone tourné, fenêtre du PC) */
let attenteTaille = null;
if (typeof addEventListener === 'function') addEventListener('resize', () => { clearTimeout(attenteTaille); attenteTaille = setTimeout(() => { if (vue === 'detail' && EL && EL.isConnected && D) dessiner(); }, 250); });

/* ---------- démo : séries INVENTÉES (aucune vraie donnée), calées sur aujourd'hui ---------- */
let DEMO_R = null;
function demoAlea(n) { let s = n; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function demoTable(auj) {
  const r = demoAlea(42), T = {}, debut = '2024-01-01', reel = dec(auj, -21), hier = dec(auj, -1);
  for (let d = debut; d <= auj; d = dec(d, 1)) {
    const k = ecartJ(debut, d), saison = Math.sin(k / 58), v = {}, x = (b, a) => b + (r() - .5) * a;
    if (d < auj) {
      const vaches = Math.round(196 + 14 * Math.sin(k / 120) + r() * 4), lv = 36.5 + 2.2 * saison + (r() - .5) * 1.4;
      v.vaches = vaches; v.lait_vache = lv; v.lait_l = vaches * lv;
      v.egout_l = 35 + 22 * r() + (d === hier ? 70 : 0); v.veaux_l = 210 + 60 * r();
      v.egout_lv = v.egout_l / vaches; v.veaux_lv = v.veaux_l / vaches; v.egout_pct = v.egout_l / v.lait_l * 100; v.veaux_pct = v.veaux_l / v.lait_l * 100;
      v.traites_vache = 2.9 + .25 * r(); v.refus_vache = 1.3 + .4 * r(); v.echecs = Math.round(38 + 18 * r()); v.vitesse = 2.55 + .2 * r();
      v.conc_100 = 12 + 1.2 * r() + (d === hier ? 1.4 : 0);
      v.mg = x(3.97, .12); v.mp = x(3.48, .08); v.ratio_mgmp = v.mg / v.mp; v.l7_prod = v.lait_l * 1.03 * (v.mg + v.mp) / 7; if (v.vaches) v.l7_vache = v.l7_prod / v.vaches;   // v0.5.9
      v.box_min = x(7.2, .5); v.libre_pct = x(12, 4); v.cellules_robot = Math.round(x(175, 30)); v.reste_conc = x(2.5, 1);
      v.rumination = Math.round(x(560, 25) - (d === hier ? 40 : 0)); v.ingestion = Math.round(x(277, 18));
      v.robot_echecs_max = Math.round(2 + r() * 3); v.conc_robot_ecart = x(8, 5); v.temps_mort_s = x(12.6, .6); v.temps_mort_max_s = x(14.2, 1.2) + (d === hier ? 5 : 0);
      v.ms_vache = x(24.6, .9); v.efficacite = lv * 1.03 * (v.mg + v.mp) / 7 / v.ms_vache; v.conc_total_vache = x(7.6, .5); v.conc_total_100 = v.conc_total_vache / (lv * 1.03) * 100;
    }
    if (d >= dec(auj, -60)) {
      v.refus_vl = Math.round(120 + 160 * r()); if (d === auj) v.refus_vl = 310;
      v.ration_8h = r() > .12 ? 1 : 0; if (d === auj) v.ration_8h = 1;
      v.alertes_rouges = Math.floor(r() * 2.2); v.alertes_oranges = Math.floor(2 + r() * 5); v.sante_revoir = Math.floor(3 + r() * 6);
      v.velages_7j = Math.floor(4 + r() * 6); v.stocks_bas = Math.floor(r() * 1.6); v.alertes_robots = r() > .7 ? 1 : 0;
      if (d === auj) { v.alertes_rouges = 1; v.sante_revoir = 6; v.stocks_bas = 0; }
    }
    T[d] = {s: d < reel ? 'estimé' : 'réel', v};
  }
  return T;
}
/* santé du mois, inventée : vêlages, cas, % (le dernier mois complet a une mammite de trop, pour voir l'orange) */
function demoMois(auj) {
  const r = demoAlea(7), M = {}, cour = auj.slice(0, 7), prec = moisDec(cour, -1), part = +auj.slice(8, 10) / 30;
  for (let mo = '2024-01'; mo <= cour; mo = moisDec(mo, 1)) {
    const f = mo === cour ? part : 1, vaches = Math.round(200 + r() * 12), velages = Math.max(1, Math.round((15 + r() * 8) * f));
    const cas = (p, base) => Math.max(0, Math.round(base * p * (0.4 + r() * 1.2) * f));
    const o = {vaches, velages};
    o.mammites = cas(.015, vaches) + (mo === prec ? 3 : 0); o.mammites_pct = o.mammites / vaches * 100; o.mammites_recidives = Math.min(o.mammites, cas(.004, vaches));
    ['metrites:.08', 'non_delivrances:.06', 'fievres_lait:.02', 'cetoses:.03', 'caillettes:.01'].forEach(z => { const [k, p] = z.split(':'); o[k] = cas(+p, velages); o[k + '_pct'] = o[k] / velages * 100; });
    o.mort_nes = cas(.04, velages); o.mort_nes_pct = o.mort_nes / velages * 100; o.veaux_vivants = velages - o.mort_nes;
    ['veaux_morts:.035', 'veaux_diarrhees:.08', 'veaux_respiratoires:.06'].forEach(z => { const [k, p] = z.split(':'); o[k] = cas(+p, o.veaux_vivants); o[k + '_pct'] = o.veaux_vivants ? o[k] / o.veaux_vivants * 100 : 0; });
    o.boiteries = cas(.025, vaches); o.boiteries_pct = o.boiteries / vaches * 100;
    o.cellules_300_pct = 11 + r() * 6; o.nouvelles_infections_pct = 3 + r() * 3;
    o.vaches_mortes = r() > .75 ? 1 : 0; o.reformes_precoces = Math.floor(r() * 2.4 * f); o.avortements = r() > .8 ? 1 : 0;
    o.ab_traitements = cas(.08, vaches); o.ab_vaches = o.ab_traitements; o.ab_vaches_pct = o.ab_vaches / vaches * 100;
    o.lait_jete_l = Math.round((1300 + r() * 600) * f);
    M[mo] = o;
  }
  return M;
}
const DEMO_DEFS = [
  ["lait_l","alertes","Lait produit (robots)","Lait","L/j",0,"bas","hier","pct",5,10,"synthese",0,"Lait total des robots (Horizon, kg ÷ densité)."],
  ["vaches","lait","Vaches traites","Lait","vaches",0,"bas","hier","pct",3,6,"synthese",1,"Vaches avec au moins une traite réussie dans la journée."],
  ["l7_vache","lait","Lait 7 % / vache","Lait","L/j",1,"bas","hier","pct",5,10,"donnees",0,"Lait produit par les robots ramené à 7 % (MG % + MP %), par vache traite et par jour."],
  ["livre_l","lait","Lait livré","Lait","L",0,"bas","hier","pct",5,10,"donnees",0,"Lait livré à la laiterie, par collecte (Infolabo), sans le ramener à 7 %."],
  ["lait_vache","alertes","Lait par vache traite","Lait","L/vache",1,"bas","hier","pct",5,10,"synthese",1,""],
  ["egout_l","alertes","Lait à l'égout","Lait","L/j",0,"haut","hier","pct",25,50,"synthese",1,"Destination « Égout » des robots."],
  ["egout_lv","lait","Égout / vache","Lait","L",2,"haut","hier","pct",25,50,"synthese",1,""],
  ["egout_pct","lait","Égout","Lait","%",2,"haut","hier","pct",25,50,"synthese",1,""],
  ["veaux_l","alertes","Lait aux veaux","Lait","L/j",0,"haut","hier","pct",25,50,"synthese",1,"M4Use + tank à lait 2 + canne à lait veau."],
  ["veaux_lv","lait","Veaux / vache","Lait","L",2,"haut","hier","pct",25,50,"synthese",1,""],
  ["veaux_pct","lait","Veaux","Lait","%",2,"haut","hier","pct",25,50,"synthese",1,""],
  ["l7_prod","alertes","Lait 7 % produit","Lait","L/j",0,"bas","hier","pct",5,10,"donnees",0,"Lait des robots × (MG % + MP %) ÷ 7, taux des robots du jour."],
  ["l7_livre","masque","Lait 7 % livré","Lait","L",0,"bas","hier","pct",5,10,"donnees",0,"Lait livré × (TB + TP en g/kg) ÷ 70, par collecte (Infolabo)."],
  ["ecart_l7","alertes","Écart 7 % produit − livré","Lait","L",0,"info","hier","abs",null,null,"donnees",0,"Par collecte : lait 7 % produit depuis la collecte précédente − lait 7 % livré."],
  ["ecart_pct","alertes","Écart produit − livré","Lait","%",1,"haut","hier","abs",2,4,"donnees",0,"Écart en % du lait 7 % produit."],
  ["tb","alertes","TB (laiterie)","Lait","g/kg",1,"bas","hier","pct",3,6,"donnees",0,""],
  ["tp","alertes","TP (laiterie)","Lait","g/kg",1,"bas","hier","pct",3,6,"donnees",0,""],
  ["cellules","alertes","Cellules (laiterie)","Lait","000/mL",0,"haut","hier","abs",250,400,"donnees",0,""],
  ["traites_vache","alertes","Traites par vache","Traite","/vache/j",2,"bas","hier","pct",5,10,"traites",0,""],
  ["refus_vache","alertes","Refus par vache","Traite","/vache/j",2,"deux","hier","pct",20,40,"traites",0,"Visites « Intervalle traite mini non écoulé »."],
  ["echecs","alertes","Échecs de traite","Traite","/j",0,"haut","hier","pct",25,50,"traites",0,"Connexion ratée, temps mort, annulée, arrêt robot, autre."],
  ["vitesse","alertes","Vitesse de traite","Traite","kg/min",2,"bas","hier","pct",5,10,"traites",0,""],
  ["mg","alertes","MG robots","Traite","%",2,"bas","hier","pct",3,6,"donnees",0,""],
  ["mp","alertes","MP robots","Traite","%",2,"bas","hier","pct",3,6,"donnees",0,""],
  ["ratio_mgmp","alertes","Ratio MG/MP","Traite","",2,"deux","hier","pct",4,8,"donnees",0,""],
  ["box_min","alertes","Durée box par visite","Traite","min",1,"haut","hier","pct",5,10,"donnees",0,""],
  ["libre_pct","alertes","Temps libre des robots","Traite","%",0,"bas","hier","pct",15,30,"donnees",0,""],
  ["separees","alertes","Vaches séparées","Traite","vaches",0,"haut","hier","pct",30,60,"donnees",0,""],
  ["cellules_robot","alertes","Cellules (robots)","Traite","000/mL",0,"haut","hier","abs",200,300,"donnees",0,"Comptage cellulaire moyen du troupeau donné par les robots (Horizon)."],
  ["robot_echecs_max","alertes","Échecs au robot le plus touché","Robots","/j",0,"haut","hier","abs",8,15,"traites",0,"Échecs de traite du robot qui en a eu le plus hier (connexion ratée, temps mort, annulée, arrêt). Un robot qui décroche des autres = robot à vérifier."],
  ["conc_robot_ecart","alertes","Écart de concentré entre robots","Robots","%",0,"haut","hier","abs",20,30,"traites",0,"Concentré pour 100 kg de lait du robot le plus éloigné de la moyenne des 4 robots : un distributeur ou un capteur d'aliment qui se dérègle."],
  ["temps_mort_s","alertes","Temps mort de traite (moyen)","Robots","s",0,"haut","hier","pct",15,30,"traites",0,"Temps moyen pour poser un gobelet, par quartier et par traite réussie."],
  ["temps_mort_max_s","alertes","Temps mort au pire quartier","Robots","s",0,"haut","hier","pct",20,40,"traites",0,"Robot et quartier où la pose du gobelet prend le plus de temps : le même quartier qui traîne = gobelet, bras ou caméra à vérifier."],
  ["alertes_robots","alertes","Alertes des robots","Robots","",0,"haut","jour","abs",1,3,"releve",0,"Rappels d'Horizon sur les robots (manchons, brosses, silos…), relevés par le passage santé."],
  ["ms_vache","ration","MS distribuée / vache","Alimentation","kg",1,"deux","trois","pct",5,10,"ration",0,"Mélange distribué sur 7 jours ÷ vaches de ces jours, + concentré du robot. Les refus ne sont pas retirés."],
  ["efficacite","ration","Efficacité","Alimentation","kg lait / kg MS",2,"bas","trois","pct",5,10,"ration",0,"Lait corrigé à 7 % (kg) ÷ MS distribuée. Pas affichée s'il manque le robot, la MG ou la MP."],
  ["conc_total_vache","ration","Concentré / vache","Alimentation","kg",1,"haut","trois","pct",10,20,"ration",0,"Tous les concentrés, minéraux et additifs du mélange, plus le robot (kg brut)."],
  ["conc_total_100","ration","Concentré total pour 100 kg de lait","Alimentation","kg",1,"haut","trois","pct",10,20,"ration",0,"Concentré total (mélange + robot, kg brut) ÷ lait produit en kg × 100. Lait en kg = litres des robots × 1,03."],
  ["conc_100","alertes","Concentré pour 100 kg de lait","Alimentation","kg",1,"haut","hier","pct",5,10,"traites",0,"Concentré mangé au robot ÷ lait trait × 100."],
  ["reste_conc","alertes","Reste de concentrés","Alimentation","%",1,"haut","hier","pct",20,40,"donnees",0,""],
  ["rumination","ration","Rumination","Alimentation","min",0,"bas","trois","pct",5,10,"donnees",0,""],
  ["ingestion","ration","Ingestion","Alimentation","min",0,"bas","trois","pct",5,10,"donnees",0,""],
  ["refus_vl","alertes","Refus du matin (vaches laitières)","Alimentation","kg",0,"deux","jour","pct",30,60,"appli",0,"Premier refus du jour saisi dans l'écran Refus."],
  ["ration_8h","masque","Ration validée avant 8 h","Alimentation","oui/non",0,"bas","jour","abs",null,0,"appli",0,""],
  ["alertes_rouges","alertes","Alertes rouges","Santé et alertes","",0,"haut","jour","abs",1,3,"releve",0,"Toutes les alertes rouges en cours (« Ma journée » de Kevin)."],
  ["alertes_oranges","alertes","Alertes orange","Santé et alertes","",0,"haut","jour","abs",5,10,"releve",0,""],
  ["sante_revoir","alertes","Vaches à revoir (santé)","Santé et alertes","vaches",0,"haut","jour","pct",25,50,"releve",0,"Contrôles, suivis et traitements à saisir dans Horizon."],
  ["velages_7j","alertes","Vêlages attendus (7 j)","Santé et alertes","",0,"info","jour","abs",null,null,"releve",0,""],
  ["stocks_bas","alertes","Alertes de stock","Stocks","",0,"haut","jour","abs",1,3,"releve",0,""],
  ["mammites_pct","sante","Mammites cliniques","Vaches","% des vaches",1,"haut","mois","abs",2,3,"mammites","cas","Cas du mois (un même épisode compté une fois sur 14 jours) ÷ vaches traites. Repère : moins de 2 % par mois."],
  ["metrites_pct","sante","Métrites","Vaches","% des vêlages",1,"haut","mois","abs",10,15,"metrites","cas","Métrites et endométrites ÷ vêlages du mois. Repère : moins de 10 %."],
  ["non_delivrances_pct","sante","Non-délivrances","Vaches","% des vêlages",1,"haut","mois","abs",8,12,"non_delivrances","cas","Repère : moins de 8 % des vêlages."],
  ["fievres_lait_pct","sante","Fièvres de lait","Vaches","% des vêlages",1,"haut","mois","abs",3,6,"fievres_lait","cas","Hypocalcémies cliniques. Repère : moins de 3 % des vêlages."],
  ["cetoses_pct","sante","Cétoses","Vaches","% des vêlages",1,"haut","mois","abs",5,10,"cetoses","cas","Cétoses cliniques saisies. Repère : moins de 5 % des vêlages."],
  ["caillettes_pct","sante","Déplacements de caillette","Vaches","% des vêlages",1,"haut","mois","abs",2,4,"caillettes","cas","Repère : moins de 2 % des vêlages."],
  ["cellules_300_pct","sante","Vaches à plus de 300 000 cellules","Vaches","% des vaches",1,"haut","mois","abs",15,20,"","cas","Moyenne du mois de chaque vache (indications des robots)."],
  ["nouvelles_infections_pct","sante","Nouvelles infections (cellules)","Vaches","% des vaches saines",1,"haut","mois","abs",5,8,"","cas","Vaches sous 300 000 le mois d'avant qui passent au-dessus de 500 000. Repère : 5 %."],
  ["mammites_recidives","sante","Mammites récidivantes","Vaches","vaches",0,"haut","mois","abs",2,4,"","cas","Vaches qui refont une mammite moins de 90 jours après la précédente (au même quartier quand Horizon le dit) : souvent un problème de traite ou de robot."],
  ["boiteries_pct","sante","Boiteries soignées","Vaches","% des vaches",1,"haut","mois","abs",3,5,"boiteries","cas","Boiteries, phlegmons et lésions du pied saisis dans Horizon."],
  ["vaches_mortes","sante","Vaches mortes","Vaches","vaches",0,"haut","mois","abs",1,2,"","cas",""],
  ["reformes_precoces","sante","Réformes avant 60 j de lactation","Vaches","vaches",0,"haut","mois","abs",2,4,"","cas","Vaches sorties dans les 60 premiers jours de lactation (réformes subies)."],
  ["avortements","sante","Avortements","Veaux et vêlages","",0,"haut","mois","abs",1,3,"","cas",""],
  ["mort_nes_pct","sante","Veaux morts à la naissance","Veaux et vêlages","% des vêlages",1,"haut","mois","abs",5,8,"mort_nes","cas","Nés morts (dont faute d'aide au vêlage). Les avortons sont comptés à part (avortements)."],
  ["veaux_morts_pct","sante","Mortalité des veaux nés vivants (0-2 mois)","Veaux et vêlages","% des nés vivants",1,"haut","mois","abs",5,8,"veaux_morts","cas","Veaux nés vivants morts avant 2 mois ÷ (vêlages − mort-nés). Repère : moins de 5 %. Horizon ne suit pas toujours les veaux mâles : à compléter avec l'EDE."],
  ["veaux_diarrhees_pct","sante","Diarrhées des veaux","Veaux et vêlages","% des nés vivants",1,"haut","mois","abs",10,20,"veaux_diarrhees","cas","Diarrhées et coccidioses des veaux de moins de 6 mois."],
  ["veaux_respiratoires_pct","sante","Maladies respiratoires des veaux","Veaux et vêlages","% des nés vivants",1,"haut","mois","abs",10,20,"veaux_respiratoires","cas",""],
  ["ab_vaches_pct","sante","Vaches traitées aux antibiotiques","Traitements","% des vaches",1,"haut","mois","abs",10,15,"ab_traitements","traitements","Antibiotiques et tubes en lactation (hors tarissement), saisis dans Horizon."],
  ["lait_jete_l","sante","Lait jeté à l'égout","Traitements","L",0,"haut","mois","pct",25,50,"","cas","Égout du mois (traitements, colostrum), d'après la synthèse des traites."]
].map(x => x[7] === 'mois'
  ? {id: x[0], bloc: x[1], titre: x[2], groupe: x[3], unite: x[4], dec: x[5], sens: x[6], mode: 'mois', seuil: {type: x[8], orange: x[9], rouge: x[10]}, seuilDefaut: {type: x[8], orange: x[9], rouge: x[10]}, nb: x[11], nbTitre: x[12], aide: x[13]}
  : {id: x[0], bloc: x[1], titre: x[2], groupe: x[3], unite: x[4], dec: x[5], sens: x[6], mode: x[7], seuil: {type: x[8], orange: x[9], rouge: x[10]}, seuilDefaut: {type: x[8], orange: x[9], rouge: x[10]}, source: x[11], estimable: !!x[12], aide: x[13]});
const DEMO_PROFILS = {"vaches":["vaches","egout_lv","egout_pct","veaux_l","veaux_lv","veaux_pct","alertes_rouges","sante_revoir","mammites_pct","metrites_pct","non_delivrances_pct","fievres_lait_pct","cetoses_pct","cellules_300_pct","boiteries_pct","mort_nes_pct","veaux_morts_pct","veaux_diarrhees_pct","veaux_respiratoires_pct","ab_vaches_pct","lait_jete_l"],"melangeuse":["ms_vache","conc_total_vache","rumination","ingestion","refus_vl","ration_8h","stocks_bas"],"robots":["traites_vache","refus_vache","echecs","robot_echecs_max","vitesse","temps_mort_s","temps_mort_max_s","box_min","libre_pct","conc_100","conc_robot_ecart","reste_conc","cellules_robot","alertes_robots","mammites_pct","mammites_recidives","cellules_300_pct","nouvelles_infections_pct"]};
const DEMO_PERSONNES = {"Alexis":["melangeuse","robots"]};
/* en démo comme pour de vrai : les données de la laiterie (Infolabo) arrivent plus tard */
const DEMO_ATTENTE = ['livre_l', 'l7_livre', 'ecart_l7', 'ecart_pct', 'tb', 'tp', 'cellules', 'separees'];
function demoEtat(ctx) {
  if (!DEMO_R) DEMO_R = {seuils: {}, profils: JSON.parse(JSON.stringify(DEMO_PROFILS)), personnes: JSON.parse(JSON.stringify(DEMO_PERSONNES)), table: demoTable(ctx.aujourdhui), mois: demoMois(ctx.aujourdhui)};
  return DEMO_R;
}
function demoProfils(u, R) {
  if (u.role === 'kevin' || u.responsable) return ['direction'];
  const P = (R && R.personnes) || DEMO_PERSONNES, k = Object.keys(P).find(x => x.toLowerCase() === String(u.prenom || '').toLowerCase());
  return k && P[k].length ? P[k].slice() : [u.role === 'chauffeur' ? 'melangeuse' : 'vaches'];
}
function demoProfil(u, R) { return demoProfils(u, R)[0]; }
function demoIds(R, u) { const P = demoProfils(u, R); return P[0] === 'direction' ? DEMO_DEFS.map(x => x.id) : [...new Set(P.flatMap(p => R.profils[p] || []))]; }
const DEMO_EQUIPE = [['Alexis', 'salarie'], ['Elise', 'salarie'], ['Kerian', 'salarie'], ['Matteo', 'chauffeur']];
/* v0.5.6b : objectifs et détails de démo (valeurs FICTIVES) */
const DEMO_OBJ = {ms_vache: [26.8, 'ration de base à 100 % + concentré robot'], conc_total_vache: [12, 'ration de base à 100 % + concentré robot'], conc_total_100: [25, 'repère : 250 g de concentré par kg de lait'], efficacite: [1.5, 'repère : 1,5 kg de lait par kg de MS']};
const DEMO_DETAILS = {
  alertes_robots: {titre: 'Alertes des robots', source: 'passage santé (démo)', colonnes: ['Alerte', 'Robot', 'Vache'], lignes: [['Manchons à changer', '101', ''], ['Silo 2 presque vide', '103', '']], pistes: ['Manchons à changer : regarde le compteur de traites des manchons dans Horizon, change les 4 en même temps.']},
  echecs: {titre: 'Échecs de traite (démo)', source: 'export des traites (démo)', colonnes: ['Vache', 'Échecs', 'Type', 'Robot', 'Heures'], lignes: [['1234', 3, 'Connexion ratée ×3', 'robot 102', '04:10 09:55 15:20'], ['5678', 1, 'Temps mort', 'robot 101', '12:02']], resume: 'robot 102 : 3 · robot 101 : 1', pistes: ['1 vache(s) avec 2 échecs ou plus (1234) : regarde ses trayons.']},
  ms_vache: {titre: 'Mélange distribué aux VL, jour par jour (démo)', source: 'démo', colonnes: ['Jour', 'kg brut/VL', 'kg MS/VL', '% de la ration', 'Vaches'], lignes: [['06/12', 56.6, 22.8, '102 %', '100 vaches'], ['05/12', 40.7, 16.4, '74 %', '100 vaches']], pistes: ['Jours bas : 05/12 (74 %). Une mélangeuse n\'est peut-être pas notée.']},
  mammites_recidives: {titre: 'Vaches qui refont une mammite (moins de 90 jours)', source: 'démo', colonnes: ['Mois', 'Vache', 'Date', 'Mammite d\'avant', 'Maladie'], lignes: [['12/2026', '4521', '03/12/2026', '20/10/2026', 'Mammite AG']], pistes: []}
};
DEMO_DETAILS.robot_echecs_max = DEMO_DETAILS.echecs; DEMO_DETAILS.conc_total_vache = DEMO_DETAILS.conc_total_100 = DEMO_DETAILS.efficacite = DEMO_DETAILS.ms_vache;
function demoTuiles(d, ctx) {
  const R = demoEtat(ctx), u = ctx.utilisateur, kev = u.role === 'kevin', auj = ctx.aujourdhui, ids = demoIds(R, u);
  const defs = DEMO_DEFS.filter(x => ids.includes(x.id)).map(x => {
    const s = R.seuils[x.id] || {}, y = JSON.parse(JSON.stringify(x));
    ['orange', 'rouge'].forEach(k => { if (s[k] !== undefined) y.seuil[k] = s[k]; });
    y.attente = DEMO_ATTENTE.includes(x.id);
    if (DEMO_OBJ[x.id]) { y.objectif = DEMO_OBJ[x.id][0]; y.objectifSource = DEMO_OBJ[x.id][1]; }
    if (DEMO_DETAILS[x.id] || DEMO_OBJ[x.id]) y.detail = true;
    return y;
  });
  const jours = {};
  for (let k = -16; k <= 0; k++) { const j = dec(auj, k), t = R.table[j]; if (t) { const v = {}; ids.forEach(i => { if (t.v[i] !== undefined) v[i] = t.v[i]; }); jours[j] = {s: t.s, v}; } }
  const h = R.table[dec(auj, -1)].v, il = {};
  ['alertes_rouges', 'alertes_oranges', 'sante_revoir', 'velages_7j', 'stocks_bas'].forEach(i => { if (ids.includes(i)) il[i] = h[i]; });
  const okM = new Set(['vaches', 'velages', 'veaux_vivants', 'ab_vaches']); defs.filter(x => x.mode === 'mois').forEach(x => { okM.add(x.id); if (x.nb) okM.add(x.nb); });
  const mois = {}; Object.keys(R.mois).forEach(mo => { const o = {}; Object.keys(R.mois[mo]).forEach(k => { if (okM.has(k)) o[k] = R.mois[mo][k]; }); mois[mo] = o; });
  const out = {aujourdhui: auj, maj: frJ(auj) + ' 07:10', releve: frJ(auj) + ' 07:00', defs, jours, mois, il24h: {heure: dec(auj, -1) + ' 07', v: il}, kevin: kev, profil: demoProfil(u, R), profils: demoProfils(u, R)};
  if (kev) {
    out.reglages = {seuils: JSON.parse(JSON.stringify(R.seuils)), salaries: R.profils.vaches.slice(), profils: JSON.parse(JSON.stringify(R.profils)),
      personnes: DEMO_EQUIPE.map(([prenom, role]) => ({prenom, role, profils: demoProfils({prenom, role}, R)}))};
    out.etat = {synthese: {quand: frJ(auj) + ' 06:40', jours: 1071, dernier: dec(auj, -1), premierReel: dec(auj, -21)},
      traites: {quand: frJ(auj) + ' 05:30', fichier: auj + ' – Liste des dernières traites (Horizon) – v1.csv', jours: 7},
      donnees: {quand: frJ(auj) + ' 05:40', fichier: auj + ' – KPI données Horizon (PC) – v1.json', source: 'horizon-pc', jours: 400, format: 'arvorik-kpi-1'},
      donneesDossier: true, donneesNom: 'KPI – données', infolabo: null, infolaboDossier: true, releveNotes: [], veilleInstallee: true};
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
    profil_vaches: {defaut: DEMO_PROFILS.vaches.join(' ; '), titre: 'Accueil Arvorik : KPI vus par les salariés aux vaches (réglés depuis « Paramètres des tuiles »)'},
    profil_melangeuse: {defaut: DEMO_PROFILS.melangeuse.join(' ; '), titre: 'Accueil Arvorik : KPI vus par les salariés à la mélangeuse (réglés depuis « Paramètres des tuiles »)'},
    profil_robots: {defaut: DEMO_PROFILS.robots.join(' ; '), titre: 'Accueil Arvorik : KPI vus par les salariés aux robots (réglés depuis « Paramètres des tuiles »)'},
    profils_personnes: {defaut: JSON.stringify(DEMO_PERSONNES), titre: 'Accueil Arvorik : profils de chaque salarié (réglés depuis « Paramètres des tuiles »)'},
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
      if (b.dataset.voirtout !== undefined) { voirTout = !voirTout; dessiner(); return; }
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
        const seuils = {}, profils = {vaches: [], melangeuse: [], robots: []}, personnes = {};
        el.querySelectorAll('input[data-s]').forEach(i => { if (i.value !== '') (seuils[i.dataset.s] = seuils[i.dataset.s] || {})[i.dataset.k] = Number(i.value.replace(',', '.')); });
        el.querySelectorAll('input[data-pv]').forEach(i => { if (i.checked) profils.vaches.push(i.dataset.pv); });
        el.querySelectorAll('input[data-pm]').forEach(i => { if (i.checked) profils.melangeuse.push(i.dataset.pm); });
        el.querySelectorAll('input[data-pr]').forEach(i => { if (i.checked) profils.robots.push(i.dataset.pr); });
        el.querySelectorAll('input[data-pers]').forEach(i => { const l = personnes[i.dataset.pers] = personnes[i.dataset.pers] || []; if (i.checked) l.push(i.dataset.prof); });
        b.disabled = true;
        try { D = await ctx.api('kpi.regler', {seuils, profils, personnes}); vue = 'tuiles'; erreur = ''; dessiner(); ctx.bandeau('Paramètres des tuiles enregistrés.', 'o'); }
        catch (x) { b.disabled = false; erreur = x.message; const z = el.querySelector('.kpi-msg'); if (z) z.innerHTML = `<div class="alert b">${ctx.esc(x.message)}</div>`; }
      }
    });
    await charger();
    if (vue === 'detail' && ouvert) ouvrirSerie(ouvert);
  },
  demo: {
    tuiles: demoTuiles,
    serie: (d, ctx) => {
      const R = demoEtat(ctx), id = String(d.id || '');
      if (!demoIds(R, ctx.utilisateur).includes(id)) throw new Error('Ce KPI n\'est pas dans ta liste. Demande à Kevin.');
      const def = DEMO_DEFS.find(x => x.id === id); if (!def) throw new Error('KPI inconnu : ' + id);
      if (def.mode === 'mois') return {id, mois: true, points: Object.keys(R.mois).sort().filter(mo => typeof R.mois[mo][id] === 'number').map(mo => [mo, R.mois[mo][id], 0, def.nb ? R.mois[mo][def.nb] : null])};
      return {id, points: Object.keys(R.table).sort().filter(j => typeof R.table[j].v[id] === 'number').map(j => [j, R.table[j].v[id], def.estimable && R.table[j].s === 'estimé' ? 1 : 0])};
    },
    regler: (d, ctx) => {
      if (ctx.utilisateur.role !== 'kevin') throw new Error('Réservé à Kevin.');
      const R = demoEtat(ctx);
      Object.keys(d.seuils || {}).forEach(id => { const def = DEMO_DEFS.find(x => x.id === id), s = d.seuils[id]; if (def && def.seuil.type === 'pct' && s.orange !== undefined && s.rouge !== undefined && s.orange > s.rouge) throw new Error(def.titre + ' : le seuil orange doit être plus petit que le rouge.'); });
      if (d.seuils) R.seuils = JSON.parse(JSON.stringify(d.seuils));
      if (d.salaries && !d.profils) R.profils.vaches = d.salaries.slice();
      if (d.profils) ['vaches', 'melangeuse', 'robots'].forEach(k => { if (Array.isArray(d.profils[k])) R.profils[k] = d.profils[k].slice(); });
      if (d.personnes) Object.keys(d.personnes).forEach(n => {
        const e = DEMO_EQUIPE.find(x => x[0].toLowerCase() === n.toLowerCase()); if (!e) throw new Error('Personne inconnue : ' + n);
        Object.keys(R.personnes).forEach(x => { if (x.toLowerCase() === n.toLowerCase()) delete R.personnes[x]; });
        R.personnes[e[0]] = (d.personnes[n] || []).filter(p => ['vaches', 'melangeuse', 'robots'].includes(p));
      });
      return demoTuiles({}, ctx);
    },
    actualiser: (d, ctx) => { if (ctx.utilisateur.role !== 'kevin') throw new Error('Réservé à Kevin.'); return {...demoTuiles(d, ctx), relu: {changes: ['démo'], lignes: 0}}; },
    detail: (d, ctx) => { const R = demoEtat(ctx), id = String(d.id || ''); if (!demoIds(R, ctx.utilisateur).includes(id)) throw new Error('Ce KPI n\'est pas dans ta liste.'); return JSON.parse(JSON.stringify(DEMO_DETAILS[id] || {vide: true, note: 'Pas de détail pour cet indicateur.'})); }
  },
  /* pour les tests (fonctions pures) */
  _calc: {calcTuile, calcTuiles, calcMois, niveauDe, moyenne7, dec, moisDec},
  _demo: {DEMO_DEFS, DEMO_PROFILS, DEMO_PERSONNES}
};
})();
