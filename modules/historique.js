/* « Ce qui a été distribué » (refonte rations, vague 2) – Ferme d'Arvorik. Tout le monde en lecture (bloc 2 de la page « Ration »).
   - Un jour (aujourd'hui, hier, lundi, une date) et un lot : une phrase d'abord, puis les aliments, kg par tête, nord / sud, l'origine.
     Actions historique.jour (apps-script/Historique.gs). Ouvert rempli depuis « Dis ou écris » : ctx.params {lot, du, au, t}.
   - Rattrapage (Kevin seul, demandé par un bouton ou par ctx.params.rattrapage) : les trous en questions, 4 par série, rien de coché d'avance. Envoi par melangeuse.declarer ou historique.rien.
   - JAMAIS une 2e déclaration : le numéro d'envoi vient du jour et du lot (le serveur ne compte qu'une fois), le trou est relu avant
     d'envoyer quand il y a du réseau, et un jour « déjà noté, estimé » n'est pas proposé (aucune action ne le confirme).
   - Sans réseau : les questions déjà lues restent sur le téléphone ; les réponses partent au retour, une fois chacune. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const CLE_ENV = 'arvorik_rattrapage_v1', CLE_TROUS = 'arvorik_rattrapage_trous_v1';
const PAR_SERIE = 4;
/* à partir du 02/01/2027 la prépa vêlage c'est le box 2 et le box 3 ensemble ; avant : le box 3 seul */
const prepaNom = jour => String(jour) >= '2027-01-02' ? 'les box 2 et 3' : 'le box 3';
/* code → [bouton, « à qui » dans la phrase, têtes, nom] */
const LOTS = {VL_BREHAND: ['Vaches', 'aux vaches', 'vaches', 'Vaches laitières'], PREMIX: ['Prémix', 'au prémix', 'animaux', 'Prémix'], GEN_PLEMY: ['Plémy', 'à Plémy', 'génisses', 'Plémy']};
const PARTS = [['GEN_HANGAR', 'Génisses du hangar'], ['BOX2', 'Box 2'], ['BOX3', 'Box 3'], ['TAR_MAGUELO', 'Maguelo']];
const NOM_LOT = {VL_BREHAND: 'Vaches laitières', PREPA: 'Prépa vêlage', GEN_HANGAR: 'Génisses du hangar', BOX2: 'Box 2', BOX3: 'Box 3', TAR_MAGUELO: 'Maguelo', GEN_PLEMY: 'Plémy'};
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

let CTX = null, EL = null, T_OUVERT = null, TOUR = 0;
let VUE = {du: '', au: '', lot: ''};
let REP = null;                 // dernière réponse de historique.jour, pour VUE
let DONNEES = null;             // {trous, dernieres, aliments, le} : de quoi poser les questions
let ETAT_R = '';                // panne de lecture du rattrapage
let RATT = false;               // les questions sont demandées : rien n'est lu avant
const F = {};                   // saisies en cours, par « date|lot »
let SERIE = [];
const PLUS_TARD = new Set(), ENCOURS = new Set();

/* ---------- outils ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const date = iso => new Date(iso + 'T12:00:00');
const isoDe = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const plus = (iso, n) => { const d = date(iso); d.setDate(d.getDate() + n); return isoDe(d); };
const jm = iso => date(iso).getDate() + '/' + String(iso).slice(5, 7);
const jourFr = iso => JOURS[date(iso).getDay()] + ' ' + jm(iso);
const kg = n => (Math.round(Number(n) * 10) / 10).toLocaleString('fr-FR');
const hFr = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) + ' h ' + m[2] : ''; };
const nombre = s => { const t = String(s ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle) || 'null') || defaut; } catch (e) { return defaut; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) {} };
const estKevin = c => /^(kevin|admin)$/.test(((c || {}).utilisateur || {}).role || '');
const qui = () => (CTX.utilisateur || {}).prenom || '';
const cle = t => t.date + '|' + t.lot;
const numero = (prefixe, t) => prefixe + '-' + t.date + '-' + t.lot;   // le même trou = le même numéro, sur tous les téléphones
const bouton = (f, texte, o = {}) => `<button type="button" class="btn${o.p ? ' p' : ''}${o.c ? ' ' + o.c : ''}" data-f="${f}"${o.v !== undefined ? ` data-v="${esc(o.v)}"` : ''}${o.on !== undefined ? ` aria-pressed="${!!o.on}"` : ''}>${esc(texte)}</button>`;
const absente = e => !!(CTX.actionAbsente && CTX.actionAbsente(e));

/* =====================================================================
   CE QUI A ÉTÉ DISTRIBUÉ
   ===================================================================== */
const tetes = m => {
  const l = (m.lots || []).filter(x => x.code !== 'PREPA');
  return l.length && l.every(x => x.animaux > 0) ? l.reduce((s, x) => s + x.animaux, 0) : null;
};
const heureDe = m => hFr(m.heure) ? (m.heureEstimee ? 'vers ' : 'à ') + hFr(m.heure) : '';
/* « 2 585 kg pour 60 génisses, à 9 h 40 (Kevin) » */
function resume(m, lot) {
  const n = tetes(m), par = m.chauffeur || m.auteur, h = heureDe(m);
  return `${m.total ? kg(m.total) + ' kg' : 'kilos pas notés'}${n ? ` pour ${kg(n)} ${LOTS[lot][2]}` : ''}${h ? ', ' + h : ''}${par ? ` (${par})` : ''}`;
}
function detail(m) {
  const o = m.origine;
  const lots = (m.lots || []).map(l => `<li><b>${esc(NOM_LOT[l.code] || l.code)}</b> : ${kg(l.kg)} kg${l.animaux ? ` · ${kg(l.animaux)} têtes` : ''}${l.kgParTete ? ` · ${kg(l.kgParTete)} kg par tête` : ''}${m.jours > 1 && l.kgParTeteJour ? ` (${kg(l.kgParTeteJour)} par jour)` : ''}</li>`).join('');
  const ns = m.nordKg !== null && m.nordKg !== undefined || m.sudKg !== null && m.sudKg !== undefined;
  return `<p class="hi-or"><span class="hi-et ${o === 'pesé' ? 'vert' : o === 'confirmé' ? 'bleu' : 'orange'}">${esc(o || 'origine pas notée')}</span>${m.jours > 1 ? `<span>pour ${kg(m.jours)} jours</span>` : ''}${m.source === 'feuille' ? '<span class="mut">ancienne feuille</span>' : ''}</p>
    ${(m.aliments || []).length ? `<table class="hi-al">${m.aliments.map(a => `<tr><td>${esc(a.nom)}</td><td>${kg(a.kg)} kg</td></tr>`).join('')}</table>` : '<p class="mut">Aliments pas notés.</p>'}
    ${lots ? `<ul class="hi-lots">${lots}</ul>` : ''}
    ${ns ? `<p class="hi-ns">Nord ${m.nordKg === null ? '—' : kg(m.nordKg)} kg · Sud ${m.sudKg === null ? '—' : kg(m.sudKg)} kg</p>` : m.lot === 'VL_BREHAND' ? '<p class="mut">Nord / sud : pas noté.</p>' : ''}`;
}
function couverture(j, lot) {
  return (j.couvert || []).filter(c => c.lot === lot).map(c => `<p>Ce jour était couvert par la distribution du ${esc(jourFr(c.date).toLowerCase())} : <b>${c.total ? kg(c.total) + ' kg' : 'kilos pas notés'}</b>${c.jours ? `, pour ${kg(c.jours)} jours` : ''}.</p>`).join('');
}
function carteJour(j, lot) {
  const l = (j.melangeuses || []).filter(m => m.lot === lot || (VUE.lot === lot && lot === 'GEN_PLEMY' && (m.lots || []).some(x => x.code === lot)));
  const debut = `${jourFr(j.date)}, ${LOTS[lot][1]}`;
  if (!l.length) return `<div class="card hi-jour" data-lot="${lot}" data-jour="${esc(j.date)}"><p class="hi-phrase">${esc(debut)} : Rien de noté.</p>${couverture(j, lot)}</div>`;
  const total = l.reduce((s, m) => s + (m.total || 0), 0);
  return `<div class="card hi-jour" data-lot="${lot}" data-jour="${esc(j.date)}"><p class="hi-phrase">${esc(debut)} : ${esc(l.length > 1 ? `${kg(total)} kg en ${l.length} mélangeuses` : resume(l[0], lot))}.</p>
    ${l.map(m => (l.length > 1 ? `<h3 class="hi-mel">${esc(resume(m, lot))}</h3>` : '') + detail(m)).join('')}</div>`;
}
function reponseHtml(r) {
  const lots = VUE.lot ? [VUE.lot] : Object.keys(LOTS);
  const jours = (r.jours || []).slice().reverse();
  const sansLot = j => (j.melangeuses || []).filter(m => !LOTS[m.lot]).map(m => `<div class="card hi-jour"><p class="hi-phrase">${esc(jourFr(j.date))}, lot pas noté : ${esc(m.total ? kg(m.total) + ' kg' : 'kilos pas notés')}.</p>${detail(m)}</div>`).join('');
  const h = jours.map(j => lots.map(l => carteJour(j, l)).join('') + (VUE.lot ? '' : sansLot(j))).join('');
  return (r.alertes || []).map(a => `<p class="hi-n orange">${esc(a)}</p>`).join('') + (h || '<div class="card"><p>Ce jour n\'est pas encore passé.</p></div>');
}
function dessinerChoix() {
  const auj = CTX.aujourdhui, hier = plus(auj, -1), lundi = plus(auj, -(((date(auj).getDay() + 6) % 7) || 7));
  const un = VUE.du && VUE.du === VUE.au ? VUE.du : '';
  EL.querySelector('.hi-jours').innerHTML = [[auj, 'Aujourd\'hui'], [hier, 'Hier'], [lundi, 'Lundi ' + jm(lundi)]].map(([d, t]) => bouton('jour', t, {v: d, on: un === d})).join('')
    + `<label class="hi-date">Une date<input type="date" max="${auj}" value="${esc(un)}"></label>`;
  EL.querySelector('.hi-lotsc').innerHTML = [['', 'Tous']].concat(Object.keys(LOTS).map(k => [k, LOTS[k][0]])).map(([k, t]) => bouton('lot', t, {v: k, on: VUE.lot === k})).join('');
}
async function chercher() {
  const t = ++TOUR, z = EL.querySelector('.hi-rep');
  dessinerChoix();
  if (!VUE.du) { z.innerHTML = '<p class="hi-n orange">Quel jour ? Touche un bouton ou choisis une date.</p>'; return; }
  const periode = VUE.du === VUE.au ? '' : `<p class="hi-n bleu">Du ${esc(jm(VUE.du))} au ${esc(jm(VUE.au))}</p>`;
  z.innerHTML = '<div class="card"><p class="mut">Je cherche…</p></div>';
  let h;
  try {
    const d = {du: VUE.du, au: VUE.au}; if (VUE.lot) d.lot = VUE.lot;
    REP = await CTX.api('historique.jour', d);
    h = periode + reponseHtml(REP);
  } catch (e) {
    /* serveur pas encore à jour : il refuse encore les salariés et les chauffeurs. Une phrase simple, pas une erreur. */
    const pasEncore = !estKevin(CTX) && !(CTX.utilisateur || {}).responsable && e.reponse && /Kevin et les responsables|pas accès à cet écran/.test(e.message || '');
    h = pasEncore ? '<div class="card"><p>Ce qui a été distribué s\'affichera ici après la mise à jour du serveur.</p></div>'
      : absente(e) ? CTX.carteMajServeur('l\'écran Mélangeuse marche comme avant.')
      : `<div class="card"><p>${esc(CTX.enLigne() ? e.message || e : 'Pas de réseau.')}</p>${bouton('encore', 'Réessayer')}</div>`;
  }
  if (t === TOUR && EL.contains(z)) z.innerHTML = h;
}

/* =====================================================================
   RATTRAPAGE (Kevin seul)
   ===================================================================== */
const envois = () => lire(CLE_ENV, {});
function noter(k, v) { const m = envois(); if (v) m[k] = v; else delete m[k]; ecrire(CLE_ENV, m); }
const traite = (k, m) => PLUS_TARD.has(k) || (m[k] && m[k].etat !== 'refus' && m[k].etat !== 'echec');
const manques = () => ((DONNEES || {}).trous || []).filter(t => t.type === 'manque' && LOTS[t.lot]);

/* ce que le téléphone a gardé : où en est chaque envoi */
async function verifierEnvois() {
  if (!CTX.saisiesGardees) return;
  let g; try { g = new Map((await CTX.saisiesGardees()).map(x => [x._id, x])); } catch (e) { return; }
  for (const [k, s] of Object.entries(envois())) {
    const y = g.get(s._id);
    if (y) noter(k, Object.assign(s, {etat: y.refus ? 'refus' : 'garde', erreur: y.refus || ''}));
    else if (s.etat === 'garde' || s.etat === 'refus') noter(k, Object.assign(s, {etat: 'parti', erreur: ''}));
    else if (s.etat === 'envoi' && !ENCOURS.has(k)) await partir(k, s);   // appli fermée pendant l'envoi : le même numéro repart
  }
}
async function lireTrous() {
  const r = await CTX.api('historique.trous', {});
  const trous = (r && r.trous) || [];
  /* « parti » mais toujours manquant (saisie abandonnée dans « Cette appli ») : la question revient */
  const m = envois();
  trous.forEach(t => { if (t.type === 'manque' && m[cle(t)] && m[cle(t)].etat === 'parti') noter(cle(t), null); });
  Object.keys(m).forEach(k => { if (k.slice(0, 10) < plus(CTX.aujourdhui, -40)) noter(k, null); });
  return trous;
}
async function chargerRattrapage() {
  ETAT_R = '';
  const garde = lire(CLE_TROUS, null);
  DONNEES = garde && garde.qui === qui() ? garde : null;
  dessinerRattrapage();
  await verifierEnvois();
  try {
    const trous = await lireTrous();
    /* pour la grille « D'autres kilos » sans proposition : les aliments des dernières mélangeuses, gardés pour le sans-réseau */
    let dernieres = (DONNEES || {}).dernieres || [], aliments = (DONNEES || {}).aliments || [];
    if (trous.some(t => t.type === 'manque')) {
      await Promise.all([
        CTX.api('historique.jour', {du: plus(CTX.aujourdhui, -30), au: CTX.aujourdhui}).then(r => {
          dernieres = [];
          (r.jours || []).slice().reverse().forEach(j => (j.melangeuses || []).forEach(m => dernieres.push({date: j.date, lot: m.lot, aliments: m.aliments, lots: m.lots})));
        }).catch(() => {}),
        CTX.api('aliments.etat', {}).then(r => { aliments = (r.aliments || []).map(a => ({code: a.code, nom: a.nom})).filter(a => a.nom); }).catch(() => {})
      ]);
    }
    DONNEES = {qui: qui(), trous, dernieres, aliments, le: new Date().toISOString()};
    if (!CTX.demo) ecrire(CLE_TROUS, DONNEES);
  } catch (e) {
    ETAT_R = absente(e) ? 'vieux' : CTX.enLigne() ? String(e.message || e) : 'Pas de réseau.' + (DONNEES ? ' Questions lues le ' + jm(isoDe(new Date(DONNEES.le))) + ' : tu peux répondre, ça partira au retour.' : '');
  }
  dessinerRattrapage();
}

/* les lignes de la grille d'un trou */
function lignesDe(t) {
  const p = t.proposition, f = F[cle(t)] || {};
  let l;
  if (p) l = p.lignes.map(x => ({nom: x.aliment || x.nom || x.code, code: x.code || '', cle: x.cle || '', lot: x.lot || '', ms: x.ms, prevu: Number(x.kg)}));
  else {
    const d = ((DONNEES || {}).dernieres || []).find(x => x.lot === t.lot && x.date < t.date && (x.aliments || []).length)
      || ((DONNEES || {}).dernieres || []).find(x => x.lot === t.lot && (x.aliments || []).length);
    l = d ? d.aliments.map(a => ({nom: a.nom, code: '', cle: '', lot: '', prevu: null})) : [];
  }
  l = l.concat((f.plus || []).map(a => ({nom: a.nom, code: a.code, cle: '', lot: '', prevu: null})));
  return l.map(x => Object.assign(x, {k: x.nom + '|' + x.lot}));
}
const dernierPartage = t => ((DONNEES || {}).dernieres || []).find(x => x.lot === 'PREMIX' && x.date < t.date && (x.lots || []).some(l => PARTS.some(p => p[0] === l.code)));
const totalGrille = (t, f) => lignesDe(t).reduce((s, x) => s + (nombre((f.v || {})[x.k]) || 0), 0);

function heureHtml(f) {
  return `<label class="hi-champ">À quelle heure ?<input type="time" data-k="heure" value="${esc(f.heure || '')}"></label>
    <div class="hi-2">${bouton('precis', 'Heure exacte', {v: 'non', on: f.estimee === 'non'})}${bouton('precis', 'À peu près', {v: 'oui', on: f.estimee === 'oui'})}</div>`;
}
function panneau(t, f) {
  const fin = `<p class="hi-err" role="alert">${esc(f.erreur || '')}</p>`;
  if (f.choix === 'prevu') return `<div class="hi-pan">${heureHtml(f)}${fin}${bouton('envoyer', 'Envoyer « comme prévu »', {p: true})}</div>`;
  if (f.choix === 'rien') return `<div class="hi-pan"><p><b>Rien n'a été distribué ce jour-là ?</b></p>${fin}${bouton('envoyer', 'Oui, rien', {p: true})}</div>`;
  if (f.choix !== 'autres') return '';
  const l = lignesDe(t), p = t.proposition, v = f.v || {};
  const noms = new Set(l.map(x => x.nom));
  const reste = ((DONNEES || {}).aliments || []).filter(a => !noms.has(a.nom));
  let h = l.map(x => `<div class="hi-al-s"><label class="hi-champ">${esc(x.nom)}${x.lot ? ' · ' + esc(NOM_LOT[x.lot] || x.lot) : ''}, kg<input type="text" inputmode="decimal" autocomplete="off" data-al="${esc(x.k)}" value="${esc(v[x.k] || '')}"></label>${x.prevu !== null ? bouton('prevu', 'Prévu : ' + kg(x.prevu), {v: x.k}) : ''}</div>`).join('');
  if (!l.length) h += '<p class="hi-n orange">Ajoute les aliments un par un.</p>';
  if (reste.length) h += `<label class="hi-champ">Ajouter un aliment<select data-k="ajout"><option value="">Choisir…</option>${reste.map(a => `<option value="${esc(a.code)}">${esc(a.nom)}</option>`).join('')}</select></label>`;
  h += `<p class="hi-tot">Total : <b>${kg(totalGrille(t, f))}</b> kg</p>`;
  if (t.lot === 'VL_BREHAND') h += `<label class="hi-champ">Dont pour ${prepaNom(t.date)}, kg${p && p.prepaKg > 0 ? ` (prévu : ${kg(p.prepaKg)} ; 0 si rien)` : ' (vide si rien)'}<input type="text" inputmode="decimal" autocomplete="off" data-k="prepa" value="${esc(f.prepa || '')}"></label>`;
  if (t.lot === 'PREMIX' && !p) {
    const d = dernierPartage(t);
    h += `<p><b>Partage entre les lots</b>, en kg servis</p>${PARTS.map(([c, n]) => `<label class="hi-champ">${n}<input type="text" inputmode="decimal" autocomplete="off" data-part="${c}" value="${esc((f.parts || {})[c] || '')}"></label>`).join('')}${d ? bouton('parts', 'Comme le ' + jm(d.date)) : ''}`;
  }
  if (t.lot !== 'VL_BREHAND' && !p) h += `<p><b>Pour combien de jours ?</b></p><div class="hi-5">${['1', '1,5', '2', '2,5', '3'].map(j => bouton('duree', j, {v: j, on: f.duree === j})).join('')}</div>`;
  return `<div class="hi-pan">${h}${heureHtml(f)}<p class="mut">Noté à ton nom (${esc(qui())}) : l'appli ne sait pas encore noter un autre chargeur.</p>${fin}${bouton('envoyer', 'Envoyer ces kilos', {p: true})}</div>`;
}
const ETATS = {envoi: ['bleu', 'J\'envoie…'], parti: ['vert', 'Envoyé, c\'est noté.'], garde: ['orange', 'Gardé sur ce téléphone, pas encore parti.'], deja: ['bleu', 'Déjà notée entre-temps : rien n\'est envoyé.']};
function question(t, m) {
  const k = cle(t), s = m[k], f = F[k] || {}, p = t.proposition;
  const tete = `<div class="card hi-q" data-cle="${esc(k)}"><p class="hi-phrase">${esc(t.question)}</p>`;
  if (f.deja) return tete + `<p class="hi-n bleu" role="status">${ETATS.deja[1]}</p></div>`;
  if (PLUS_TARD.has(k)) return tete + `<p class="hi-n">Plus tard.</p>${bouton('revenir', 'Répondre maintenant')}</div>`;
  if (s && s.etat !== 'refus') { const e = ETATS[s.etat] || ETATS.garde; return tete + `<p class="hi-n ${e[0]}" role="status">${esc(s.quoi)} ${e[1]}</p></div>`; }
  return tete + (s ? `<p class="hi-n rouge">Refusé par le serveur : ${esc(s.erreur)} Réponds à nouveau.</p>` : '')
    + (p ? `<p>Prévu (commande de ce jour) : <b>${p.total ? kg(p.total) + ' kg' : ''}</b><br><small>${esc(p.lignes.map(x => (x.aliment || x.nom || x.code) + ' ' + kg(x.kg)).join(' · '))}</small></p>` : '')
    + `<div class="hi-choix">${p ? bouton('choix', 'Comme prévu', {v: 'prevu', on: f.choix === 'prevu'}) : ''}${bouton('choix', 'D\'autres kilos', {v: 'autres', on: f.choix === 'autres'})}${bouton('choix', 'Rien ce jour-là', {v: 'rien', on: f.choix === 'rien'})}${bouton('tard', 'Plus tard')}</div>${panneau(t, f)}</div>`;
}
function dessinerRattrapage() {
  const z = EL && EL.querySelector('.hi-ratt'); if (!z) return;
  if (!RATT) {
    const gardees = Object.values(envois()).filter(s => s.etat !== 'parti').length;
    z.innerHTML = (gardees ? `<p class="hi-n orange">${gardees} réponse${gardees > 1 ? 's' : ''} sur ce téléphone, pas encore partie${gardees > 1 ? 's' : ''}.</p>` : '')
      + bouton('completer', 'Compléter les jours qui manquent', {c: 'hi-large'});
    return;
  }
  if (ETAT_R === 'vieux') { z.innerHTML = CTX.carteMajServeur('les trous ne sont pas demandés.'); return; }
  const panne = ETAT_R ? `<p class="hi-n orange">${esc(ETAT_R)}</p>${bouton('relire', 'Réessayer')}` : '';
  if (!DONNEES) { z.innerHTML = '<h3>À compléter</h3>' + (panne || '<p class="mut">Je regarde s\'il manque des jours…</p>'); return; }
  const m = envois(), tous = manques();
  SERIE = SERIE.filter(k => tous.some(t => cle(t) === k) || m[k] || (F[k] || {}).deja);
  /* une question répondue reste affichée jusqu'à la série suivante */
  const garderTrou = t => { (F[cle(t)] = F[cle(t)] || {}).trou = t; };
  if (!SERIE.length) SERIE = tous.filter(t => !traite(cle(t), m)).slice(0, PAR_SERIE).map(cle);
  const serie = SERIE.map(k => { const t = tous.find(x => cle(x) === k) || (F[k] || {}).trou || (m[k] && m[k].trou); if (t) garderTrou(t); return t; }).filter(Boolean);
  const suite = tous.filter(t => !SERIE.includes(cle(t)) && !traite(cle(t), m));
  const finie = serie.every(t => traite(cle(t), m) || (F[cle(t)] || {}).deja);
  const estimes = DONNEES.trous.filter(t => t.type === 'estimé' && LOTS[t.lot]);
  /* gardées sur le téléphone et hors de la série */
  const attente = Object.entries(m).filter(([k, s]) => !SERIE.includes(k) && s.etat !== 'parti').length;
  z.innerHTML = `<h3>À compléter</h3>${panne}`
    + (attente ? `<p class="hi-n orange">${attente} réponse${attente > 1 ? 's' : ''} gardée${attente > 1 ? 's' : ''} sur ce téléphone, pas encore partie${attente > 1 ? 's' : ''}.</p>` : '')
    + (serie.length ? serie.map(t => question(t, m)).join('') : suite.length ? '' : '<div class="card"><p>Aucune question.</p></div>')
    + (finie && suite.length ? bouton('suite', `Les ${Math.min(PAR_SERIE, suite.length)} suivantes (${suite.length} en tout)`, {p: true, c: 'hi-large'}) : '')
    + (estimes.length ? `<div class="card hi-est"><h3>Déjà notées, estimées</h3><p class="mut">Ne les note pas une 2e fois : elles compteraient double. L'appli ne sait pas encore les confirmer.</p>${estimes.map(t => `<div class="hi-el"><span><b>${esc(jourFr(t.date))}</b>, ${esc(LOTS[t.lot][3])} : déjà notée, estimée</span>${bouton('voir', 'Voir', {v: cle(t)})}</div>`).join('')}</div>` : '');
}

/* ---------- la réponse ---------- */
/* → {action, d, quoi} ou {erreur} */
function preparer(t) {
  const f = F[cle(t)], p = t.proposition;
  if (f.choix === 'rien') return {action: 'historique.rien', d: {id: numero('rien', t), date: t.date, lot: t.lot, motif: ''}, quoi: 'Rien ce jour-là.'};
  if (!/^\d{1,2}:\d\d$/.test(f.heure || '')) return {erreur: 'Mets l\'heure de la distribution.'};
  if (!f.estimee) return {erreur: 'Touche « Heure exacte » ou « À peu près ».'};
  const prevu = f.choix === 'prevu';
  const d = {id: numero('rat', t), date: t.date, heure: f.heure, heureEstimee: f.estimee === 'oui', lot: t.lot, origine: prevu ? 'estimé' : 'confirmé', sansPlan: true};
  const ligne = (x, k) => {
    const o = {aliment: x.nom, kg: k};
    if (x.code) o.code = x.code; if (x.cle) o.cle = x.cle; if (x.lot) o.lot = x.lot;
    if (Number(x.ms) >= 5 && Number(x.ms) <= 100) o.ms = Number(x.ms);
    return o;
  };
  const l = lignesDe(t);
  if (prevu) {
    d.lignes = l.filter(x => x.prevu > 0).map(x => ligne(x, x.prevu));
    if (p.prepaKg !== undefined && t.lot === 'VL_BREHAND') d.prepaKg = p.prepaKg;
  } else {
    const v = f.v || {}, vides = l.filter(x => nombre(v[x.k]) === null);
    if (!l.length) return {erreur: 'Ajoute au moins un aliment.'};
    if (vides.length) return {erreur: 'Remplis « ' + vides[0].nom + ' » (0 si pas mis).'};
    d.lignes = l.map(x => ligne(x, nombre(v[x.k]))).filter(x => x.kg > 0);
    if (t.lot === 'VL_BREHAND') {
      const vide = !String(f.prepa || '').trim(), pk = vide ? 0 : nombre(f.prepa);
      if (pk === null || (vide && p && p.prepaKg > 0)) return {erreur: 'Combien pour ' + prepaNom(t.date) + ' ? (0 si rien)'};
      d.prepaKg = pk;
    }
    if (t.lot === 'PREMIX' && !p) {
      const parts = {}; let s = 0;
      for (const [c] of PARTS) {
        const brut = String((f.parts || {})[c] || '').trim(), n = brut ? nombre(brut) : 0;
        if (n === null) return {erreur: 'Partage entre les lots : des chiffres seulement.'};
        if (n > 0) { parts[c] = n; s += n; }
      }
      if (!s) return {erreur: 'Dis combien chaque lot a reçu.'};
      Object.keys(parts).forEach(c => { parts[c] /= s; });
      d.repartition = parts;
    }
    if (t.lot !== 'VL_BREHAND' && !p && !f.duree) return {erreur: 'Touche le nombre de jours.'};
  }
  if (t.lot !== 'VL_BREHAND') { if (p && p.jours) d.jours = p.jours; else if (!p) d.jours = nombre(f.duree); }
  const total = Math.round(d.lignes.reduce((s, x) => s + x.kg, 0) * 10) / 10;
  if (!(total > 0)) return {erreur: 'Aucun aliment avec un poids.'};
  if (total > 12000) return {erreur: 'Trop lourd : ' + kg(total) + ' kg. Vérifie les poids.'};
  if (d.prepaKg > total) return {erreur: 'La part de la prépa est plus grande que le total.'};
  d.total = total;
  return {action: 'melangeuse.declarer', d, quoi: (prevu ? 'Comme prévu' : 'D\'autres kilos') + ', ' + kg(total) + ' kg.'};
}
async function partir(k, s) {
  const corps = Object.assign({}, s.d, {_ecriture: true, _id: s._id});
  ENCOURS.add(k);
  try {
    const r = await CTX.api(s.action, corps);
    noter(k, Object.assign(s, {etat: r && r.enAttente ? 'garde' : 'parti', erreur: ''}));
  } catch (e) {
    let garde = false;
    if (absente(e)) { try { await CTX.api(s.action, Object.assign(corps, {_file: true})); garde = true; } catch (x) { e = x; } }
    if (garde) noter(k, Object.assign(s, {etat: 'garde', erreur: ''}));
    else { noter(k, null); (F[k] = F[k] || {}).erreur = 'Pas envoyé : ' + (e.message || e); }
  }
  ENCOURS.delete(k);
}
async function repondre(k) {
  const t = manques().find(x => cle(x) === k) || (F[k] || {}).trou;
  if (!t || ENCOURS.has(k)) return;
  const f = F[k], x = preparer(t);
  if (x.erreur) { f.erreur = x.erreur; dessinerRattrapage(); return; }
  f.erreur = '';
  const s = {_id: x.d.id, action: x.action, d: x.d, quoi: x.quoi, etat: 'envoi', trou: t};
  ENCOURS.add(k); noter(k, s); dessinerRattrapage();
  /* avec du réseau : le trou est-il toujours là ? (noté entre-temps par un autre chemin = on n'envoie rien) */
  if (CTX.enLigne()) {
    try {
      const trous = await lireTrousSansMenage();
      DONNEES.trous = trous;
      if (!trous.some(y => y.type === 'manque' && cle(y) === k)) { noter(k, null); f.deja = true; ENCOURS.delete(k); dessinerRattrapage(); chercher(); return; }
    } catch (e) {}
  }
  await partir(k, s);
  dessinerRattrapage();
  if ((envois()[k] || {}).etat === 'parti') chercher();
}
const lireTrousSansMenage = async () => ((await CTX.api('historique.trous', {})) || {}).trous || [];

/* ---------- les touches ---------- */
function clic(e) {
  const b = e.target.closest('[data-f]'); if (!b || !EL.contains(b)) return;
  const fa = b.dataset.f, v = b.dataset.v;
  if (fa === 'jour') { VUE.du = VUE.au = v; chercher(); return; }
  if (fa === 'lot') { VUE.lot = v; chercher(); return; }
  if (fa === 'encore') { chercher(); return; }
  if (!estKevin(CTX)) return;
  if (fa === 'completer') { RATT = true; chargerRattrapage(); return; }
  if (fa === 'relire') { chargerRattrapage(); return; }
  if (fa === 'suite') { SERIE = []; dessinerRattrapage(); return; }
  if (fa === 'voir') { const [d, l] = v.split('|'); VUE = {du: d, au: d, lot: l}; chercher(); EL.scrollIntoView(); return; }
  const carte = b.closest('.hi-q'); if (!carte) return;
  const k = carte.dataset.cle, f = F[k] = F[k] || {}, t = manques().find(x => cle(x) === k) || f.trou;
  if (fa === 'choix') { f.choix = v; f.erreur = ''; }
  else if (fa === 'tard') { PLUS_TARD.add(k); }
  else if (fa === 'revenir') { PLUS_TARD.delete(k); }
  else if (fa === 'precis') f.estimee = v;
  else if (fa === 'duree') f.duree = v;
  else if (fa === 'prevu') { const l = lignesDe(t).find(x => x.k === v); (f.v = f.v || {})[v] = String(l.prevu).replace('.', ','); }
  else if (fa === 'parts') {
    f.parts = {}; (dernierPartage(t).lots || []).forEach(l => { if (PARTS.some(p => p[0] === l.code)) f.parts[l.code] = String(l.kg); });
  } else if (fa === 'envoyer') { repondre(k); return; }
  dessinerRattrapage();
}
function saisie(e) {
  const i = e.target;
  if (i.closest('.hi-date')) { if (e.type === 'change' && /^\d{4}-\d\d-\d\d$/.test(i.value)) { VUE.du = VUE.au = i.value; chercher(); } return; }
  const carte = i.closest('.hi-q'); if (!carte) return;
  const k = carte.dataset.cle, f = F[k] = F[k] || {};
  if (i.dataset.al !== undefined) {
    (f.v = f.v || {})[i.dataset.al] = i.value;
    const t = manques().find(x => cle(x) === k) || f.trou; carte.querySelector('.hi-tot b').textContent = kg(totalGrille(t, f));
  } else if (i.dataset.part) (f.parts = f.parts || {})[i.dataset.part] = i.value;
  else if (i.dataset.k === 'ajout') {
    const a = (DONNEES.aliments || []).find(x => x.code === i.value);
    if (a && e.type === 'change') { (f.plus = f.plus || []).push(a); dessinerRattrapage(); }
  } else if (i.dataset.k) f[i.dataset.k] = i.value;
}
/* la file du socle a envoyé, refusé ou abandonné une réponse */
['envoye', 'refuse', 'abandon'].forEach(quoi => document.addEventListener('arvorik:' + quoi, e => {
  const d = e.detail || {}, x = Object.entries(envois()).find(([, s]) => s._id === d._id);
  if (!x) return;
  noter(x[0], quoi === 'abandon' ? null : Object.assign(x[1], {etat: quoi === 'envoye' ? 'parti' : 'refus', erreur: d.erreur || ''}));
  if (EL && EL.isConnected) { dessinerRattrapage(); if (quoi === 'envoye') chercher(); }
}));

/* ---------- l'écran ---------- */
function rendre(el, ctx) {
  CTX = ctx;
  const q = ctx.params || {}, demande = q.t !== undefined && q.t !== T_OUVERT;
  if (demande) {   // venu de « Dis ou écris » : tout est rempli
    T_OUVERT = q.t;
    const du = q.du || '', au = q.au || du;
    VUE = {du: du && au < du ? au : du, au: du && au < du ? du : au, lot: LOTS[q.lot] ? q.lot : ''};
  } else if (!ctx.redessin) VUE = {du: ctx.aujourdhui, au: ctx.aujourdhui, lot: ''};
  if (!ctx.redessin) { SERIE = []; Object.keys(F).forEach(k => delete F[k]); RATT = false; }
  if (q.rattrapage && (demande || !ctx.redessin)) RATT = true;
  const zone = document.createElement('div'); zone.className = 'hi';
  zone.innerHTML = `<h2>Ce qui a été distribué</h2><div class="hi-jours" role="group" aria-label="Jour"></div><div class="hi-lotsc" role="group" aria-label="Lot"></div>
    <div class="hi-rep" aria-live="polite"></div>${estKevin(ctx) ? '<div class="hi-ratt"></div>' : ''}`;
  el.replaceChildren(zone); EL = zone;
  zone.addEventListener('click', clic); zone.addEventListener('input', saisie); zone.addEventListener('change', saisie);
  /* sans demande : aucun appel de plus ; les envois coupés repartent quand même (même numéro) */
  const suite = !estKevin(ctx) ? null : RATT ? chargerRattrapage() : (dessinerRattrapage(), verifierEnvois().then(dessinerRattrapage));
  return Promise.all([chercher(), suite]);
}

A.historique = A.modules.historique = {
  titre: 'Ce qui a été distribué',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  groupe: 'alim',
  roles: ['kevin', 'salarie', 'chauffeur'],   // lecture pour tous ; le rattrapage reste à Kevin (le serveur le vérifie aussi)
  enAttendant: 'l\'écran Mélangeuse marche comme avant.',
  tuile: () => ({titre: 'Ce qui a été distribué', sous: 'un jour, un lot', etat: 'ok'}),
  decrireSaisie: (action, d) => action === 'historique.rien' && d.date ? 'Rien distribué le ' + jm(d.date) : '',
  rendre
};
})();
