/* LA PRÉPA PAR BOX (écran « Prépa vêlage ») – Ferme d'Arvorik.
   Deux entrées : le module « Prépa box 3 » (A.modules.prepa) et le bloc court de la page « Avant la mélangeuse » : nombre de vaches de chaque
   box, sa date, sa source, à corriger là si besoin (A.prepaBox.rendre(el, ctx, plan, true), appelé par modules/melangeuse.js).
   - Chaque box a un mode daté (Kevin) : pris sur la mélangeuse des vaches, ration de Maguelo, arrêté. Box 2 : jamais de prépa.
   - La recette vient du serveur, le calcul du moteur (ARVORIK.calculs.moteur). Aucune recette écrite ici.
   - Un chiffre ou un mode qui manque s'affiche « à remplir » : rien n'est deviné.
   - Tout le monde corrige le nombre de vaches et dit « C'est donné » ; Kevin et le responsable la durée ; Kevin seul le mode et le ZeoBooster.
     Le serveur vérifie aussi. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
const DUREES = [0.5, 1, 1.5, 2], JOURS_DEFAUT = 2;
const CLE = 'arvorik_prepa_v2', CLE_DONNE = 'arvorik_prepa_donne';
const A_REMPLIR = '<b class="ppb-ar">à remplir</b>';
const MODES = {vl: 'Prise sur la mélangeuse des vaches', maguelo: 'Ration de Maguelo', arret: 'Arrêtée'};
let CTX = null, PLAN = null, EL = null, COURT = false;
const vide = q => ({R: null, qui: q, le: '', n: {}, j: null, encore: false, sorti: '', zeo: null, m: null, msg: null, attente: false, occupe: false, vieux: false, panne: ''});
let S = vide('');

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
const peutDuree = () => estKevin() || !!util().responsable;

const d2 = x => String(x).padStart(2, '0');
const hm = () => { const d = new Date(); return d2(d.getHours()) + ':' + d2(d.getMinutes()); };
const jourMois = iso => { const d = new Date(iso + 'T12:00:00'); return (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + d.toLocaleDateString('fr-FR', {month: 'long'}); };
/* « lundi 19 h » ; à une semaine ou plus, avec la date */
function quandTxt(iso, auj) {
  const d = iso.slice(0, 10), h = Number(iso.slice(11, 13)), m = iso.slice(14, 16);
  return JOURS[new Date(d + 'T12:00:00').getDay()] + (ecart(auj, d) >= 7 ? ' ' + jj(d) : '') + ' ' + h + ' h' + (m === '00' ? '' : ' ' + m);
}
const dureeTxt = j => j === 0.5 ? '½' : n1(j);
const joursTxt = j => dureeTxt(j) + (j >= 2 ? ' jours' : ' jour');
const nouvelId = p => p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
const moteur = () => { const M = (A.calculs || {}).moteur; return M && typeof M.prepaVitalac === 'function' && typeof M.prepaInverse === 'function' ? M : null; };

/* ---------- ce que le téléphone garde : les dernières cartes reçues (écran lisible sans réseau) ---------- */
const garder = () => { try { localStorage.setItem(CLE, JSON.stringify({qui: S.qui, R: S.R})); } catch (e) {} };
const relu = q => { try { const x = JSON.parse(localStorage.getItem(CLE) || 'null'); return x && x.qui === q && x.R && x.R.cartes ? x.R : null; } catch (e) { return null; } };
function reprendre() {
  const q = util().prenom || '';
  if (S.qui !== q || !S.R) { S = vide(q); S.R = relu(q); }
  /* un autre jour : la durée choisie hier et le « à noter encore » ne comptent plus */
  if (S.le !== CTX.aujourdhui) Object.assign(S, {le: CTX.aujourdhui, j: null, encore: false, sorti: ''});
}
const carte = b => ((S.R && S.R.cartes) || []).find(c => c.box === b) || null;
/* serveur 0.7.3 : le box 2 suit toujours le box 3. En prépa tous les deux : vaches = box 2 + box 3 ; un nombre qui manque : rien n'est deviné */
const deux = () => (carte('2') || {}).mode === 'vl' && (carte('3') || {}).mode === 'vl';
/* le nombre à l'écran : celui qu'on est en train de changer, sinon celui de la base ; null = à remplir */
const nEcran = b => b in S.n ? entier(S.n[b]) : (carte(b) || {}).vaches ?? null;
const change = b => b in S.n && entier(S.n[b]) !== ((carte(b) || {}).vaches ?? null);
const nPrepa = () => { if (!deux()) return nEcran('3'); if (S.R.ensemble && !change('2') && !change('3')) return S.R.vaches ?? null;   // le total du serveur
  const a = nEcran('2'), b = nEcran('3'); return a === null || b === null ? null : a + b; };
const boxVides = () => deux() ? ['2', '3'].filter(b => nEcran(b) === null) : nEcran('3') === null ? ['3'] : [];
const pourBox = () => deux() ? 'les box 2 et 3' : 'le box 3';
/* la durée choisie à l'écran, sinon celle du serveur (celle que la mélangeuse garde) */
const jEnBase = () => { const j = Number((carte('3') || {}).jours); return DUREES.includes(j) ? j : JOURS_DEFAUT; };
const jEcran = () => S.j ?? jEnBase();
/* kg bruts que les vaches laitières mangent par heure : redonné par le calcul du serveur, sinon par le plan ; 0 = pas connu */
function consoHeure() {
  const k = (carte('3') || {}).calcul;
  return k && k.moinsMin > 0 && k.rationKg > 0 ? k.rationKg * 60 / k.moinsMin : Number(((PLAN || {}).vl || {}).C) || 0;
}

/* ---------- les cartes ---------- */
/* où en est la prépa : jour = 1 le jour où elle est faite, 2 le lendemain… ; 0 = une prépa est à faire (même compte que le serveur) */
const ecart = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const auJour = () => CTX.aujourdhui || S.R.date;
const joursEntiers = d => Math.max(1, Math.floor(Number(d.jours) || 0));
function jourPrepa(d, auj) { const k = d ? ecart(d.date, auj) + 1 : 0; return k >= 1 && k <= joursEntiers(d) ? k : 0; }
/* compté il y a une prépa entière (2 jours au moins) : à recompter */
const vieux = (c, auj) => c.vaches !== null && !!c.vuLe && ecart(c.vuLe, auj) >= Math.max(JOURS_DEFAUT, jEnBase());
const note = (n, t) => `<p class="ppb-n ${n}">${t}</p>`;
const ligne = (a, sous, b) => `<div class="ppb-l"><span>${a}${sous ? `<small>${sous}</small>` : ''}</span><span class="ppb-v">${b}</span></div>`;
const vuTxt = c => c.vaches === null || c.vaches === undefined ? '' : !c.vuLe ? esc(c.source || '') : `${c.ancien ? '<b class="ppb-ar">ancien</b> · ' : ''}vu le ${jj(c.vuLe)}${c.vuPar ? ' · ' + esc(c.vuPar) : ''}`;
const horizonTxt = c => c.main && c.horizon ? note('gris', `Le passage du matin disait ${s(Number(c.horizon.vaches) || 0, 'vache')} (${esc(c.horizon.nom)}, ${jj(c.horizon.date)}).`) : '';
function compteur(c) {
  const v = c.box in S.n ? S.n[c.box] : c.vaches ?? '';
  return `<div class="ppb-pm"><button type="button" data-ppb="moins" data-box="${c.box}" aria-label="${c.nom} : une vache de moins">−</button>
      <label><input inputmode="numeric" autocomplete="off" maxlength="3" data-n="${c.box}" value="${esc(v)}" placeholder="à remplir" aria-label="${c.nom} : nombre de vaches"><span>vaches</span></label>
      <button type="button" data-ppb="plus" data-box="${c.box}" aria-label="${c.nom} : une vache de plus">+</button></div>`;
}
/* même nombre qu'avant : le bouton sert à dire « je les ai recomptées aujourd'hui » */
function bouton(c) {
  const n = nEcran(c.box);
  const pareil = n !== null && !change(c.box);
  return `<button type="button" class="${pareil ? 'ppb-re' : 'ppb-ok'}" data-ppb="garder" data-box="${c.box}" ${n === null || S.occupe ? 'disabled' : ''}>${n === null ? 'Dis combien de vaches' : pareil ? `Recompté : toujours ${s(n, 'vache')}` : `Enregistrer : ${s(n, 'vache')} au ${c.nom.toLowerCase()}`}</button>`;
}
/* « 0,8 sac » ; poids du sac pas rempli dans les stocks : on le dit, on ne devine pas */
const sacsTxt = kg => { const p = Number((S.R || {}).sacZeoKg) || 0; return p > 0 ? `${n1(kg / p)} sac${kg / p >= 2 ? 's' : ''} de ${n1(p)} kg` : 'poids d\'un sac : pas connu'; };

/* le mode en gros, le prochain changement, et pour Kevin « Changer le mode » */
function prochainTxt(p) {
  if (!p || !MODES[p.mode] || !p.du) return '';
  return (p.mode === 'vl' ? 'Reprend le ' : p.mode === 'arret' ? 'S\'arrête le ' : 'Ration de Maguelo à partir du ') + jourMois(p.du);
}
function modeHtml(c) {
  const m = c.mode, p = prochainTxt(c.prochain);
  const titre = c.box === '2' && m === 'maguelo' ? 'Ration de Maguelo, pas de ZeoBooster' : MODES[m] || 'Mode : <span class="ppb-ar">à remplir</span>';
  return `<p class="ppb-mode" data-mode="${esc(m || '')}">${titre}</p>${p ? `<p class="ppb-pro">${p}</p>` : ''}${m === 'arret' && !c.du ? note('gris', 'Aucun mode enregistré pour ce box : 0 kg.') : ''}`;
}
function changerModeHtml(c) {
  if (!estKevin() || c.mode === undefined) return '';
  const f = S.m, b = c.box;
  if (!f || f.box !== b) return `<button type="button" class="ppb-re" data-ppb="mouvrir" data-box="${b}">Changer le mode</button>`;
  return `<div class="ppb-z"><div class="ppb-ch">${(b === '2' ? ['maguelo', 'arret'] : ['vl', 'maguelo', 'arret']).map(m => `<button type="button" data-ppb="mchoix" data-box="${b}" data-v="${m}" aria-pressed="${f.mode === m}">${MODES[m]}</button>`).join('')}</div>
    <label>À partir du<input type="date" data-m="du" value="${esc(f.du)}"></label><label>Pourquoi (pas obligé)<input type="text" maxlength="200" data-m="motif" value="${esc(f.motif)}"></label>
    <div class="ppb-2"><button type="button" data-ppb="mnon">Annuler</button><button type="button" class="ppb-ok" data-ppb="mgarder" data-box="${b}" ${S.occupe ? 'disabled' : ''}>Enregistrer le mode</button></div></div>`;
}

function dureesHtml() {
  const j = jEcran(), garde = jEnBase();
  return `<p class="ppb-t">Pour combien de temps ?</p><div class="ppb-4">${DUREES.map(x => `<button type="button" data-ppb="duree" data-v="${x}" aria-pressed="${x === j}" aria-label="${joursTxt(x)}">${dureeTxt(x)}<small>${x >= 2 ? 'jours' : 'jour'}</small></button>`).join('')}</div>`
    + (j !== garde ? note('gris', `La mélangeuse garde pour ${joursTxt(garde)}.`) : '');
}
/* le calcul de la prépa à l'écran ; null si un chiffre ou le calcul manque */
function calculEcran() {
  const c = carte('3'), M = moteur(), n = nPrepa();
  if (!M || !c.recette || n === null) return null;
  const k = M.prepaVitalac({vaches: n, jours: jEcran(), recette: c.recette, consoHeure: consoHeure() || undefined, depuis: auJour() + 'T' + hm()});
  return k && k.ok ? k : null;
}
function lignesHtml() {
  const c = carte('3'), R = c.recette, n = nPrepa(), k = calculEcran(), parVache = x => `${n1(x)} kg par vache et par jour`;
  if (n === 0) return `<p class="ppb-t">${deux() ? 'Box vides' : 'Box vide'} : pas de prépa.</p>`;
  const v = (cle, apres) => k ? `<b data-k="${cle}">${n1(k[cle === 'vl' ? 'rationKg' : cle === 'paille' ? 'pailleKg' : 'zeoKg'])} kg</b>${apres || ''}` : A_REMPLIR;
  return (!R ? note('orange', '<b>Recette de la prépa pas enregistrée.</b> Préviens Kevin.') : !moteur() ? note('orange', 'Le calcul n\'est pas installé dans l\'appli. Préviens Kevin.') : '')
    + ligne('Ration des vaches', R ? parVache(R.rationVL) : '', v('vl'))
    + ligne('Paille', R ? parVache(R.paille) : '', v('paille'))
    + ligne('ZeoBooster', R ? (R.zeo > 0 ? parVache(R.zeo) : 'arrêté') : '', v('zeo', k && k.zeoKg > 0 ? `<small>${sacsTxt(k.zeoKg)}</small>` : ''))
    + ligne('<b>Total</b>', '', k ? `<b data-k="total">${n1(k.total)} kg</b>` : A_REMPLIR)
    + (k ? `<p class="ppb-j">Pour ${s(n, 'vache')}, ${joursTxt(jEcran())}${change('3') || (deux() && change('2')) ? ' · <b>pas encore enregistré</b>' : ''}</p>`
      + (k.jusqua ? `<p class="ppb-fin">Tient jusqu'à <b>${quandTxt(k.jusqua, auJour())}</b></p>` : '')
      + (k.moinsMin > 0 ? `<p class="ppb-min">−${Math.round(k.moinsMin)} min pour les vaches laitières</p>` : '') : '');
}
/* « J'ai sorti … kg de ration » → jusqu'à quand */
function sortiTxt() {
  const c = carte('3'), M = moteur(), n = nPrepa(), kg = nombre(S.sorti);
  if (String(S.sorti).trim() === '') return '';
  if (kg === null) return 'Tape un nombre de kilos.';
  const k = M && c.recette && n > 0 ? M.prepaInverse({vaches: n, kgRation: kg, recette: c.recette, depuis: auJour() + 'T' + hm()}) : null;
  return k && k.ok && k.jusqua ? `→ tient jusqu'à <b>${quandTxt(k.jusqua, auJour())}</b>` : 'Pas calculé : il manque un chiffre.';
}
const sortiHtml = () => `<label class="ppb-so">J'ai sorti<span><input inputmode="decimal" autocomplete="off" maxlength="6" data-sorti value="${esc(S.sorti)}">kg de ration</span></label><p class="ppb-fin" data-sortir aria-live="polite">${sortiTxt()}</p>`;

/* « C'est donné » : noté une fois par jour, sur ce téléphone ou sur un autre (le serveur le redit), pour ne pas compter deux fois */
function donneNote() { const d = (S.R || {}).donnee; if (d && d.date === auJour()) return d; try { const x = JSON.parse(localStorage.getItem(CLE_DONNE) || 'null'); return x && x.date === auJour() ? x : null; } catch (e) { return null; } }
function donneHtml() {
  const k = calculEcran(), d = donneNote();
  if (d && !S.encore) return note('vert', `Noté « donné » à ${esc(d.heure)}${d.par ? ' par ' + esc(d.par) : ''} : ${s(d.vaches, 'vache')}, ${joursTxt(d.jours)}.`) + '<button type="button" class="ppb-re" data-ppb="encore">Le noter une autre fois</button>';
  /* jour 2 et après : rien à ajouter, pas de bouton */
  if (!k || !(k.pailleKg + k.zeoKg > 0) || jourPrepa(S.R.derniere, auJour()) > 1) return '';
  return `<button type="button" class="ppb-ok ppb-don" data-ppb="donnee" ${S.occupe ? 'disabled' : ''}>C'est donné</button>`;
}
function derniereHtml(c) {
  const d = S.R.derniere; if (!d) return note('gris', 'Dernière prépa : aucune notée dans l\'appli.');
  const la = deux() ? nPrepa() : c.vaches, auj = auJour(), fini = d.jusqua <= auj, k = jourPrepa(d, auj), sur = joursEntiers(d), plus = d.vaches && la !== null && la > d.vaches;
  return note(fini || plus ? 'orange' : 'gris', `Dernière prépa : ${jourTxt(d.date)}${d.vaches ? ', pour ' + s(d.vaches, 'vache') : ''}, ${joursTxt(Number(d.jours))}.<br>`
    + (d.jusqua < auj ? `<b>Finie depuis le ${jourTxt(d.jusqua)}.</b>` : fini ? '<b>Elle finit aujourd\'hui : à refaire.</b>' : `<b>Jour ${k} sur ${sur} : ${k === 1 ? 'la prépa est faite' : 'rien à garder, rien à ajouter aujourd\'hui'}.</b> Ça tient jusqu'à ${jourTxt(d.jusqua)}.`)
    + (plus && !fini ? ` Il y a maintenant ${s(la, 'vache')} : elle finira plus tôt.` : ''));
}
/* le plan du serveur ne suit pas la carte (serveur ou plan pas à jour), ou une autre tournée porte déjà la prépa */
function alertesPlan(c) {
  if (!PLAN || !((PLAN.vl || {}).prepa)) return '';
  const n = deux() ? (carte('2').vaches === null || c.vaches === null ? null : carte('2').vaches + c.vaches) : c.vaches, p = PLAN.vl.prepa, autre = (PLAN.tournees || []).find(t => !/^VL/.test(String(t.id)) && ((t.lots || []).includes('PREPA') || (t.lignes || []).some(l => l.lot === 'PREPA')));
  return ((!deux() && p.box !== 3) || Number(p.vaches) !== (n || 0) ? note('orange', `Le plan de la mélangeuse compte ${s(Number(p.vaches) || 0, 'vache')} en prépa, ${n === null ? (deux() ? 'mais un box n\'est pas rempli' : 'mais le box 3 n\'est pas rempli') : 'pas ' + n}. Touche « Actualiser » avant de préparer.`) : '')
    + (autre ? note('orange', `« ${esc(autre.court || autre.titre || autre.id)} » compte aussi quelque chose pour la prépa. Ne donne pas deux fois : demande à Kevin.`) : '');
}
function zeoHtml(c) {
  const z = c.zeo, auj = auJour(); if (!z) return '';
  const arrete = z.kg === 0, etat = arrete ? note(!z.revoir || z.revoir <= auj ? 'orange' : 'gris', `ZeoBooster arrêté${z.depuis ? ' depuis le ' + jj(z.depuis) : ''} · à revoir le ${z.revoir ? jj(z.revoir) : '?'}`) : '';
  if (!estKevin() || c.vaches === null) return etat;
  const f = S.zeo;
  if (!f) return etat + `<div class="ppb-2"><button type="button" data-ppb="zdose">${arrete ? 'Reprendre le ZeoBooster' : 'Changer la dose de ZeoBooster'}</button><button type="button" data-ppb="zarret">${arrete ? 'Changer les dates' : 'Arrêter le ZeoBooster'}</button></div>`;
  return etat + `<div class="ppb-z">${f.arret ? `<label>Arrêté depuis le<input type="date" data-z="depuis" max="${auj}" value="${esc(f.depuis)}"></label><label>À revoir le<input type="date" data-z="revoir" value="${esc(f.revoir)}"></label>`
    : `<label>ZeoBooster : kg par vache et par jour<input inputmode="decimal" autocomplete="off" data-z="kg" value="${esc(f.kg)}"></label>`}
    <div class="ppb-2"><button type="button" data-ppb="znon">Annuler</button><button type="button" class="ppb-ok" data-ppb="zgarder" ${S.occupe ? 'disabled' : ''}>Enregistrer</button></div></div>`;
}
function box3Html(c) {
  if (c.mode !== 'vl') return `${modeHtml(c)}${c.mode === undefined ? note('gris', 'Le serveur n\'est pas encore à jour. Préviens Kevin.') : note('gris', 'Rien à garder sur la mélangeuse des vaches.')}${compteur(c)}${horizonTxt(c)}<div data-ok>${bouton(c)}</div>${changerModeHtml(c)}`;
  const tient = jourPrepa(S.R.derniere, auJour()) > 0;   // prépa en cours : c'est dit en premier, avant les kilos de la prochaine
  return `${modeHtml(c)}${c.vaches === null ? note('orange', `<b>Nombre de vaches pas rempli : l'appli ne garde rien pour ${pourBox()}.</b> Tape-le avant de charger (0 si le box est vide).`) : ''}
    ${vieux(c, auJour()) ? note('orange', `Compté il y a ${ecart(c.vuLe, auJour())} jours. Recompte avant la prochaine prépa.`) : ''}${compteur(c)}${horizonTxt(c)}<div data-ok>${bouton(c)}</div>${tient ? derniereHtml(c) : ''}${dureesHtml()}<div data-lignes>${lignesHtml()}</div>
    ${nPrepa() === 0 ? '' : sortiHtml()}<div data-don>${donneHtml()}</div>
    ${note('gris', 'Après la distribution aux vaches : ajoute la paille' + (c.recette && c.recette.zeo > 0 ? ' et le ZeoBooster' : '') + ' dans la mélangeuse, mélange, puis distribue ' + (deux() ? 'aux box 2 et 3' : 'au box 3') + '.')}
    ${tient ? '' : derniereHtml(c)}${alertesPlan(c)}${zeoHtml(c)}${changerModeHtml(c)}`;
}
const box2Html = c => `${modeHtml(c)}${compteur(c)}${horizonTxt(c)}${note('gris', deux() ? 'Compté dans la prépa avec le box 3.' : 'Pas compté dans la prépa.')}<div data-ok>${bouton(c)}</div>${deux() ? '' : changerModeHtml(c)}`;
const velageHtml = c => `${compteur(c)}${horizonTxt(c)}${note('gris', 'Pas compté dans la prépa.')}<div data-ok>${bouton(c)}</div>`;

/* ---------- le bloc court, avant la ration : combien de vaches, vu quand, par qui ; rien à toucher si c'est juste ---------- */
function resumeHtml() {
  const k = calculEcran(), n = nPrepa(), t = jourPrepa(S.R.derniere, auJour());
  if (n === null) return note('orange', `<b>Box ${boxVides().join(' et ')} : nombre de vaches pas rempli, 0 kg gardé pour ${pourBox()}.</b> Tape-le avant de charger (0 si le box est vide).`);
  if (n === 0) return note('gris', deux() ? 'Box vides : pas de prépa.' : 'Box vide : pas de prépa.');
  if (!k) return note('orange', carte('3').recette ? 'Prépa pas calculée. Préviens Kevin.' : '<b>Recette de la prépa pas enregistrée : 0 kg gardé.</b> Préviens Kevin.');
  return (t ? note('gris', `Prépa du ${jourTxt(S.R.derniere.date)} : ${t === 1 ? 'faite' : `jour ${t} sur ${joursEntiers(S.R.derniere)}, rien à garder aujourd'hui`}.`) : '')
    + `<p class="ppb-j">${t ? 'La prochaine, pour ' : 'Pour '}${joursTxt(jEcran())} : <b data-k="vl">${n1(k.rationKg)} kg</b> de ration, ${n1(k.pailleKg)} kg de paille${k.zeoKg > 0 ? `, ${n1(k.zeoKg)} kg de ZeoBooster` : ', pas de ZeoBooster'}</p>`;
}
function courtHtml(c) {
  const v = c.vaches !== null && vieux(c, auJour());
  return `${c.box === '3' ? '' : `<p class="ppb-pro">${MODES[c.mode] || ''}${c.mode === 'arret' && !c.du ? ' (aucun mode enregistré)' : ''}</p>`}${v ? note('orange', `Compté il y a ${ecart(c.vuLe, auJour())} jours. Recompte avant de charger.`) : ''}${compteur(c)}${horizonTxt(c)}
    <div data-ok>${boutonCourt(c)}</div>${c.box === '3' ? `<div data-resume>${resumeHtml()}</div>` : ''}`;
}
/* rien n'a changé : pas de bouton (sauf un vieux nombre, à recompter) */
const boutonCourt = c => change(c.box) || (c.vaches !== null && vieux(c, auJour())) ? bouton(c) : '';

function dessiner() {
  if (!EL) return;
  const m = (S.msg ? note(S.msg.n, esc(S.msg.t)) : '') + (S.attente && !(S.msg && S.msg.n === 'orange') ? note('orange', 'Un changement attend le réseau sur ce téléphone.') : '') + (CTX.demo ? note('gris', 'Démo : recette inventée.') : '');
  if (S.vieux) { EL.innerHTML = `<h3>Prépa vêlage</h3>${CTX.carteMajServeur ? CTX.carteMajServeur('la mélangeuse marche comme avant.') : note('orange', 'Le serveur n\'est pas encore à jour.')}${m}`; return; }
  if (!S.R) { EL.innerHTML = `<h3>Prépa vêlage</h3>${S.panne ? note('orange', esc(S.panne)) + '<div class="ppb-2"><button type="button" data-ppb="relire">Réessayer</button></div>' : '<p>Je cherche…</p>'}${m}`; return; }
  if (COURT) {
    EL.innerHTML = `<h3>Vaches dans chaque box</h3>${m}${S.panne ? note('gris', esc(S.panne)) : ''}` + ['3', '2'].map(carte).filter(Boolean).map(c => `<section class="ppb-c" data-carte="${c.box}">
    <div class="ppb-h"><h4>${esc(c.nom)}</h4><span>${vuTxt(c)}</span></div>${courtHtml(c)}</section>`).join('') + '<button type="button" class="ppb-re" data-ppb="toute">Paille, ZeoBooster, durée : voir la prépa</button>';
    return;
  }
  /* le box 3 d'abord : c'est la prépa */
  const ordre = c => c.box === '3' ? 0 : c.box === '2' ? 1 : 2;
  EL.innerHTML = `<h3>Prépa vêlage</h3>${m}${S.panne ? note('gris', esc(S.panne)) : ''}` + S.R.cartes.slice().sort((a, b) => ordre(a) - ordre(b)).map(c => `<section class="ppb-c" data-carte="${esc(c.box)}">
    <div class="ppb-h"><h4>${esc(c.nom)}</h4><span>${vuTxt(c)}</span></div>${c.box === '3' ? box3Html(c) : c.box === '2' ? box2Html(c) : velageHtml(c)}</section>`).join('');
}
/* pendant qu'on tape : seuls les kilos et les boutons changent, le clavier reste ouvert */
function majCarte(b) {
  const z = EL.querySelector(`[data-carte="${b}"]`), c = carte(b); if (!z || !c) return;
  const poserDans = (q, h) => { const x = z.querySelector(q); if (x) x.innerHTML = h(); };
  poserDans('[data-ok]', () => COURT ? boutonCourt(c) : bouton(c));
  poserDans('[data-resume]', resumeHtml);
  if (b === '3') { poserDans('[data-lignes]', lignesHtml); poserDans('[data-sortir]', sortiTxt); poserDans('[data-don]', donneHtml); }
  else if (b === '2' && deux()) majCarte('3');
}

/* ---------- lire et enregistrer ---------- */
const appeler = (action, d) => CTX.demo ? Promise.resolve(demo(action, d)) : CTX.api(action, d);
const garde = R => ({date: R.date, cartes: R.cartes, vide: R.vide, ensemble: !!R.ensemble, vaches: R.vaches ?? null, sacZeoKg: R.sacZeoKg, derniere: R.derniere, donnee: R.donnee || null});
const poser = R => { if (R && R.cartes) { S.R = garde(R); S.vieux = false; S.panne = ''; garder(); } };
async function lire() {
  try { poser(await appeler('prepa.box', {})); }
  catch (e) {
    if (CTX.actionAbsente && CTX.actionAbsente(e)) S.vieux = true;
    else S.panne = S.R ? 'Pas relu : ce sont les derniers chiffres connus.' : e.message || String(e);
  }
  try { S.attente = CTX.saisiesGardees ? (await CTX.saisiesGardees()).some(x => String(x.action).startsWith('prepa.')) : false; } catch (e) { S.attente = false; }
}
/* apres(enAttente) : ce que l'écran oublie ou retient quand la saisie est prise */
async function envoyer(action, d, fait, apres, plan) {
  if (S.occupe) return; S.occupe = true; S.msg = null; dessiner();
  try {
    const r = await appeler(action, Object.assign({_ecriture: true}, d)), attend = !!(r && r.enAttente);
    if (apres) apres(attend);
    if (attend) { S.attente = true; S.msg = {n: 'orange', t: fait + ' : gardé sur ce téléphone, partira au retour du réseau.' + (plan ? ' En attendant, le plan garde l\'ancien chiffre.' : '')}; }
    else { poser(r); S.msg = {n: 'vert', t: fait + ' : enregistré.'}; if (plan) await relirePlan(); }
  } catch (e) {
    if (CTX.actionAbsente && CTX.actionAbsente(e)) S.vieux = true;
    S.msg = {n: 'rouge', t: 'Pas enregistré : ' + (e.message || e)};
  }
  S.occupe = false; dessiner();
}
/* la part gardée pour la prépa change : le plan est redemandé, puis la page est refaite avec lui */
async function relirePlan() {
  if (CTX.demo || !PLAN || !A.melPont || typeof A.melPont.poserPlan !== 'function') return;   // module seul : pas de plan à refaire
  try {
    const P = await CTX.api('melangeuse.plan', {_frais: Date.now()}); if (!P || !P.tournees) throw new Error('plan pas relu');
    PLAN = P; A.melPont.poserPlan(P); S.occupe = false;
    const o = document.querySelector('.mg-onglets [data-o="avant"][aria-selected="true"]'); if (o && EL && EL.isConnected) o.click();
  } catch (e) { S.msg = {n: 'orange', t: 'Enregistré, mais le plan n\'a pas pu être relu : touche « Actualiser » avant de préparer la mélangeuse.'}; }
}
const ACTIONS = {
  moins: b => { const n = nEcran(b); S.n[b] = Math.max(0, (n ?? 1) - 1); dessiner(); },
  plus: b => { const n = nEcran(b); S.n[b] = Math.min(200, (n ?? 0) + 1); dessiner(); },
  garder: b => { const n = nEcran(b); if (n !== null) envoyer('prepa.box', {box: b, vaches: n}, carte(b).nom + ', ' + s(n, 'vache'), () => { delete S.n[b]; }, b === '3' || (b === '2' && deux())); },
  /* la durée : Kevin et le responsable l'enregistrent au même toucher (la mélangeuse la suit) ; les autres la choisissent pour ce qu'ils donnent */
  duree: (b, v) => {
    const j = Number(v); S.j = j; S.encore = false;
    if (!peutDuree() || j === jEnBase()) { if (j === jEnBase()) S.j = null; return dessiner(); }
    envoyer('prepa.box', {box: '3', jours: j}, 'Durée ' + joursTxt(j), attend => { if (!attend) S.j = null; }, true);
  },
  donnee: () => {
    const k = calculEcran(); if (!k) return;
    const n = nPrepa(), j = jEcran(), heure = hm();
    envoyer('prepa.donnee', {id: nouvelId('ppd'), box: deux() ? 'prepa' : 'box3', date: auJour(), heure, vaches: n, jours: j, paille: k.pailleKg, zeo: k.zeoKg}, 'C\'est donné',
      () => { S.encore = false; try { localStorage.setItem(CLE_DONNE, JSON.stringify({date: auJour(), heure, vaches: n, jours: j})); } catch (e) {} });
  },
  encore: () => { S.encore = true; dessiner(); },
  mouvrir: b => { S.m = {box: b, id: nouvelId('ppm'), mode: '', du: auJour(), motif: ''}; dessiner(); },
  mchoix: (b, v) => { S.m.mode = v; dessiner(); },
  mnon: () => { S.m = null; dessiner(); },
  mgarder: b => {
    const f = S.m; if (!f) return;
    if (!f.mode || !f.du) { S.msg = {n: 'orange', t: 'Choisis le mode et la date.'}; return dessiner(); }
    envoyer('prepa.mode', {id: f.id, box: 'box' + b, mode: f.mode, du: f.du, motif: f.motif.trim()}, `${carte(b).nom}, ${MODES[f.mode].toLowerCase()} le ${jj(f.du)}`, () => { S.m = null; }, true);
  },
  zdose: () => { const k = carte('3').zeo.kg; S.zeo = {arret: false, kg: k > 0 ? n1(k) : ''}; dessiner(); },
  zarret: () => { const z = carte('3').zeo; S.zeo = {arret: true, depuis: z.kg === 0 ? z.depuis : auJour(), revoir: z.kg === 0 ? z.revoir : ''}; dessiner(); },
  znon: () => { S.zeo = null; dessiner(); },
  zgarder: () => {
    const f = S.zeo; if (!f) return;
    if (f.arret) return envoyer('prepa.box', {box: '3', zeo: 0, depuis: f.depuis, revoir: f.revoir}, 'ZeoBooster arrêté', () => { S.zeo = null; }, true);
    const k = nombre(f.kg); if (!(k > 0)) { S.msg = {n: 'orange', t: 'ZeoBooster : tape un nombre de kilos. Pour 0, touche « Annuler », puis « Arrêter le ZeoBooster ».'}; return dessiner(); }
    envoyer('prepa.box', {box: '3', zeo: k}, 'ZeoBooster, ' + n1(k) + ' kg par vache et par jour', () => { S.zeo = null; }, true);
  },
  toute: () => { location.hash = '#m/prepa'; },
  relire: async () => { S.panne = ''; dessiner(); await lire(); dessiner(); }
};
function brancher(el) {
  el.addEventListener('click', e => { const b = e.target.closest('[data-ppb]'); if (b && !b.disabled && !S.occupe) { S.msg = null; ACTIONS[b.dataset.ppb](b.dataset.box, b.dataset.v); } });
  el.addEventListener('input', e => {
    const x = e.target;
    if (x.dataset.n) { S.n[x.dataset.n] = x.value.trim(); x.classList.toggle('ko', x.value.trim() !== '' && entier(x.value) === null); majCarte(x.dataset.n); }
    else if (x.dataset.sorti !== undefined) { S.sorti = x.value; el.querySelector('[data-sortir]').innerHTML = sortiTxt(); }
    else if (x.dataset.z && S.zeo) S.zeo[x.dataset.z] = x.value;
    else if (x.dataset.m && S.m) S.m[x.dataset.m] = x.value;
  });
}
/* rendre(zone, ctx, plan, court) : plan = celui que l'écran Mélangeuse a déjà ; court = les nombres de vaches seulement */
function rendre(zone, ctx, plan, court) {
  CTX = ctx; PLAN = plan || null; COURT = !!court; reprendre();
  const el = document.createElement('div'); el.className = 'ppb'; zone.replaceChildren(el); EL = el;
  brancher(el); dessiner();
  /* la réponse arrive pendant qu'on tape : le champ garde la main, l'écran se refait à la prochaine touche */
  return lire().then(() => { if (EL === el && !S.occupe && !(document.activeElement && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) dessiner(); });
}
/* un nombre changé à l'écran « Avant la mélangeuse » mais pas enregistré : la mélangeuse partirait avec l'ancien */
function aEnregistrer() {
  if (!S.R) return '';
  const b = ['3', '2'].find(x => carte(x) && change(x));
  return b ? `Box ${b} : enregistre d'abord le nombre de vaches (ou remets ${carte(b).vaches ?? 'la case vide'}).` : '';
}
/* ligne lisible dans « Saisies en attente » */
function decrire(a, d) {
  if (a === 'prepa.mode') return `Prépa, ${String(d.box).replace('box', 'box ')} : ${(MODES[d.mode] || d.mode || '').toLowerCase()} le ${jj(d.du)}`;
  if (a === 'prepa.donnee') return (d.box === 'prepa' ? 'Prépa donnée, box 2 et 3 · ' : 'Prépa donnée, box 3 · ') + s(Number(d.vaches), 'vache') + ', ' + joursTxt(Number(d.jours));
  return a !== 'prepa.box' ? '' : `Prépa, box ${d.box}` + (d.vaches !== undefined ? ' · ' + s(Number(d.vaches), 'vache') : '') + (d.jours !== undefined ? ' · ' + joursTxt(Number(d.jours)) : '')
    + (d.zeo !== undefined ? ' · ZeoBooster ' + (Number(d.zeo) > 0 ? n1(Number(d.zeo)) + ' kg' : 'arrêté') : '');
}

/* ---------- démo : recette inventée (20 / 4 / 1,5), rien n'est enregistré, ne change pas le plan de démo ---------- */
const DM = {v: {2: null, 3: null}, mode: {2: 'maguelo', 3: 'vl'}, du: {2: '', 3: ''}, jours: JOURS_DEFAUT, recette: {rationVL: 20, paille: 4, zeo: 1.5}, zeo: {depuis: '', revoir: ''}};
function demo(action, d) {
  const auj = CTX.aujourdhui;
  if (action === 'prepa.mode') { const b = String(d.box).replace('box', ''); DM.mode[b] = d.mode; DM.du[b] = d.du; }
  else if (action === 'prepa.box' && d.box) {
    if (d.vaches !== undefined) DM.v[d.box] = d.vaches;
    if (d.jours !== undefined) DM.jours = d.jours;
    if (d.zeo !== undefined) { DM.recette = Object.assign({}, DM.recette, {zeo: d.zeo}); DM.zeo = {depuis: d.depuis || auj, revoir: d.revoir || ''}; }
  }
  const c = (b, nom) => ({box: b, nom, mode: DM.mode[b], du: DM.du[b], prochain: null, vaches: DM.v[b], vuLe: DM.v[b] === null ? '' : auj, vuPar: DM.v[b] === null ? '' : util().prenom, main: true, source: '', horizon: null});
  DM.mode[2] = DM.mode[3]; DM.du[2] = DM.du[3];   // le box 2 suit le box 3
  return {date: auj, cartes: [c('2', 'Box 2'), Object.assign(c('3', 'Box 3'), {jours: DM.jours, recette: DM.recette, calcul: null, zeo: Object.assign({kg: DM.recette.zeo}, DM.zeo)})], vide: DM.v[3] === null, sacZeoKg: null, derniere: null};
}

/* ---------- la tuile et le module ---------- */
async function tuile(ctx) {
  const titre = 'Prépa vêlage';
  let R = null;
  try { R = ctx.demo ? null : await ctx.api('prepa.box', {}); }
  catch (e) { R = relu((ctx.utilisateur || {}).prenom || ''); }
  const c = ((R && R.cartes) || []).find(x => x.box === '3');
  if (!c || !MODES[c.mode]) return {titre, sous: 'vaches, paille, ZeoBooster', etat: ''};
  if (c.mode !== 'vl') return {titre, sous: [MODES[c.mode], prochainTxt(c.prochain).toLowerCase()].filter(Boolean).join(' · '), etat: ''};
  const c2 = R.cartes.find(x => x.box === '2'), ensemble = !!c2 && c2.mode === 'vl', n = !ensemble ? c.vaches : c2.vaches === null || c.vaches === null ? null : c2.vaches + c.vaches;
  if (!c.recette || n === null) return {titre, sous: c.recette ? 'nombre de vaches à remplir' : 'recette à remplir', etat: 'alerte'};
  const d = R.derniere, auj = ctx.aujourdhui || R.date;
  return {titre, sous: s(n, 'vache') + (jourPrepa(d, auj) ? ' · tient jusqu\'à ' + jourTxt(d.jusqua) : ' · à préparer'), etat: n === 0 || jourPrepa(d, auj) ? 'ok' : 'a_faire'};
}

A.prepaBox = {rendre, decrire, aEnregistrer, _test: {jourPrepa, quandTxt}};
A.modules = A.modules || {};
A.modules.prepa = {
  titre: 'Prépa vêlage (box 2 et 3)',
  horsMenu: true,   // 0.7.3 : plus d'entrée de menu ; ouverte depuis « Avant la mélangeuse » (vaches, paille, ZeoBooster)
  demo: {donnee: () => ({recu: true})},   // démo : « C'est ajouté » du chargement guidé
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V9l8-6 8 6v12M4 13h16M4 17h16M9 13v8M15 13v8"/></svg>',
  groupe: 'alim',
  roles: ['salarie', 'chauffeur', 'kevin'],
  css: true,
  enAttendant: 'la mélangeuse marche comme avant.',
  tuile, decrireSaisie: decrire,
  /* écran rouvert : les messages et les formulaires de la fois d'avant sont oubliés */
  rendre: (el, ctx) => { if (!ctx.redessin) Object.assign(S, {msg: null, m: null, zeo: null, sorti: ''}); return rendre(el, ctx, null); }
};
})();
