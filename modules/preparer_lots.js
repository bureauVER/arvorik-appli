/* PRÉMIX ET PLÉMY : les onglets de l'écran « Préparer » (refonte rations, vague 2). Kevin et responsables.
   - AUCUNE recette, aucun gramme, aucun effectif ici : tout vient de lots.etat (le serveur dit aussi quels box en sont).
   - AUCUN calcul de ration ici : premix et joursPour du moteur. L'entrée et la sortie de premix partent telles quelles.
   - Sans réseau : calcul sur la dernière lecture, datée ; la commande est gardée et part une seule fois (même _id).
   - Rien ne part sans un toucher ; seul Kevin envoie et garde un réglage. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
const CLE = 'arvorik_lots_v1', CLE_ETAT = 'arvorik_lots_etat_v1', CLE_EFF = 'arvorik_effectifs_v1';
const M = () => window.ARV_MOTEUR || {};
const ROUTE = /^(envoi|parti|garde|vieux)$/;
const ATTEND = /^(envoi|garde|vieux)$/;
const TITRES = {PREMIX: 'Prémix génisses et taries', GEN_PLEMY: 'Génisses Plémy'};

let CTX = null, EL = null, LOT = 'PREMIX', ETAT = null, ERR = '', LU = '', R = null, MEM = null, SACS = {}, occupe = false;
const SAISIE = {}, VUES = new WeakSet(), ENCOURS = new Set();

/* ---------- petits outils ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const nombre = s => { if (typeof s === 'number') return isFinite(s) && s >= 0 ? s : null; const t = String(s ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
/* pour le moteur : vide reste vide, illisible reste illisible (il le refuse) */
const lu = s => String(s ?? '').trim() === '' ? '' : nombre(s) ?? 'illisible';
const fr = (n, d = 1) => (Math.round(Number(n) * 10 ** d) / 10 ** d).toLocaleString('fr-FR', {maximumFractionDigits: d});
const kg = n => fr(n);
const texte = n => String(n ?? '').replace('.', ',');
const jourIso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const auj = () => jourIso(new Date());
const plusJours = n => { const d = new Date(); d.setDate(d.getDate() + n); return jourIso(d); };
const hNow = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const nomJour = iso => new Date(iso + 'T12:00').toLocaleDateString('fr-FR', {weekday: 'long'});
const jjmm = d => String(d).slice(8, 10) + '/' + String(d).slice(5, 7);
const hFr = s => { const m = /(\d{1,2}):(\d\d)/.exec(String(s || '').slice(-5)); return m ? Number(m[1]) + ' h ' + m[2] : ''; };
const quand = d => { const iso = jourIso(d); return (iso === auj() ? "aujourd'hui" : iso === plusJours(1) ? 'demain' : nomJour(iso) + ' ' + jjmm(iso)) + ' à ' + d.getHours() + ' h ' + pad(d.getMinutes()); };
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle) || 'null') || defaut; } catch (e) { return defaut; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) {} };
const qui = () => ((CTX && CTX.utilisateur) || {}).prenom || '';
const estKevin = () => /^(kevin|admin)$/.test(((CTX && CTX.utilisateur) || {}).role || '');
const enLigne = () => !CTX.enLigne || CTX.enLigne();
const note = (n, t, attr) => `<p class="pp-n ${n}" role="status"${attr || ''}>${esc(t)}</p>`;
const b = (f, t, o = {}) => `<button type="button" class="pp-b${o.p ? ' p' : ''}${o.c ? ' ' + o.c : ''}" data-f="${f}"${o.v !== undefined ? ` data-v="${esc(o.v)}"` : ''}${o.on !== undefined ? ` aria-pressed="${!!o.on}"` : ''}${o.off ? ' disabled' : ''}>${t}</button>`;
const champ = (attr, titre, val, type) => `<label class="pp-champ">${titre}<input type="${type || 'text'}"${type ? '' : ' inputmode="decimal"'} autocomplete="off" ${attr} value="${esc(val)}"></label>`;

/* ---------- ce qui est tapé à l'écran, par onglet (oublié le lendemain) ---------- */
function saisie() {
  let s = SAISIE[LOT];
  if (!s || s.date !== auj()) s = SAISIE[LOT] = {date: auj(), jours: null, fin: '', heure: '08:00', marge: '', lots: {}, mode: '', items: []};
  return s;
}
function demander(d) {
  if (!d || VUES.has(d) || (d.lot && d.lot !== LOT)) return;
  VUES.add(d);
  const s = saisie(), doute = new Set(d.incertains || []);
  if (d.jours > 0 && !doute.has('jours')) { s.jours = d.jours; s.fin = ''; }
  if (d.cible && !doute.has('cible')) { s.fin = String(d.cible).slice(0, 10); s.heure = String(d.cible).slice(11, 16) || s.heure; s.jours = null; }
  if ((d.stocks || []).length) { s.mode = 'reste'; s.items = d.stocks.map(x => ({code: x.code || '', kg: doute.has('stocks') || x.kg === null || x.kg === undefined ? '' : texte(x.kg)})); }
}

/* ---------- ce que ce téléphone a envoyé aujourd'hui ---------- */
function mem() {
  if (!MEM) MEM = lire(CLE, null);
  if (!MEM || MEM.date !== auj() || MEM.qui !== qui()) MEM = {date: auj(), qui: qui(), cmd: {}, regle: {}};
  return MEM;
}
const retenir = () => ecrire(CLE, MEM);
const suivis = () => { const m = mem(); return Object.values(m.cmd).concat(Object.values(m.regle)); };
async function envoyer(action, d, x) {
  const corps = Object.assign({}, d, {_ecriture: true, _id: x._id});
  let rep = null;
  x.etat = 'envoi'; x.erreur = ''; x.repart = {action, d}; ENCOURS.add(x._id); retenir();
  try {
    const r = await CTX.api(action, corps);
    x.etat = r && r.enAttente ? 'garde' : 'parti';
    if (x.etat === 'parti') rep = r;
  } catch (e) {
    x.etat = 'echec'; x.erreur = e.message || String(e);
    if (CTX.actionAbsente && CTX.actionAbsente(e)) {
      try { await CTX.api(action, Object.assign({}, corps, {_file: true})); x.etat = 'vieux'; x.erreur = ''; } catch (y) { x.erreur = y.message || String(y); }
    }
  }
  ENCOURS.delete(x._id); delete x.repart; x.heure = hNow(); retenir();
  return rep;
}
function suivre(d, etat) {
  if (!d || !d._id || !CTX) return;
  const x = suivis().find(y => y._id === d._id); if (!x) return;
  x.etat = etat; x.erreur = etat === 'refus' ? String(d.erreur || '') : ''; x.heure = hNow(); retenir();
  if (EL && EL.isConnected) majResultat();
}
if (typeof document !== 'undefined' && document.addEventListener)
  [['envoye', 'parti'], ['refuse', 'refus'], ['reessai', 'garde'], ['abandon', 'laisse']].forEach(([ev, etat]) => document.addEventListener('arvorik:' + ev, e => suivre(e.detail, etat)));
async function verifier() {
  if (!CTX.saisiesGardees) return;
  try {
    const g = new Map((await CTX.saisiesGardees()).map(x => [x._id, x]));
    suivis().forEach(x => { if (!/^(garde|vieux|refus)$/.test(x.etat)) return; const y = g.get(x._id); if (!y) x.etat = x.etat === 'refus' ? 'laisse' : 'parti'; else { x.etat = y.refus ? 'refus' : x.etat === 'vieux' ? 'vieux' : 'garde'; x.erreur = y.refus || ''; } });
    /* appli fermée pendant l'envoi : le même _id repart, le serveur ne le compte qu'une fois */
    for (const x of suivis()) if (x.etat === 'envoi' && x.repart && !ENCOURS.has(x._id)) { if (g.has(x._id)) x.etat = 'garde'; else await envoyer(x.repart.action, x.repart.d, x); }
    retenir();
  } catch (e) {}
}

/* ---------- la lecture du serveur ---------- */
const gardee = lot => { const x = lire(CLE_ETAT, {})[lot]; return x && x.qui === qui() ? x : null; };
function garder(lot, r) { if (CTX.demo || !enLigne()) return; const t = lire(CLE_ETAT, {}); t[lot] = {qui: qui(), le: auj() + ' ' + hNow(), r}; ecrire(CLE_ETAT, t); }
async function charger() {
  const lot = LOT, avant = JSON.stringify([ETAT, ERR]);
  let etat = null, err = '';
  try {
    const r = await CTX.api('lots.etat', {lot});
    if (r && Array.isArray(r.lots)) { etat = r; garder(lot, r); }
    else err = 'Le serveur n\'a pas donné les lots.';
  } catch (e) { err = CTX.actionAbsente && CTX.actionAbsente(e) ? 'Le serveur n\'est pas encore à jour : cet écran attend la mise à jour.' : 'Pas de lecture du serveur : ' + (e.message || e); }
  if (LOT !== lot) return false;
  const g = gardee(lot);
  ETAT = etat || (g && g.r) || null; ERR = err; LU = g ? g.le : '';
  return avant !== JSON.stringify([ETAT, ERR]);
}
/* le poids d'un sac, s'il est rempli dans les stocks ; sinon on reste en kg */
async function chargerSacs() {
  try { const r = await CTX.api('stocks.etat', {}); ((r && r.silos) || []).forEach(s => { if (Number(s.poids_sac_kg) > 0) (s.codes || []).forEach(c => { SACS[c] = Number(s.poids_sac_kg); }); }); } catch (e) {}
}

/* ---------- les lots : serveur, puis réglage pas encore parti, puis ce qui est tapé ---------- */
function effectifDe(l) {
  const m = lire(CLE_EFF, null), s = m && m.date === auj() && m.v && m.v[l.code];
  return s && s.etat !== 'refus' ? s.n : l.effectif;
}
function base(l) {
  const x = mem().regle[l.code];
  const v = x && ATTEND.test(x.etat) ? x.v : l;
  return {kgMS: texte(v.kgMS), paille: texte(v.pailleKg || 0), comprise: !!v.pailleComprise};
}
function valeurs(l) {
  const s = saisie().lots[l.code] || {}, d = base(l);
  return {kgMS: s.kgMS ?? d.kgMS, paille: s.paille ?? d.paille, comprise: s.comprise ?? d.comprise, reste: s.reste ?? ''};
}
const change = l => { const v = valeurs(l), d = base(l); return lu(v.kgMS) !== lu(d.kgMS) || lu(v.paille) !== lu(d.paille) || v.comprise !== d.comprise; };
const msPaille = v => (nombre(v.paille) || 0) * (nombre(ETAT.pailleMs) || 88) / 100;
/* « 10 kg paille comprise · 7,6 hors paille » */
function deuxFacons(v) {
  const n = nombre(v.kgMS); if (n === null) return 'Kg de MS par tête : à remplir.';
  const total = v.comprise ? n : n + msPaille(v), hors = v.comprise ? n - msPaille(v) : n;
  return fr(total, 2) + ' kg paille comprise · ' + fr(hors, 2) + ' hors paille';
}

/* ---------- la durée ---------- */
function duree() {
  const s = saisie();
  if (s.fin) {
    const cible = new Date(s.fin + 'T' + (s.heure || '')).getTime();
    return isNaN(cible) ? 0 : Math.max(0, Math.round((cible - Date.now()) / 864e5 * 1e4) / 1e4);
  }
  return s.jours ?? nombre(ETAT && ETAT.jours) ?? 0;
}

/* ---------- les box de la prépa ne mangent jamais deux fois ----------
   En prépa vêlage ils sont nourris par la mélangeuse des vaches : on ne les compte que les jours où leur mode est « maguelo »,
   et seulement s'ils le sont aujourd'hui (la mélangeuse est distribuée aujourd'hui). Les modes viennent de la lecture du serveur.
   À partir du 02/01/2027 le box 2 suit le box 3, toujours. */
const ENSEMBLE = '2027-01-02';
const dit2 = (noms, quoi) => 'Box ' + noms + ' : ' + quoi;
function joursBox(code, modes, jours, resteH) {
  const debut = Math.max(0, nombre(resteH) || 0) / 24, mode = d => code === 'BOX2' && d < ENSEMBLE ? 'maguelo' : modes[d];
  const out = {n: 0, sur: Math.max(0, jours - debut), sortie: '', quoi: '', inconnu: !mode(auj())};
  if (mode(auj()) === 'maguelo') {
    for (let i = Math.floor(debut); i < jours - 1e-9; i++) {
      const d = plusJours(i), m = mode(d);
      if (m === 'maguelo') out.n += Math.min(i + 1, jours) - Math.max(i, debut);
      else if (!m) out.inconnu = true;
      else if (!out.sortie) { out.sortie = d; out.quoi = m; }
    }
  } else if (!out.inconnu) { out.sortie = auj(); out.quoi = mode(auj()); }
  out.n = Math.round(out.n * 1e4) / 1e4;
  return out;
}
/* ce qu'on dit d'un box qui ne compte pas tous ses jours ; '' = compté en entier */
function phrase(noms, x) {
  const plusieurs = noms !== '3' && noms !== '2', compte = x.n > 0 ? fr(x.n, 2) + (x.n >= 2 ? ' jours' : ' jour') + ' sur ' + fr(x.sur, 2) : 'pas compté' + (plusieurs ? 's' : '');
  if (x.inconnu) return dit2(noms, compte + ', mode ' + (plusieurs ? 'des box' : 'du box ' + noms) + ' pas connu : vérifie avant de distribuer.');
  if (!x.sortie) return '';
  const quoi = x.quoi === 'vl' ? 'en prépa' : 'à l\'arrêt', quand = x.sortie === auj();
  return dit2(noms, compte + ', ' + (plusieurs ? 'ils ' + (quand ? 'sont ' : 'passent ') : 'il ' + (quand ? 'est ' : 'passe ')) + quoi + ' le ' + jjmm(x.sortie) + '.');
}
/* les lots donnés au moteur : un box de la prépa n'y reste que pour ses jours (dits au moteur comme des heures de reste) */
function lotsComptes(jours) {
  const lots = [], dits = [];
  const box3 = ETAT.lots.find(l => l.code === 'BOX3'), b2 = ETAT.lots.find(l => l.code === 'BOX2');
  ETAT.lots.forEach(l => {
    const v = valeurs(l), x = {code: l.code, nom: l.nom, effectif: effectifDe(l), kgMS: lu(v.kgMS), pailleKg: lu(v.paille), pailleComprise: v.comprise, resteH: lu(v.reste)};
    /* le box 2 prend les modes du box 3 (ou les siens, que le serveur à jour envoie pareils) */
    const modes = l.code === 'BOX3' ? l.modes || {} : l.code === 'BOX2' ? l.modes || (box3 && box3.modes) : null;
    if (modes && jours > 0 && x.resteH !== 'illisible') {
      const r = joursBox(l.code, modes, jours, x.resteH);
      dits.push({code: l.code, r});
      if (!(r.n > 0)) return;
      if (r.n < r.sur - 1e-9) { x.resteReelH = x.resteH || 0; x.resteH = (jours - r.n) * 24; }
    }
    lots.push(x);
  });
  const textes = {};
  dits.forEach(d => { const k = JSON.stringify(d.r); (textes[k] = textes[k] || {r: d.r, n: []}).n.push(d.code.slice(3)); });
  let dit = Object.values(textes).map(t => {
    const deux = t.n.length > 1 || (t.n[0] === '3' && (t.r.sortie || auj()) >= ENSEMBLE && !b2);
    return phrase(deux ? '2 et 3' : t.n[0], t.r);
  }).filter(Boolean).join(' ');
  /* serveur d'avant : il met encore le box 2 dans le prémix quand le box 3 est en prépa. On ne devine pas : on le dit. */
  if (auj() >= ENSEMBLE && b2 && !box3 && !b2.modes && effectifDe(b2) > 0) dit = 'Box 2 compté dans le prémix, box 3 non. Vérifie : s\'il mange déjà avec les vaches, mets son nombre à 0.';
  return {lots, dit};
}

/* ---------- le calcul : tout vient du moteur ---------- */
const aliments = () => (ETAT.recette || []).concat(ETAT.mineraux || []);
function entree() {
  const s = saisie();
  const e = {recette: ETAT.recette, mineraux: ETAT.mineraux || [],
    lots: lotsComptes(duree()).lots,
    pailleMs: ETAT.pailleMs, jours: duree(), margePct: lu(s.marge), dureeMax: ETAT.dureeMax, plafonds: ETAT.plafonds || {}};
  const q = s.items.filter(x => x.code && nombre(x.kg) !== null).map(x => ({code: x.code, kg: nombre(x.kg)}));
  if (q.length && s.mode === 'reste') e.stocks = Object.fromEntries(q.map(x => [x.code, x.kg]));
  if (q.length && s.mode === 'trop') e.pesees = q;
  return e;
}
function calculer() {
  if (typeof M().premix !== 'function') return {ok: false, message: 'Le calcul n\'est pas chargé : ferme l\'appli et rouvre-la.'};
  if (!ETAT) return {ok: false, message: 'Rien n\'est arrivé du serveur. Ouvre l\'écran avec du réseau une fois.'};
  if (!(ETAT.recette || []).length) return {ok: false, message: 'Pas de recette enregistrée : pas de calcul.'};
  const e = entree(), p = M().premix(e);
  return Object.assign({entree: e, box3: lotsComptes(e.jours).dit}, p);
}
const signature = p => JSON.stringify([p.entree.jours, p.lignes.map(l => [l.code, l.kg]), p.tournee]);
const bloque = p => !p.ok ? 'rien' : p.alertes.some(a => a.code === 'PLAFOND_MAX') ? 'Trop lourd pour la mélangeuse : rien ne part.' : !(p.total > 0) ? 'Rien à charger.' : '';

/* ---------- envoyer ---------- */
const nomLot = code => (ETAT.lots.find(l => l.code === code) || {}).nom || code;
async function commander() {
  const p = R; if (occupe || !estKevin() || bloque(p)) return;
  const lot = LOT, id = 'L' + nid();
  const d = {id, lot, jours: p.entree.jours, entree: p.entree, lignes: p.lignes, tournee: p.tournee, total: p.total};
  const message = {titre: TITRES[lot] + ', ' + fr(p.entree.jours, 2) + ' j', total: p.total, lignes: p.lignes.map(l => ({nom: l.nom, kg: l.kg})),
    tournee: p.tournee.map(t => ({etape: t.etape, nom: t.lot ? nomLot(t.lot) : '', kg: t.kg}))};
  const x = mem().cmd[lot] = {_id: id, etat: 'envoi', total: p.total, sig: signature(p), message};
  occupe = true; retenir(); majResultat();
  try {
    const rep = await envoyer('lots.commander', d, x);
    if (rep && A.melPont && A.melPont.poserPlan) A.melPont.poserPlan(rep);
  } finally { occupe = false; }
  majResultat();
}
async function reglerPourDeBon(code) {
  const l = ETAT.lots.find(y => y.code === code); if (!l || !estKevin()) return;
  const v = valeurs(l), kgMS = nombre(v.kgMS), paille = nombre(v.paille || 0);
  if (kgMS === null || paille === null) return;
  const lot = LOT, s = saisie(), id = 'G' + nid();
  const x = mem().regle[code] = {_id: id, etat: 'envoi', v: {kgMS, pailleKg: paille, pailleComprise: v.comprise}};
  const reste = (s.lots[code] || {}).reste;
  s.lots[code] = {reste};
  retenir(); redessiner();
  const rep = await envoyer('lots.regler', {id, codeLot: code, kgMS, pailleKg: paille, pailleComprise: v.comprise, du: auj()}, x);
  if (rep && Array.isArray(rep.lots)) { garder(lot, rep); if (LOT === lot) ETAT = rep; }
  if (x.etat === 'echec') s.lots[code] = {kgMS: texte(kgMS), paille: texte(paille), comprise: v.comprise, reste};
  if (EL.isConnected) redessiner();
}

/* ---------- dessin ---------- */
function htmlTete() {
  const out = [];
  if (ERR) out.push(note('orange', ERR));
  if (ETAT && (ERR || !enLigne() || ETAT.date !== auj())) out.push(note('orange', 'Calcul sur la dernière lecture, du ' + (LU && LU.slice(0, 10) === ETAT.date ? jjmm(LU) + ' à ' + hFr(LU) : jjmm(ETAT.date)) + '.', ' data-lecture="1"'));
  ((ETAT && ETAT.manque) || []).forEach(t => out.push(note('orange', t)));
  ((ETAT && ETAT.alertes) || []).forEach(a => out.push(note('orange', a.texte || '')));
  const c = ETAT && ETAT.commande, x = mem().cmd[LOT];
  if (c && c.total > 0 && !(x && x._id === c.id)) out.push(note('bleu', 'Déjà envoyée au chauffeur : ' + kg(c.total) + ' kg, le ' + jjmm(c.date) + ' à ' + hFr(c.heure) + '. Envoyer à nouveau la remplace.'));
  if (ETAT && ETAT.tient && ETAT.tient.fin) out.push(`<p class="pp-pt">La dernière distribuée tient jusqu'à ${esc(quand(new Date(ETAT.tient.fin)))}.</p>`);
  return out.join('');
}
function htmlLot(l) {
  const v = valeurs(l), a = `data-lot-code="${esc(l.code)}"`;
  return `<div class="pp-carte pl-lot" ${a}><div class="pl-eff"></div>
    <div class="pp-2">${champ(a + ' data-k="kgMS"', 'Kg de MS par tête', v.kgMS)}${champ(a + ' data-k="paille"', 'Paille par tête (kg brut)', v.paille)}</div>
    <p class="pl-ms">${esc(deuxFacons(v))}</p>
    <div class="pp-2">${b('facon', v.comprise ? 'Dire hors paille' : 'Dire paille comprise', {v: l.code})}${champ(a + ' data-k="reste"', 'Il lui reste (heures)', v.reste)}</div>
    <div class="pl-garde" data-garde="${esc(l.code)}">${htmlGarde(l)}</div></div>`;
}
function htmlGarde(l) {
  const x = mem().regle[l.code], s = saisie().lots[l.code] || {};
  let h = '';
  if (x && ATTEND.test(x.etat)) h += note('orange', x.etat === 'envoi' ? 'J\'enregistre le réglage…' : 'Réglage gardé sur le téléphone, pas encore parti.');
  if (x && x.etat === 'echec' || x && x.etat === 'refus') h += note('rouge', 'Réglage pas enregistré : ' + x.erreur);
  if (!change(l)) return h;
  if (s.une) return h + '<p class="pp-pt">Changé pour cette fois seulement.</p>';
  if (!estKevin()) return h + '<p class="pp-pt">Changé à l\'écran seulement.</p>';
  return h + `<div class="pp-2">${b('une', 'Seulement cette fois', {v: l.code})}${b('toujours', 'À partir d\'aujourd\'hui', {v: l.code})}</div>`;
}
function htmlDuree() {
  const s = saisie(), j = duree();
  let h = `<div class="pp-carte"><h3>Pour combien de jours ?</h3><div class="pp-3">${[0.5, 1, 1.5, 2, 2.5, 3].map(n => b('jours', (n === 0.5 ? '½' : fr(n)) + ' j', {v: n, on: !s.fin && Math.abs(j - n) < 1e-9})).join('')}</div>`;
  if (LOT === 'GEN_PLEMY') h += `<p class="pp-pt">Ou jusqu'à :</p><div class="pp-3">${[1, 2, 3].map(n => b('fin', n === 1 ? 'demain' : esc(nomJour(plusJours(n))), {v: plusJours(n), on: s.fin === plusJours(n)})).join('')}</div>`
    + (s.fin ? champ('data-k="heure"', 'À quelle heure ?', s.heure, 'time') : '');
  return h + `${champ('data-k="marge"', 'Marge en plus (%)', s.marge)}<p class="pl-duree pp-pt"></p></div>`;
}
function htmlQuantites() {
  const s = saisie();
  if (!s.mode) return `<div class="pp-2">${b('mode', 'J\'ai trop de foin', {v: 'trop'})}${b('mode', 'Il ne me reste que…', {v: 'reste'})}</div>`;
  const trop = s.mode === 'trop', l = trop ? ETAT.recette : aliments();
  return `<div class="pp-carte"><h3>${trop ? 'J\'ai trop de foin (ou d\'un autre aliment)' : 'Il ne me reste que…'}</h3>
    ${s.items.map((x, i) => `<div class="pp-2"><label class="pp-champ">Aliment<select data-item="${i}"><option value="">Choisis</option>${l.map(a => `<option value="${esc(a.code)}"${a.code === x.code ? ' selected' : ''}>${esc(a.nom)}</option>`).join('')}</select></label>${champ(`data-itemkg="${i}"`, trop ? 'Je veux en mettre (kg)' : 'Il reste (kg)', x.kg)}</div><div class="pl-jp" data-jp="${i}"></div>`).join('')}
    <div class="pp-2">${b('plus', 'Un autre aliment')}${b('mode', 'Enlever', {v: ''})}</div></div>`;
}
/* « 1 000 kg de foin, ça fait 2,3 jours » */
function majJoursPour(p) {
  EL.querySelectorAll('[data-jp]').forEach(z => {
    const x = saisie().items[z.dataset.jp], n = x && nombre(x.kg);
    let h = '';
    if (x && x.code && n > 0 && p.entree && typeof M().joursPour === 'function') {
      const e = Object.assign({}, p.entree, {code: x.code, kg: n}); delete e.stocks; delete e.pesees;
      const r = M().joursPour(e), nom = ((aliments().find(a => a.code === x.code) || {}).nom) || x.code;
      if (r.ok) h = `<p class="pp-n bleu">${esc(kg(n) + ' kg de ' + nom.charAt(0).toLowerCase() + nom.slice(1) + ', ça fait ' + fr(r.jours) + ' jours.')}</p>`
        + (r.jours <= ETAT.dureeMax + 1e-9 ? b('jours', 'Faire ' + fr(r.jours) + ' jours', {v: Math.round(r.jours * 1e4) / 1e4}) : note('orange', (r.alertes[0] || {}).texte || ''));
    }
    z.innerHTML = h;
  });
}
function htmlResultat(p) {
  const dit = p.box3 ? note('orange', p.box3, ' data-box3="1"') : '';
  if (!p.ok) return dit + note('orange', p.message, ' data-erreur="1"');
  const min = new Map((ETAT.mineraux || []).map(m => [m.code, m]));
  const detail = l => {
    const m = min.get(l.code); if (!m) return '';
    const sac = SACS[l.code];
    return `<small>${esc(fr(m.gTete, 0))} g par tête et par jour · ${sac ? esc(fr(l.kg / sac) + (l.kg / sac >= 2 ? ' sacs' : ' sac') + ' de ' + fr(sac) + ' kg') : 'poids du sac pas connu'}</small>`;
  };
  const fin = new Date(saisie().fin ? saisie().fin + 'T' + saisie().heure : Date.now() + p.jours * 864e5);
  return dit + p.messages.map(t => note('orange', t, ' data-message="1"')).join('')
    + p.alertes.map(a => note(a.niveau === 'rouge' ? 'rouge' : 'orange', a.texte)).join('')
    + `<div class="pp-carte pp-res"><div class="pp-tot"><h3>Mélangeuse</h3><b class="pp-gros" data-total="${p.total}">${kg(p.total)} kg</b></div>
    <table><thead><tr><th>Dans cet ordre</th><th>kg</th><th>Cumul</th></tr></thead><tbody>${p.lignes.filter(l => l.kg > 0).map(l => `<tr data-code="${esc(l.code)}"><td>${esc(l.nom)}${detail(l)}</td><td data-kg="${l.kg}">${kg(l.kg)}</td><td data-cumul="${l.cumul}">${kg(l.cumul)}</td></tr>`).join('')}</tbody></table>
    <p class="pp-pt">Tient jusqu'à <b>${esc(quand(fin))}</b>.</p></div>`
    + `<div class="pp-carte"><h3>Tournée</h3><ol class="pl-tour">${p.tournee.map(t => `<li data-etape="${t.etape}" data-lot="${esc(t.lot || '')}" data-kg="${t.kg}">${t.etape === 'paille' ? 'Recharger la paille' : esc(nomLot(t.lot))} <b>${kg(t.kg)} kg</b></li>`).join('')}</ol>
    <ul class="pl-parts">${p.lots.map(l => `<li data-part="${esc(l.code)}"><b>${esc(l.nom)}</b> : ${esc(fr(l.kgMSTotal, 2))} kg MS paille comprise · ${esc(fr(l.kgMSPremix, 2))} hors paille. ${kg(l.kgPremix)} kg de mélange${l.kgPaille ? ', ' + kg(l.kgPaille) + ' kg de paille' : ''}.</li>`).join('')}</ul></div>`;
}
function etatTxt(x) {
  if (x.etat === 'envoi') return ['bleu', 'J\'envoie…'];
  if (x.etat === 'parti') return ['vert', 'Partie à ' + hFr(x.heure) + '. Le chauffeur la trouve dans l\'appli.'];
  if (x.etat === 'vieux') return ['orange', 'Pas encore partie : le serveur n\'est pas à jour. Rien n\'est perdu, elle attend sur ce téléphone.'];
  if (x.etat === 'garde') return ['orange', 'Gardée, pas encore partie. Elle attend sur ce téléphone' + (enLigne() ? ', envoi en cours.' : ' et partira au retour du réseau.')];
  if (x.etat === 'refus') return ['rouge', 'Le serveur l\'a refusée : « ' + x.erreur + ' »'];
  if (x.etat === 'laisse') return ['orange', 'Pas envoyée : tu l\'as laissée tomber.'];
  return ['rouge', 'Pas envoyée : ' + (x.erreur || 'erreur') + ' Réessaie.'];
}
function htmlEnvoi(p) {
  const x = mem().cmd[LOT];
  let h = '';
  if (x) { const [n, t] = etatTxt(x); h += `<p class="pp-n ${n}" role="status" data-etat="${esc(x.etat)}"><b>${kg(x.total)} kg.</b> ${esc(t)}</p>`; }
  if (!estKevin()) return h + note('bleu', 'Seul Kevin envoie la mélangeuse au chauffeur.');
  if (!p.ok) return h;
  if (x && ROUTE.test(x.etat) && x.sig === signature(p)) return h;
  const pourquoi = bloque(p);
  return h + (pourquoi ? note('orange', pourquoi, ' data-bloque="1"') : '') + b('envoyer', x ? 'Envoyer la nouvelle au chauffeur' : 'Envoyer au chauffeur', {p: true, off: !!pourquoi || occupe});
}
function poserPartage() {
  const z = EL.querySelector('#pl-partage'); if (!z) return;
  const x = mem().cmd[LOT], ok = x && ROUTE.test(x.etat) && estKevin() && A.partager && typeof A.partager.bouton === 'function';
  const cle = ok ? x._id : '';
  if (z.dataset.pour === cle) return;
  z.dataset.pour = cle; z.replaceChildren();
  if (ok) A.partager.bouton(z, CTX, x.message);
}
/* les champs ne sont pas redessinés : on peut taper */
function majResultat() {
  const z = EL && EL.querySelector('#pl-res'); if (!z) return;
  const p = R = calculer();
  if (ETAT) ETAT.lots.forEach(l => {
    const c = EL.querySelector(`.pl-lot[data-lot-code="${l.code}"]`); if (!c) return;
    c.querySelector('.pl-ms').textContent = deuxFacons(valeurs(l));
    c.querySelector('.pl-garde').innerHTML = htmlGarde(l);
  });
  z.innerHTML = htmlResultat(p);
  const d = EL.querySelector('.pl-duree'), j = duree();
  if (d) d.textContent = saisie().fin ? fr(j, 2) + ' jours, soit ' + fr(j * 24, 0) + ' h.' : fr(j, 2) + (j >= 2 ? ' jours.' : ' jour.');
  majJoursPour(p);
  EL.querySelector('#pl-envoi').innerHTML = htmlEnvoi(p);
  poserPartage();
}
function redessiner() {
  if (!EL || !EL.isConnected) return;
  if (!ETAT || !(ETAT.recette || []).length) {
    EL.innerHTML = htmlTete() + (ETAT ? note('orange', 'Pas de recette enregistrée : pas de calcul.', ' data-erreur="1"') : note('orange', 'Ouvre l\'écran avec du réseau une fois.'));
    return;
  }
  EL.innerHTML = htmlTete() + ETAT.lots.map(htmlLot).join('') + htmlDuree() + htmlQuantites()
    + '<div id="pl-res" aria-live="polite"></div><div id="pl-envoi"></div><div id="pl-partage" data-pour=""></div>';
  EL.querySelectorAll('.pl-lot').forEach(c => {
    const l = ETAT.lots.find(x => x.code === c.dataset.lotCode), z = c.querySelector('.pl-eff');
    if (A.preparer && typeof A.preparer.effectifs === 'function') A.preparer.effectifs(z, CTX, [l.code], {donnees: ETAT.lots, change: effChange});
    else z.textContent = l.nom + ' : ' + (effectifDe(l) ?? '—');
  });
  majResultat();
}
/* un nombre changé : tout suit ; le serveur l'a pris : on relit */
async function effChange(code, n, parti) {
  if (parti) { const e = EL; await charger(); if (EL === e) redessiner(); return; }
  majResultat();
}

/* ---------- gestes ---------- */
const GESTES = {
  jours: v => { const s = saisie(); s.jours = Number(v); s.fin = ''; redessiner(); },
  fin: v => { saisie().fin = v; redessiner(); },
  facon: code => {
    /* la même ration, dite autrement : le chiffre suit */
    const l = ETAT.lots.find(x => x.code === code), v = valeurs(l), n = nombre(v.kgMS), s = saisie().lots[code] = saisie().lots[code] || {};
    s.comprise = !v.comprise; s.une = false;
    if (n !== null) s.kgMS = texte(Math.round(Math.max(0, n + (s.comprise ? 1 : -1) * msPaille(v)) * 100) / 100);
    redessiner();
  },
  une: code => { (saisie().lots[code] = saisie().lots[code] || {}).une = true; majResultat(); },
  toujours: code => reglerPourDeBon(code),
  mode: v => {
    const s = saisie(), foin = ETAT.recette.find(a => /foin|paille/i.test(a.nom));
    s.mode = v; s.items = v ? [{code: v === 'trop' && foin ? foin.code : '', kg: ''}] : []; redessiner();
  },
  plus: () => { saisie().items.push({code: '', kg: ''}); redessiner(); },
  envoyer: () => commander()
};
function taper(e) {
  const x = e.target, s = saisie(), d = x.dataset;
  if (d.item !== undefined) s.items[d.item].code = x.value;
  else if (d.itemkg !== undefined) s.items[d.itemkg].kg = x.value;
  else if (d.lotCode && d.k) { const l = s.lots[d.lotCode] = s.lots[d.lotCode] || {}; l[d.k] = x.value; if (d.k !== 'reste') l.une = false; }
  else if (d.k) s[d.k] = x.value;
  else return;
  majResultat();
}
function panne(e) { console.error('Écran prémix :', e); if (EL && EL.isConnected) EL.innerHTML = note('rouge', 'Cet écran a un problème : ' + (e && e.message || e)); }
function brancher(el) {
  el.addEventListener('click', e => {
    const x = e.target.closest('[data-f]'); if (!x || x.disabled || x.closest('.pp-eff') || x.closest('#pl-partage')) return;
    const f = GESTES[x.dataset.f]; if (f) Promise.resolve().then(() => f(x.dataset.v)).catch(panne);
  });
  const s = e => { if (e.target.closest('.pp-eff') || e.target.closest('#pl-partage')) return; try { taper(e); } catch (x) { panne(x); } };
  el.addEventListener('input', s);
  el.addEventListener('change', e => { if (e.target.tagName === 'SELECT' || e.target.type === 'time') s(e); });
}

/* rendre(zone, ctx, {lot: 'PREMIX' | 'GEN_PLEMY', demande}) */
async function rendre(zone, ctx, o = {}) {
  CTX = ctx; LOT = o.lot === 'GEN_PLEMY' ? 'GEN_PLEMY' : 'PREMIX';
  const el = document.createElement('div'); el.className = 'pp pl'; zone.replaceChildren(el); EL = el;
  try {
    brancher(el);
    demander(o.demande);
    const g = gardee(LOT);
    ETAT = g ? g.r : null; ERR = ''; LU = g ? g.le : '';
    if (ETAT) redessiner(); else el.innerHTML = '<p>Je cherche la recette et les lots…</p>';
    const neuf = await charger(); if (EL !== el) return;
    await verifier(); if (EL !== el) return;
    if (neuf || !el.querySelector('#pl-res')) redessiner(); else majResultat();
    await chargerSacs(); if (EL === el) majResultat();
  } catch (e) { panne(e); }
}

A.preparerLots = {rendre};
})();
