/* LA PRÉPA PAR BOX (v0.6.8, écran 14) – Ferme d'Arvorik.
   Ce n'est pas un module du menu : c'est un bloc de la page « Avant la mélangeuse » (modules/melangeuse.js), qui l'affiche par
   A.prepaBox.rendre(el, ctx, plan). Mode d'emploi, contrat et données : docs/prepa.md.
   - La prépa = le box 3 seulement. Box 2 : ration de Maguelo, jamais de ZeoBooster.
   - Les chiffres par vache viennent de Kevin (REGLES ; le serveur a les mêmes et les redonne). La matière sèche est celle de la ration du jour.
   - Un chiffre qui manque (vaches, matière sèche, poids d'un sac) s'affiche « à remplir » : rien n'est deviné.
   - Kevin et le responsable changent le nombre de vaches ; Kevin seul le ZeoBooster. Le serveur vérifie aussi. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
const REGLES = {kgMs: 10, paille: 2, zeo: 1.6, jours: 2};
const CLE = 'arvorik_prepa_v1';
const A_REMPLIR = '<b class="ppb-ar">à remplir</b>';
let CTX = null, PLAN = null, EL = null;
let S = {R: null, qui: '', n: {}, zeo: null, msg: null, attente: false, occupe: false, vieux: false, panne: ''};

/* ---------- petits outils ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const n1 = x => (Math.round(x * 10) / 10).toLocaleString('fr-FR');
const s = (n, mot) => n + ' ' + mot + (n > 1 ? 's' : '');
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const jj = iso => String(iso || '').slice(8, 10) + '/' + String(iso || '').slice(5, 7);
const jourTxt = iso => JOURS[new Date(iso + 'T12:00:00').getDay()] + ' ' + jj(iso);
const nombre = t => { const x = String(t ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(x) ? Number(x) : null; };
const entier = t => { const x = nombre(t); return x !== null && x % 1 === 0 && x <= 200 ? x : null; };
const util = () => (CTX && CTX.utilisateur) || {};
const estKevin = () => util().role === 'kevin';
const peutVaches = () => estKevin() || !!util().responsable;

/* ---------- le calcul (le même que mel_vlPrepa_ et prepa_pourPlan_ sur le serveur) ---------- */
/* matière sèche de la ration du jour, en part (0,4 = 40 %) ; null si la ration ou UNE matière sèche manque */
function msRation(base) {
  let b = 0, m = 0; if ((base || []).some(a => Number(a.kgBrut) > 0 && !(Number(a.ms) > 0))) return null;
  (base || []).forEach(a => { const k = Number(a.kgBrut) || 0; b += k; m += k * (Number(a.ms) || 0) / 100; });
  return b > 0 && m > 0 ? m / b : null;
}
/* n vaches → kilos pour toute la prépa ; vl = null si la matière sèche manque */
function calculer(n, ms, zeo, R) {
  R = R || REGLES; const z = zeo === null || zeo === undefined ? R.zeo : zeo, a1 = x => Math.round(x * 10) / 10;
  return {vl: ms ? Math.round(n * (R.kgMs / ms) * R.jours) : null, paille: a1(n * R.paille * R.jours), zeo: a1(n * z * R.jours), jours: R.jours};
}

/* ---------- ce que le téléphone garde : les dernières cartes reçues (écran lisible sans réseau) ---------- */
const garder = () => { try { localStorage.setItem(CLE, JSON.stringify({qui: S.qui, R: S.R})); } catch (e) {} };
function reprendre() {
  const q = util().prenom || ''; if (S.qui === q && S.R) return;
  S = {R: null, qui: q, n: {}, zeo: null, msg: null, attente: false, occupe: false, vieux: false, panne: ''};
  try { const x = JSON.parse(localStorage.getItem(CLE) || 'null'); if (x && x.qui === q && x.R && x.R.cartes) S.R = x.R; } catch (e) {}
}
const carte = b => ((S.R && S.R.cartes) || []).find(c => c.box === b) || null;
/* le nombre à l'écran : celui qu'on est en train de changer, sinon celui de la base ; null = à remplir */
const nEcran = b => b in S.n ? entier(S.n[b]) : (carte(b) || {}).vaches ?? null;
const change = b => b in S.n && entier(S.n[b]) !== ((carte(b) || {}).vaches ?? null);

/* ---------- les cartes ---------- */
/* où en est la prépa : jour = 1 le jour où elle est faite, 2 le lendemain… ; 0 = une prépa est à faire */
const ecart = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const auJour = () => CTX.aujourdhui || S.R.date;
function jourPrepa(d, auj) { const k = d ? ecart(d.date, auj) + 1 : 0; return k >= 1 && k <= d.jours ? k : 0; }
/* compté il y a une prépa entière (2 jours) ou plus : à recompter */
const vieux = (c, auj, R) => c.vaches !== null && !!c.vuLe && ecart(c.vuLe, auj) >= R.jours;
const note = (n, t) => `<p class="ppb-n ${n}">${t}</p>`;
const ligne = (a, sous, b) => `<div class="ppb-l"><span>${a}${sous ? `<small>${sous}</small>` : ''}</span><span class="ppb-v">${b}</span></div>`;
const vuTxt = c => c.vaches === null || c.vaches === undefined ? '' : `vu le ${jj(c.vuLe)}${c.vuPar ? ' · ' + esc(c.vuPar) : ''}`;
const horizonTxt = c => c.horizon && c.box !== 'velage' ? note('gris', `Horizon dit ${s(Number(c.horizon.vaches) || 0, 'vache')} (${jj(c.horizon.date)}).`) : '';
function compteur(c) {
  const v = c.box in S.n ? S.n[c.box] : c.vaches ?? '';
  if (!peutVaches()) return `<div class="ppb-nb"><b>${v === '' ? A_REMPLIR : s(Number(v), 'vache')}</b></div>`;
  return `<div class="ppb-pm"><button type="button" data-ppb="moins" data-box="${c.box}" aria-label="${c.nom} : une vache de moins">−</button>
      <label><input inputmode="numeric" autocomplete="off" maxlength="3" data-n="${c.box}" value="${esc(v)}" placeholder="à remplir" aria-label="${c.nom} : nombre de vaches"><span>vaches</span></label>
      <button type="button" data-ppb="plus" data-box="${c.box}" aria-label="${c.nom} : une vache de plus">+</button></div>`;
}
/* même nombre qu'avant : le bouton sert à dire « je les ai recomptées aujourd'hui » */
function bouton(c) {
  if (!peutVaches()) return '';
  const n = nEcran(c.box);
  const pareil = n !== null && !change(c.box);
  return `<button type="button" class="${pareil ? 'ppb-re' : 'ppb-ok'}" data-ppb="garder" data-box="${c.box}" ${n === null || S.occupe ? 'disabled' : ''}>${n === null ? 'Dis combien de vaches' : pareil ? `Recompté : toujours ${s(n, 'vache')}` : `Enregistrer : ${s(n, 'vache')} au ${c.nom.toLowerCase()}`}</button>`;
}
/* « 0,8 sac » ; poids du sac pas rempli dans les stocks : on le dit, on ne devine pas */
const sacsTxt = kg => { const p = Number((S.R || {}).sacZeoKg) || 0; return p > 0 ? `${n1(kg / p)} sac${kg / p >= 2 ? 's' : ''} de ${n1(p)} kg` : 'poids d\'un sac : à remplir dans les stocks'; };
function lignesHtml() {
  const c = carte('3'), R = S.R.regles || REGLES, z = c.zeo.kg, n = nEcran('3');
  const d = S.R.derniere, titre = `<p class="ppb-t">${jourPrepa(d, auJour()) ? 'Prochaine prépa : ' + jourTxt(d.jusqua) : 'Prépa à faire aujourd\'hui'}</p>`;
  if (n === null) return ['Ration des vaches', 'Paille', 'ZeoBooster'].map(x => ligne(x, '', A_REMPLIR)).join('');
  const k = calculer(n, msRation(((PLAN || {}).vl || {}).base), z, R);
  if (n === 0) return `<p class="ppb-t">Box vide : pas de prépa.</p>`;
  return titre + ligne('Ration des vaches à garder', `${n1(R.kgMs)} kg de MS par vache et par jour`, k.vl === null ? A_REMPLIR + '<small>matière sèche pas connue</small>' : `<b data-k="vl">${n1(k.vl)} kg</b>`)
    + ligne('Paille', `${n1(R.paille)} kg par vache et par jour`, `<b data-k="paille">${n1(k.paille)} kg</b>`)
    + ligne('ZeoBooster', z > 0 ? `${n1(z)} kg par vache et par jour` : 'arrêté', z > 0 ? `<b data-k="zeo">${n1(k.zeo)} kg</b><small>${sacsTxt(k.zeo)}</small>` : '<b data-k="zeo">0 kg</b>')
    + `<p class="ppb-j">Pour ${s(R.jours, 'jour')}${change('3') ? ' · <b>pas encore enregistré</b>' : ''}</p>`;
}
function derniereHtml(c) {
  const d = S.R.derniere; if (!d) return note('gris', 'Dernière prépa : aucune notée dans l\'appli.');
  const auj = auJour(), fini = d.jusqua <= auj, k = jourPrepa(d, auj), plus = d.vaches && c.vaches !== null && c.vaches > d.vaches;
  return note(fini || plus ? 'orange' : 'gris', `Dernière prépa : ${jourTxt(d.date)}${d.vaches ? ', pour ' + s(d.vaches, 'vache') : ''}, ${s(d.jours, 'jour')}.<br>`
    + (d.jusqua < auj ? `<b>Finie depuis le ${jourTxt(d.jusqua)}.</b>` : fini ? '<b>Elle finit aujourd\'hui : à refaire.</b>' : `<b>Jour ${k} sur ${d.jours} : ${k === 1 ? 'la prépa est faite' : 'rien à garder, rien à ajouter aujourd\'hui'}.</b> Ça tient jusqu'à ${jourTxt(d.jusqua)}.`)
    + (plus && !fini ? ` Il y a maintenant ${s(c.vaches, 'vache')} : elle finira plus tôt.` : ''));
}
/* le plan du serveur ne suit pas la carte (serveur ou plan pas à jour), ou une autre tournée porte déjà la prépa */
function alertesPlan(c) {
  if (!PLAN || !((PLAN.vl || {}).prepa)) return '';
  const p = PLAN.vl.prepa, autre = (PLAN.tournees || []).find(t => !/^VL/.test(String(t.id)) && ((t.lots || []).includes('PREPA') || (t.lignes || []).some(l => l.lot === 'PREPA')));
  return (p.box !== 3 || Number(p.vaches) !== (c.vaches || 0) ? note('orange', `Le plan de la mélangeuse compte ${s(Number(p.vaches) || 0, 'vache')} en prépa, ${c.vaches === null ? 'mais le box 3 n\'est pas rempli' : 'pas ' + c.vaches}. Touche « Actualiser » avant de préparer.`) : '')
    + (autre ? note('orange', `« ${esc(autre.court || autre.titre || autre.id)} » compte aussi quelque chose pour la prépa. Ne donne pas deux fois : demande à Kevin.`) : '');
}
function zeoHtml(c) {
  const z = c.zeo, auj = auJour(), etat = z.kg > 0 ? '' : note(!z.revoir || z.revoir <= auj ? 'orange' : 'gris', `ZeoBooster arrêté${z.depuis ? ' depuis le ' + jj(z.depuis) : ''} · à revoir le ${z.revoir ? jj(z.revoir) : '?'}`);
  if (!estKevin() || c.vaches === null) return etat;
  const f = S.zeo;
  if (!f) return etat + `<div class="ppb-2"><button type="button" data-ppb="zdose">${z.kg > 0 ? 'Changer la dose de ZeoBooster' : 'Reprendre le ZeoBooster'}</button><button type="button" data-ppb="zarret">${z.kg > 0 ? 'Arrêter le ZeoBooster' : 'Changer les dates'}</button></div>`;
  return etat + `<div class="ppb-z">${f.arret ? `<label>Arrêté depuis le<input type="date" data-z="depuis" max="${auj}" value="${esc(f.depuis)}"></label><label>À revoir le<input type="date" data-z="revoir" value="${esc(f.revoir)}"></label>`
    : `<label>ZeoBooster : kg par vache et par jour<input inputmode="decimal" autocomplete="off" data-z="kg" value="${esc(f.kg)}"></label>`}
    <div class="ppb-2"><button type="button" data-ppb="znon">Annuler</button><button type="button" class="ppb-ok" data-ppb="zgarder" ${S.occupe ? 'disabled' : ''}>Enregistrer</button></div></div>`;
}
function box3Html(c) {
  const tient = jourPrepa(S.R.derniere, auJour()) > 0;   // jour 1 faite ou jour 2 : c'est dit en premier, avant les kilos de la prochaine
  return `${S.R.vide ? note('orange', `<b>Nombre de vaches pas rempli : l'appli ne garde rien pour le box 3.</b> ${peutVaches() ? 'Tape-le avant de charger (0 si le box est vide).' : 'Appelle Kevin ou Xavier avant de charger.'}`) : ''}
    ${vieux(c, auJour(), S.R.regles || REGLES) ? note('orange', `Compté il y a ${ecart(c.vuLe, auJour())} jours. ${peutVaches() ? 'Recompte' : 'Demande à Kevin ou Xavier de recompter'} avant la prochaine prépa.`) : ''}${compteur(c)}${horizonTxt(c)}${tient ? derniereHtml(c) : ''}<div data-lignes>${lignesHtml()}</div>
    ${note('gris', 'Après la distribution aux vaches : ajoute la paille' + (c.zeo.kg > 0 ? ' et le ZeoBooster' : '') + ' dans la mélangeuse, mélange, puis distribue au box 3.')}
    ${tient ? '' : derniereHtml(c)}${alertesPlan(c)}<div data-ok>${bouton(c)}</div>${zeoHtml(c)}`;
}
const box2Html = c => `${compteur(c)}${horizonTxt(c)}${ligne('Ration de Maguelo', 'pas de ZeoBooster', '')}${note('gris', 'Pas compté dans la prépa.')}<div data-ok>${bouton(c)}</div>`;
const velageHtml = c => `<div class="ppb-nb"><b>${s(Number(c.vaches) || 0, 'vache')}</b></div>${ligne('Ration', '', A_REMPLIR)}${note('gris', 'Pas compté dans la prépa.')}`;

function dessiner() {
  if (!EL) return;
  const m = (S.msg ? note(S.msg.n, esc(S.msg.t)) : '') + (S.attente && !(S.msg && S.msg.n === 'orange') ? note('orange', 'Un changement attend le réseau sur ce téléphone.') : '');
  if (S.vieux) { EL.innerHTML = `<h3>Prépa vêlage</h3>${CTX.carteMajServeur ? CTX.carteMajServeur('la mélangeuse marche comme avant.') : note('orange', 'Le serveur n\'est pas encore à jour.')}${m}`; return; }
  if (!S.R) { EL.innerHTML = `<h3>Prépa vêlage</h3>${S.panne ? note('orange', esc(S.panne)) + '<div class="ppb-2"><button type="button" data-ppb="relire">Réessayer</button></div>' : '<p>Je cherche…</p>'}${m}`; return; }
  EL.innerHTML = `<h3>Prépa vêlage</h3>${m}${S.panne ? note('gris', esc(S.panne)) : ''}` + S.R.cartes.map(c => `<section class="ppb-c" data-carte="${esc(c.box)}">
    <div class="ppb-h"><h4>${esc(c.nom)}</h4><span>${vuTxt(c)}</span></div>${c.box === '3' ? box3Html(c) : c.box === '2' ? box2Html(c) : velageHtml(c)}</section>`).join('');
}
/* pendant qu'on tape : seuls les kilos et le bouton changent, le clavier reste ouvert */
function majCarte(b) {
  const z = EL.querySelector(`[data-carte="${b}"]`), c = carte(b); if (!z || !c) return;
  z.querySelector('[data-ok]').innerHTML = bouton(c);
  if (b === '3') z.querySelector('[data-lignes]').innerHTML = lignesHtml();
}

/* ---------- lire et enregistrer ---------- */
const appeler = d => CTX.demo ? Promise.resolve(demo(d)) : CTX.api('prepa.box', d);
const poser = R => { if (R && R.cartes) { S.R = {date: R.date, cartes: R.cartes, vide: R.vide, regles: R.regles, sacZeoKg: R.sacZeoKg, derniere: R.derniere}; S.vieux = false; S.panne = ''; garder(); } };
async function lire() {
  try { poser(await appeler({})); }
  catch (e) {
    if (CTX.actionAbsente && CTX.actionAbsente(e)) S.vieux = true;
    else S.panne = S.R ? 'Pas relu : ce sont les derniers chiffres connus.' : e.message || String(e);
  }
  try { S.attente = CTX.saisiesGardees ? (await CTX.saisiesGardees()).some(x => x.action === 'prepa.box') : false; } catch (e) { S.attente = false; }
}
async function envoyer(d, fait) {
  if (S.occupe) return; S.occupe = true; S.msg = null; dessiner();
  try {
    const r = await appeler(Object.assign({_ecriture: true}, d));
    delete S.n[d.box]; S.zeo = d.zeo === undefined ? S.zeo : null;
    if (r && r.enAttente) { S.attente = true; S.msg = {n: 'orange', t: fait + ' : gardé sur ce téléphone, partira au retour du réseau. En attendant, le plan garde l\'ancien chiffre.'}; }
    else { poser(r); S.msg = {n: 'vert', t: fait + ' : enregistré.'}; if (d.box === '3') await relirePlan(); }
  } catch (e) {
    if (CTX.actionAbsente && CTX.actionAbsente(e)) S.vieux = true;
    S.msg = {n: 'rouge', t: 'Pas enregistré : ' + (e.message || e)};
  }
  S.occupe = false; dessiner();
}
/* la part gardée pour la prépa change : le plan est redemandé, puis la page est refaite avec lui */
async function relirePlan() {
  if (CTX.demo || !A.melPont || typeof A.melPont.poserPlan !== 'function') return;
  try {
    const P = await CTX.api('melangeuse.plan', {_frais: Date.now()}); if (!P || !P.tournees) throw new Error('plan pas relu');
    PLAN = P; A.melPont.poserPlan(P); S.occupe = false;
    const o = document.querySelector('.mg-onglets [data-o="avant"][aria-selected="true"]'); if (o && EL && EL.isConnected) o.click();
  } catch (e) { S.msg = {n: 'orange', t: 'Enregistré, mais le plan n\'a pas pu être relu : touche « Actualiser » avant de préparer la mélangeuse.'}; }
}
const ACTIONS = {
  moins: b => { const n = nEcran(b); S.n[b] = Math.max(0, (n ?? 1) - 1); dessiner(); },
  plus: b => { const n = nEcran(b); S.n[b] = Math.min(200, (n ?? 0) + 1); dessiner(); },
  garder: b => { const n = nEcran(b); if (n !== null) envoyer({box: b, vaches: n}, carte(b).nom + ', ' + s(n, 'vache')); },
  zdose: () => { const k = carte('3').zeo.kg; S.zeo = {arret: false, kg: n1(k > 0 ? k : (S.R.regles || REGLES).zeo)}; dessiner(); },
  zarret: () => { const z = carte('3').zeo; S.zeo = {arret: true, depuis: z.kg > 0 ? CTX.aujourdhui || '' : z.depuis, revoir: z.kg > 0 ? '' : z.revoir}; dessiner(); },
  znon: () => { S.zeo = null; dessiner(); },
  zgarder: () => {
    const f = S.zeo; if (!f) return;
    if (f.arret) return envoyer({box: '3', zeo: 0, depuis: f.depuis, revoir: f.revoir}, 'ZeoBooster arrêté');
    const k = nombre(f.kg); if (!(k > 0)) { S.msg = {n: 'orange', t: 'ZeoBooster : tape un nombre, par exemple 1,6. Pour 0, touche « Annuler », puis « Arrêter le ZeoBooster ».'}; return dessiner(); }
    envoyer({box: '3', zeo: k}, 'ZeoBooster, ' + n1(k) + ' kg par vache et par jour');
  },
  relire: async () => { S.panne = ''; dessiner(); await lire(); dessiner(); }
};
function brancher(el) {
  el.addEventListener('click', e => { const b = e.target.closest('[data-ppb]'); if (b && !b.disabled && !S.occupe) { S.msg = null; ACTIONS[b.dataset.ppb](b.dataset.box); } });
  el.addEventListener('input', e => {
    const x = e.target;
    if (x.dataset.n) { S.n[x.dataset.n] = x.value.trim(); x.classList.toggle('ko', x.value.trim() !== '' && entier(x.value) === null); majCarte(x.dataset.n); }
    else if (x.dataset.z && S.zeo) S.zeo[x.dataset.z] = x.value;
  });
}
/* rendre(zone, ctx, plan) : plan = celui que l'écran Mélangeuse a déjà (matière sèche de la ration du jour) */
function rendre(zone, ctx, plan) {
  CTX = ctx; PLAN = plan || null; reprendre();
  const el = document.createElement('div'); el.className = 'ppb'; zone.replaceChildren(el); EL = el;
  brancher(el); dessiner();
  /* la réponse arrive pendant qu'on tape : le champ garde la main, l'écran se refait à la prochaine touche */
  return lire().then(() => { if (EL === el && !S.occupe && !(document.activeElement && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) dessiner(); });
}
/* ligne lisible dans « Saisies en attente » */
const decrire = (a, d) => a !== 'prepa.box' ? '' : `Prépa, box ${d.box}` + (d.vaches !== undefined ? ' · ' + s(Number(d.vaches), 'vache') : '') + (d.zeo !== undefined ? ' · ZeoBooster ' + (Number(d.zeo) > 0 ? n1(Number(d.zeo)) + ' kg' : 'arrêté') : '');

/* ---------- démo : rien n'est rempli au départ ; ne change pas le plan de démo ---------- */
const DM = {v: {2: null, 3: null}, zeo: {kg: REGLES.zeo, depuis: '', revoir: '', par: ''}};
function demo(d) {
  const auj = CTX.aujourdhui;
  if (d.box) { if (d.vaches !== undefined) DM.v[d.box] = d.vaches; if (d.zeo !== undefined) DM.zeo = {kg: d.zeo, depuis: d.depuis || auj, revoir: d.revoir || '', par: util().prenom}; }
  const c = (b, nom, ration) => ({box: b, nom, ration, vaches: DM.v[b], vuLe: DM.v[b] === null ? '' : auj, vuPar: DM.v[b] === null ? '' : util().prenom, horizon: null});
  return {date: auj, cartes: [c('2', 'Box 2', 'maguelo'), Object.assign(c('3', 'Box 3', 'vl'), {zeo: Object.assign({}, DM.zeo)})], vide: DM.v[3] === null, regles: REGLES, sacZeoKg: null, derniere: null};
}

A.prepaBox = {rendre, decrire, _test: {REGLES, msRation, calculer, jourPrepa}};
})();
