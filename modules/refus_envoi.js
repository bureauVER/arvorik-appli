/* Refus : ce qui part et ce qui est lu (lot 2, contrat 2) – Ferme d'Arvorik.
   Aucun écran ici : la page (modules/refus_page.js) appelle A.refusEnvoi. Voir docs/auge.md.
   - « F » = ce que la personne a rempli ; « E » = ce qu'on sait du matin (charger).
   - neuve, estime, manque, actions : aucun DOM, aucun envoi (elles tournent dans Node).
   - La consigne vient de deciderLot (refus.js) ; kilos et conversions viennent d'auge_jete.js (_calc). Aucune règle recopiée.
   - Tout part par la file du téléphone, avec des numéros fixes tirés de F.id : jamais compté deux fois.
   Aucun prix, aucune donnée de la ferme dans ce fichier. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

const VL = 'VL_BREHAND';
const COULOIRS = ['nord', 'sud'];
const COTES = ['1', '2', '3', '4'];
const UNITES = {godet: {max: 100, mot: n => n >= 2 ? 'godets' : 'godet'}, m3: {max: 100, mot: () => 'm³'}, heure: {max: 48, mot: () => 'h'}, kg: {max: 50000, mot: () => 'kg'}};
const RESTE_AUGE = {vide: 'vide', peu: 'un peu', beaucoup: 'beaucoup', plus: 'plus'};
const ATTENTE_MAX = 2500;   // « envoyer » attend au plus ce temps que la file parte avant de dire « pas encore parti »

const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const auj = () => iso(new Date());
const estLundi = s => new Date(s + 'T12:00:00').getDay() === 1;
const lundiDe = s => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
const copie = o => JSON.parse(JSON.stringify(o));
const fr = n => String(Math.round(n * 100) / 100).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
/* null = rien d'écrit ; NaN = illisible */
function nombre(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) && v >= 0 ? v : NaN;
  const t = String(v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return t === '' ? null : /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
}
const val = v => { const n = nombre(v); return n === null || isNaN(n) ? null : n; };

const R = () => A.modules.refus;
const calc = () => A.modules.auge_jete._calc;
const nomme = s => R().normPrenom(s);
const estKevin = ctx => /^(kevin|admin)$/.test(((ctx && ctx.utilisateur) || {}).role || '');
const voit = (ctx, n) => !ctx || !ctx.voit || ctx.voit(n);
const dateDe = F => F.date || auj();
const passee = F => dateDe(F) < auj();
/* un refus du jour ne part ni pour un jour passé, ni pour la réponse au « lundi oublié » (le reste d'avant la 1re mélangeuse) */
const duJour = F => !passee(F) && !F.motifLundi;
const lotDe = code => R().LOTS.find(l => l.code === code);
const nouvelId = m => ('Q' + m.getTime().toString(36) + Math.random().toString(36).slice(2, 7)).slice(0, 20);

/* ---------- le formulaire ---------- */
/* Le nettoyage du lundi n'est JAMAIS coché d'avance (Kevin : il le note tantôt avant, tantôt après). */
function neuve(maintenant, E) {
  return {id: nouvelId(maintenant || new Date()), date: '', heure: '', lundi: false, motifLundi: false, reste: {nord: null, sud: null}, poids: '',
    jete: {nord: null, sud: null, unite: 'godet'}, etat: '', lots: {}, photos: {}, corrige: null};
}

/* kg de ration pour 1 h, tout le troupeau : auge.etat, sinon la consommation des VL de refus.jour ; null = inconnu */
function tauxDe(E) {
  E = E || {};
  const a = Number((((E.auge || {}).tauxHeure) || {}).kg);
  if (a > 0) return a;
  if (Number(E.taux) > 0) return Number(E.taux);
  const c = Number((((E.jour || {}).consoH) || {})[VL]);
  return c > 0 ? c : null;
}
const conversionsDe = E => ((E && E.auge && E.auge.conversions) || (E && E.conversions) || []);
const consoDe = (code, E, s) => s.conso[code] || Number((((E && E.jour) || {}).consoH || {})[code]) || null;

/* chaque couloir = la moitié du troupeau */
function estime(F, E) {
  const n = val(F.reste.nord), s = val(F.reste.sud), k = tauxDe(E);
  return n === null || s === null || !k ? null : calc().arrondi((n + s) / 2 * k);
}

const jeteDe = (F, c) => val((F.jete || {})[c]) || 0;
const aJete = F => COULOIRS.some(c => jeteDe(F, c) > 0);
/* kg jetés chez les vaches, ou null si une quantité ne peut pas être convertie */
function kgJetes(F, E) {
  let total = 0;
  for (const c of COULOIRS) {
    const q = jeteDe(F, c); if (!(q > 0)) continue;
    const k = calc().kilosDe(q, F.jete.unite, c, dateDe(F), tauxDe(E), conversionsDe(E));
    if (k === null) return null;
    total += k;
  }
  return total;
}
const lotsRemplis = F => Object.keys(F.lots || {}).filter(code => code !== VL && lotDe(code))
  .map(code => ({code, x: F.lots[code] || {}}))
  .filter(({x}) => [x.bon, x.jete, x.kg].some(v => nombre(v) !== null));
const resteRempli = F => nombre(F.reste.nord) !== null && nombre(F.reste.sud) !== null;

/* serveur d'avant la 0.7.2 : il note l'heure d'ARRIVÉE du refus, pas l'heure donnée */
const vieuxServeur = ctx => { const v = /(\d+)\.(\d+)\.(\d+)/.exec(String((ctx && ctx.versionServeur && ctx.versionServeur()) || '')); return !!v && v[1] * 1e6 + v[2] * 1e3 + Number(v[3]) < 7002; };
/* ---------- ce qui empêche d'enregistrer : UNE phrase, ou '' ---------- */
function manque(F, E, ctx) {
  const rn = nombre(F.reste.nord), rs = nombre(F.reste.sud), jn = nombre(F.jete.nord), js = nombre(F.jete.sud);
  const lots = lotsRemplis(F), poids = nombre(F.poids);
  if (!F.lundi && rn === null && rs === null && jn === null && js === null && poids === null && !lots.length) return 'Note ce qui reste ou ce que tu as jeté.';
  if ((rn === null) !== (rs === null)) return 'Dis ce qui reste au nord et au sud (0 s\'il ne reste rien).';
  if (poids !== null && rn === null) return 'Dis ce qui reste au nord et au sud (0 s\'il ne reste rien).';
  const faux = (v, max) => v !== null && !(v <= max);
  const max = (UNITES[F.jete.unite] || UNITES.godet).max;
  if (faux(rn, 48) || faux(rs, 48)) return 'Les heures qui restent : le nombre n\'est pas bon.';
  if (faux(jn, max) || faux(js, max)) return 'La quantité jetée : le nombre n\'est pas bon.';
  for (const {code, x} of lots)
    if (faux(nombre(x.bon), 48) || faux(nombre(x.jete), 48) || faux(nombre(x.kg), 50000)) return lotDe(code).nom + ' : le nombre n\'est pas bon.';
  if (aJete(F) && !F.etat) return 'Dis pourquoi tu as jeté.';
  for (const {code, x} of lots) if (val(x.jete) > 0 && !x.etat) return lotDe(code).nom + ' : dis pourquoi tu as jeté.';
  if (F.lundi && rn === null) return 'Dis ce qui reste au nord et au sud (0 s\'il ne reste rien).';
  for (const {code, x} of lots) if (val(x.jete) > 0 && nombre(x.bon) === null) return lotDe(code).nom + ' : dis ce qui reste (0 s\'il ne reste rien).';
  if (faux(poids, 50000)) return 'Le poids écrit n\'est pas bon.';
  if (rn !== null && rs !== null && duJour(F) && poids === null && (rn + rs) > 0 && !tauxDe(E)) return 'Écris le poids, à peu près.';
  if (duJour(F)) {
    const s = R().reglagesDe(ctx);
    for (const {code, x} of lots)
      if (val(x.bon) > 0 && !consoDe(code, E, s) && nombre(x.kg) === null) return lotDe(code).nom + ' : écris les kg qui restent.';
  }
  if (rn !== null && rs !== null && duJour(F) && F.heure && vieuxServeur(ctx) && F.heure < hm(new Date(Date.now() - 6e5)))
    return 'Note ce qui reste maintenant : touche « changer » et mets l\'heure de maintenant.';
  if (rn !== null && rs !== null && duJour(F) && F.corrige && F.corrige.heure && F.heure && F.heure < F.corrige.heure)
    return 'Tu corriges la saisie de ' + F.corrige.heure.replace(/^0/, '').replace(':', ' h ') + ' : garde cette heure, ou plus tard.';
  const m = new Date();
  if (F.date > iso(m) || (dateDe(F) === iso(m) && F.heure && F.heure > hm(m))) return 'Cette heure n\'est pas encore passée.';
  if (passee(F) && !estKevin(ctx)) return 'Seul Kevin peut noter un jour passé.';
  if (passee(F) && F.lundi && !F.heure) return 'Donne l\'heure du nettoyage.';
  return '';
}

/* ---------- la décision d'un lot, telle que deciderLot la donne ---------- */
function decider(code, x, F, E, ctx, heure) {
  const lot = lotDe(code), m = new Date(), h = /^(\d\d):(\d\d)$/.exec(heure);
  if (h) m.setHours(Number(h[1]), Number(h[2]), 0, 0);
  return R().deciderLot(Object.assign({lotCode: code, nomLot: lot.nom, maintenant: m, temps: (((E && E.jour) || {}).tempsRef || {})[lot.tournee] || null}, x),
    R().reglagesDe(ctx), {lots: ((E && E.jour) || {}).lots || {}});
}
/* mêmes champs que « voirConsigne » de refus.js */
function donneesRefus(id, code, x, d, heure, consigne) {
  return {id, lot: code, nomLot: lotDe(code).nom, heure, kgRestant: Math.round(x.kg), consoKgH: Math.round((x.consoH || 0) * 10) / 10, resteMin: d.reste, fin: d.fin,
    chauffe: x.chauffe, paille: x.paille, gratte: '', cas: d.cas, consigne, impose: d.impose || !!d.jete, mangeable: x.mangeable,
    message: d.chauffeur.texte, pasAvant: d.chauffeur.heure || '', typeChauffeur: d.chauffeur.type,
    photos: {entree: null, fond: null}, raisons: {entree: '', fond: ''}, exemples: {entree: '', fond: ''}};
}

/* tout ce qui part, avec les décisions prises pour l'écran */
function preparer(F, E, ctx) {
  const l = [], decisions = {};
  const heure = F.heure || (passee(F) ? '' : hm(new Date()));
  const dater = passee(F) ? {date: F.date} : {};
  const ajouter = (action, _id, d) => l.push({action, donnees: Object.assign({_ecriture: true, _file: true, _id}, d, heure ? {heure} : {})});
  ((F.corrige && F.corrige.auge) || []).forEach(id => ajouter('auge.annuler', 'an-' + id, {id}));

  const reste = resteRempli(F) && val(F.reste.nord) !== null && val(F.reste.sud) !== null;
  const taux = tauxDe(E), s = R().reglagesDe(ctx);
  let kg = null, moy = null, vl = null, chauffe = 'non';
  if (reste) {
    const n = val(F.reste.nord), su = val(F.reste.sud), poids = val(F.poids);
    moy = (n + su) / 2;
    kg = poids !== null ? poids : moy === 0 ? 0 : estime(F, E);
  }
  if (aJete(F) && F.etat === 'chauffe') chauffe = 'oui';

  if (reste && duJour(F)) {
    const poids = val(F.poids);
    const x = {resteMin: Math.round(poids !== null && taux ? poids / taux * 60 : moy * 60), kg, consoH: taux || consoDe(VL, E, s) || 0, chauffe: 'non', paille: 'non', mangeable: 'oui'};
    if (aJete(F) && moy === 0) {
      /* tout est parti : les heures jetées, marquées jetées (l'appétit n'est pas faussé) */
      const kj = kgJetes(F, E), jh = kj !== null && taux ? kj / taux : null;
      Object.assign(x, jh === null ? {resteMin: 0, kg: 0} : {resteMin: Math.round(jh * 60), kg: kj, chauffe: F.etat === 'chauffe' ? 'oui' : 'non', paille: F.etat === 'paille' ? 'oui' : 'non'}, {mangeable: 'non'});
    }
    if (x.kg !== null) {
      vl = decider(VL, x, F, E, ctx, heure);
      if (vl) { decisions[VL] = vl; ajouter('refus.enregistrer', F.id + '-r', donneesRefus(F.id + '-r', VL, x, vl, heure, vl.consigneNotee)); }
    }
  }

  if (reste && !F.lundi) {
    const parts = kg === null ? null : calc().parts(kg, val(F.reste.nord), val(F.reste.sud));
    COULOIRS.forEach(c => {
      const id = F.id + '-r' + c[0];
      ajouter('auge.evenement', id, Object.assign({id, type: 'reste', couloir: c, valeur: val(F.reste[c]), unite: 'heure', motif: F.motifLundi ? 'lundi' : 'autre', chauffe: ''},
        parts ? {kgConfirme: parts[c]} : {}, dater));
    });
  }
  if (!F.lundi) COULOIRS.forEach(c => {
    const q = jeteDe(F, c); if (!(q > 0)) return;
    const id = F.id + '-j' + c[0];
    ajouter('auge.evenement', id, Object.assign({id, type: 'jete', couloir: c, valeur: q, unite: F.jete.unite, motif: F.etat === 'chauffe' ? 'chauffe' : 'refuse', chauffe: F.etat === 'chauffe' ? 'oui' : 'non'}, dater));
  });
  if (F.lundi && reste) {
    const id = F.id + '-n';
    ajouter('auge.nettoyage', id, Object.assign({id, resteH: {nord: val(F.reste.nord), sud: val(F.reste.sud)},
      jete: {nord: {valeur: jeteDe(F, 'nord'), unite: F.jete.unite}, sud: {valeur: jeteDe(F, 'sud'), unite: F.jete.unite}}},
    kg === null ? {} : {resteConfirmeKg: kg}, dater));
  }

  if (duJour(F)) lotsRemplis(F).forEach(({code, x}) => {
    const bon = val(x.bon); if (bon === null) return;
    const jete = val(x.jete) || 0, conso = consoDe(code, E, s), toutJete = bon === 0 && jete > 0;
    const min = Math.round((toutJete ? jete : bon) * 60);
    const ecrit = val(x.kg), kgLot = ecrit !== null ? ecrit : (bon === 0 && !toutJete) ? 0 : conso ? Math.round((toutJete ? jete : bon) * conso) : toutJete ? 0 : null;
    if (kgLot === null) return;
    const e = {resteMin: min, kg: kgLot, consoH: conso || 0, chauffe: toutJete && x.etat === 'chauffe' ? 'oui' : 'non', paille: toutJete && x.etat === 'paille' ? 'oui' : 'non',
      mangeable: jete > 0 ? 'non' : 'oui'};
    const d = decider(code, e, F, E, ctx, heure); if (!d) return;
    decisions[code] = d;
    const id = F.id + '-l-' + code;
    ajouter('refus.enregistrer', id, donneesRefus(id, code, e, d, heure, d.consigneNotee + (jete > 0 && bon > 0 ? ' · jeté : ' + fr(jete) + ' h' : '')));
  });

  const photos = COTES.filter(c => F.photos && F.photos[c] && F.photos[c].base64);
  if (photos.length && reste && duJour(F) && voit(ctx, 'auge')) {
    const id = F.id + '-a';
    ajouter('refus.auge6h', id, {id, reste: moy < 0.5 ? 'vide' : moy < 2 ? 'peu' : moy < 4 ? 'beaucoup' : 'plus', chauffe, consigne: vl ? vl.consigneNotee : ''});
    const noms = (ctx && ctx.reglage && ctx.reglage('refus.auge_reperes', null)) || (A.modules.auge && A.modules.auge.REPERES) || [];
    photos.forEach(c => {
      const p = F.photos[c];
      ajouter('refus.auge_photo', id + '-p' + c, {id, cote: c, prise_a: p.prise_a || '', repere: p.repere || noms[Number(c) - 1] || '', galerie: !!p.galerie, photo: {base64: p.base64, type: p.type || 'image/jpeg'}});
    });
  }
  return {actions: l, decisions};
}
const actions = (F, E, ctx) => preparer(F, E, ctx).actions;

/* ---------- gardé sur le téléphone : ce que la page a envoyé (sans les photos), pour le montrer et le corriger ---------- */
let CTX = null;
const moi = () => (((CTX && CTX.utilisateur) || (A.socle && A.socle.utilisateur && A.socle.utilisateur()) || {}).prenom) || '';
const cleJournal = () => 'arvorik_refus_envois_' + ((CTX && CTX.demo) ? 'demo_' : '') + nomme(moi());
const lireLS = (k, d) => { try { const x = JSON.parse(localStorage.getItem(k) || 'null'); return x === null ? d : x; } catch (e) { return d; } };
const ecrireLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const journal = () => { const l = lireLS(cleJournal(), []); return Array.isArray(l) ? l : []; };
const entreeDe = id => journal().find(x => x.id === id);
function majEntree(id, fn) {
  const l = journal(), x = l.find(y => y.id === id); if (!x) return;
  fn(x);
  ecrireLS(cleJournal(), x.items.length ? l : l.filter(y => y !== x));
}
function ajouterEntree(x) {
  const hier = iso(new Date(Date.now() - 864e5));
  ecrireLS(cleJournal(), journal().filter(y => y.id !== x.id && (y.date >= hier || y.items.some(i => i.etat !== 'parti'))).concat(x));
}
const signaler = () => { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'refus'}})); } catch (e) {} };
function suivreFile(ev) {
  const x = ev.detail || {}; if (!/^(refus|auge)\./.test(x.action || '') || !moi() || !R()) return;
  journal().forEach(e => {
    if (!e.items.some(i => i.id === x._id)) return;
    majEntree(e.id, y => {
      if (ev.type === 'arvorik:abandon') { y.items = y.items.filter(i => i.id !== x._id); return; }
      y.items.forEach(i => { if (i.id !== x._id) return; i.etat = {'arvorik:envoye': 'parti', 'arvorik:refuse': 'refuse', 'arvorik:reessai': 'attente'}[ev.type]; i.erreur = x.erreur || ''; });
    });
  });
  if (x.reponse && x.reponse.evenements && A.modules.auge_jete) calc().recevoir(x.reponse);
}
if (typeof document !== 'undefined' && document.addEventListener)
  ['arvorik:envoye', 'arvorik:refuse', 'arvorik:reessai', 'arvorik:abandon'].forEach(n => document.addEventListener(n, suivreFile));

/* ---------- envoyer : les saisies, puis le message au chauffeur ---------- */
const enCours = new Map();
function envoyer(F, E, ctx) {
  if (enCours.has(F.id)) return enCours.get(F.id);
  const p = envoyer1(F, E, ctx);
  enCours.set(F.id, p);
  p.catch(() => enCours.delete(F.id));
  return p;
}
const dormir = ms => new Promise(ok => setTimeout(ok, ms));
/* → vrai s'il reste quelque chose à envoyer */
async function encoreEnFile(ctx, ids, repli) {
  if (!ctx.saisiesGardees) return repli;
  const fin = Date.now() + ATTENTE_MAX;
  for (;;) {
    let l; try { l = await ctx.saisiesGardees(); } catch (e) { return repli; }
    if (!l.some(x => ids.has(x._id) && !x.refus)) return false;
    if ((ctx.enLigne && !ctx.enLigne()) || Date.now() >= fin) return true;
    await dormir(150);
  }
}
async function envoyer1(F, E, ctx) {
  CTX = ctx;
  const deja = entreeDe(F.id);
  if (deja && deja.complet) return Object.assign({}, deja.resultat, {attente: deja.items.some(i => i.etat === 'attente')});
  const m = manque(F, E, ctx); if (m) throw new Error(m);
  const {actions: l, decisions} = preparer(F, E, ctx), cree = Date.now(), vl = decisions[VL] || null;
  if (!l.length) throw new Error('Rien à envoyer pour ce jour.');
  const garde = copie(Object.assign({}, F, {photos: {}}));
  const resultat = {consigne: vl, fin: vl && vl.jete !== true ? vl.fin : '', lots: decisions};
  ajouterEntree({id: F.id, date: dateDe(F), heure: F.heure || (passee(F) ? '' : hm(new Date(cree))), qui: moi(), cree, F: garde, complet: false, message: !!(deja && deja.message), resultat,
    items: l.map(a => ({id: a.donnees._id, action: a.action, etat: 'attente', erreur: '', mis: false, d: Object.assign({}, a.donnees, {photo: undefined})}))});
  let mis = 0, erreur = null, enAttente = false;
  for (const a of l) {
    const d = Object.assign({_cree: cree}, a.donnees), id = d._id;
    try {
      const rep = await ctx.api(a.action, d);
      mis++;
      if (rep && rep.enAttente) enAttente = true;
      majEntree(F.id, x => x.items.forEach(i => { if (i.id !== id) return; i.mis = true; if (!(rep && rep.enAttente)) i.etat = 'parti'; }));
      /* l'écran Refus (tuile, assistant) sait ainsi que le lot est noté, parti ou pas */
      if (a.action === 'refus.enregistrer') R().noterReponse('enregistrer', d, rep);
    } catch (e) {
      erreur = e;
      majEntree(F.id, x => x.items.forEach(i => { if (i.id === id) Object.assign(i, {mis: true, etat: 'refuse', erreur: e.message}); }));
    }
  }
  if (!mis && erreur) { ecrireLS(cleJournal(), journal().filter(x => x.id !== F.id)); throw erreur; }
  await message(F, E, ctx, decisions);
  if (F.repris && F.repris.length) ecrireLS(CLE_REPRIS, lireLS(CLE_REPRIS, []).concat(F.repris).slice(-100));
  majEntree(F.id, x => { x.complet = true; });
  signaler();
  return Object.assign(resultat, {attente: await encoreEnFile(ctx, new Set(l.map(a => a.donnees._id)), enAttente)});
}
/* comme « voirConsigne » : réglage refus.lots_message, jamais à soi-même, jamais pour une date passée */
async function message(F, E, ctx, decisions) {
  if (passee(F) || !(ctx.messages && ctx.messages.envoyer) || (entreeDe(F.id) || {}).message) return;
  const s = R().reglagesDe(ctx), ch = ((E && E.jour) || {}).chauffeur;
  if (ch && nomme(ch) === nomme((ctx.utilisateur || {}).prenom)) return;
  for (const code of Object.keys(decisions).filter(c => s.lotsMessage.includes(c))) {
    try { await ctx.messages.envoyer({a: ch && !ctx.demo ? ch : 'chauffeur', texte: decisions[code].chauffeur.texte, lien: 'melangeuse'}); majEntree(F.id, x => { x.message = true; }); }
    catch (e) { if (ctx.bandeau) ctx.bandeau('Message au chauffeur pas parti : ' + e.message, 'w'); }
  }
}

/* ---------- lecture ---------- */
function brancher() {
  ['auge_jete', 'auge_lundi', 'auge'].forEach(n => { const M = A.modules[n]; if (M && M._calc && M._calc.brancher) M._calc.brancher(); });
}
/* sans réseau, le socle rend la dernière réponse gardée : celle d'hier ne compte pas pour aujourd'hui */
function jourDuJour(J) {
  if (!J || !J.date || J.date === auj()) return J || null;
  return Object.assign({}, J, {vl: null, auges: [], chauffeur: '', lots: Object.keys(J.lots || {}).reduce((o, k) => { o[k] = Object.assign({}, J.lots[k], {dernier: null}); return o; }, {})});
}
/* Kevin : le lundi de la semaine n'a pas de nettoyage, et le reste d'avant la première mélangeuse n'est pas donné */
function lundiOublie(auge, ctx) {
  const l = auge && auge.lundi;
  if (!estKevin(ctx) || !l || !l.demanderReste || l.date !== lundiDe(auj())) return null;
  const borne = l.borne || {};
  if (l.date === auj() && borne.source !== 'melangeuse') return null;
  if (journal().some(x => x.F.motifLundi && x.date === l.date && !x.items.some(i => i.etat === 'refuse'))) return null;
  return {date: l.date, heure: (/(\d\d:\d\d)$/.exec(String(borne.t || '')) || [])[1] || ''};
}
async function charger(ctx) {
  CTX = ctx; brancher();
  const E = {jour: null, auge: null, taux: null, conversions: [], lundi: estLundi(auj()), lundiOublie: null, vieux: false, erreur: '', suite: null};
  try { E.jour = jourDuJour(await ctx.api('refus.jour', {})); } catch (e) { E.erreur = e.message; }
  E.taux = tauxDe(E);
  E.suite = (async () => {
    try {
      const r = await ctx.api('auge.etat', {jours: 35});
      E.auge = r; E.conversions = r.conversions || [];
      calc().recevoir(r);
    } catch (e) {
      E.vieux = !!(ctx.actionAbsente && ctx.actionAbsente(e));
      E.erreur = E.erreur || e.message;
      const t = calc().lireTel();
      E.conversions = t.conv || [];
      if (t.taux && Number(t.taux.kg) > 0) E.taux = Number(t.taux.kg);
    }
    E.taux = tauxDe(E);
    E.lundiOublie = lundiOublie(E.auge, ctx);
    return E;
  })();
  return E;
}

/* ---------- les lignes « Noté aujourd'hui » : la base, le téléphone et sa file ---------- */
/* une saisie envoyée (ou à envoyer) → des « faits » lisibles */
function faitsDe(action, d, base) {
  const f = (o) => Object.assign({}, base, {id: d.id, heure: d.heure || base.heure, date: d.date || base.date}, o);
  if (action === 'refus.enregistrer') return [f({type: 'lot', lot: d.lot, kg: val(d.kgRestant), resteMin: val(d.resteMin), chauffe: d.chauffe, paille: d.paille, mangeable: d.mangeable})];
  if (action === 'auge.evenement' && (d.type === 'reste' || d.type === 'jete')) return [f({type: d.type, couloir: d.couloir, valeur: val(d.valeur), unite: d.unite, motif: d.motif, kg: val(d.kgConfirme)})];
  if (action === 'auge.nettoyage') {
    const l = [f({type: 'nettoyage', groupe: d.id})];
    const parts = val(d.resteConfirmeKg) === null ? null : calc().parts(val(d.resteConfirmeKg), val(d.resteH.nord), val(d.resteH.sud));
    COULOIRS.forEach(c => {
      l.push(f({id: d.id + '-r' + c[0], groupe: d.id, type: 'reste', couloir: c, valeur: val(d.resteH[c]), unite: 'heure', motif: 'lundi', kg: parts ? parts[c] : null}));
      const j = d.jete[c] || {};
      if (val(j.valeur) > 0) l.push(f({id: d.id + '-j' + c[0], groupe: d.id, type: 'jete', couloir: c, valeur: val(j.valeur), unite: j.unite, motif: 'lundi'}));
    });
    return l;
  }
  if (action === 'refus.auge6h') return [f({type: 'auge6h', reste: d.reste})];
  return [];
}
function texteDe(faits) {
  const parts = [], de = t => faits.filter(x => x.type === t);
  const reste = de('reste'), jete = de('jete'), lots = de('lot'), vl = lots.find(x => x.lot === VL), auge = de('auge6h')[0];
  if (de('nettoyage').length) parts.push('nettoyage du lundi');
  if (reste.length) parts.push(reste.every(x => x.kg !== null) ? 'bon ' + fr(reste.reduce((s, x) => s + x.kg, 0)) + ' kg' : 'bon ' + reste.map(x => x.couloir + ' ' + fr(x.valeur) + ' h').join(', '));
  else if (vl) parts.push(vl.chauffe === 'oui' || vl.paille === 'oui' ? 'jeté ' + fr(vl.resteMin / 60) + ' h' : 'bon ' + fr(vl.kg) + ' kg');
  if (jete.length) parts.push('jeté ' + jete.map(x => x.couloir + ' ' + fr(x.valeur) + ' ' + (UNITES[x.unite] ? UNITES[x.unite].mot(x.valeur) : x.unite)).join(', '));
  lots.filter(x => x.lot !== VL && lotDe(x.lot)).forEach(x => parts.push(lotDe(x.lot).court + ' : ' + fr((x.resteMin || 0) / 60) + ' h' + (x.mangeable === 'non' ? (x.chauffe === 'oui' || x.paille === 'oui' ? ' (jeté)' : ' (+ jeté)') : '')));
  if (auge && !parts.length) parts.push('auge 6 h : ' + (RESTE_AUGE[auge.reste] || 'photos'));
  return parts.join(' · ');
}
/* le formulaire rempli comme la ligne (saisie faite ailleurs : autre téléphone ou ancien écran) */
function formulaireDe(faits) {
  const F = neuve(new Date()), reste = faits.filter(x => x.type === 'reste'), jete = faits.filter(x => x.type === 'jete');
  F.lundi = faits.some(x => x.type === 'nettoyage');
  reste.forEach(x => { if (COULOIRS.includes(x.couloir)) F.reste[x.couloir] = x.valeur; });
  if (reste.length && reste.every(x => x.kg !== null)) F.poids = String(Math.round(reste.reduce((s, x) => s + x.kg, 0) * 100) / 100);
  const unites = [...new Set(jete.map(x => x.unite))];
  if (unites.length === 1) jete.forEach(x => { if (COULOIRS.includes(x.couloir)) { F.jete[x.couloir] = x.valeur; F.jete.unite = x.unite; F.etat = x.motif === 'chauffe' ? 'chauffe' : x.motif === 'refuse' ? 'paille' : F.etat; } });
  else if (unites.length) F.avis = 'Le jeté était en deux unités différentes : écris-le à nouveau.';
  faits.filter(x => x.type === 'lot' && lotDe(x.lot)).forEach(x => {
    if (x.lot === VL) {
      if (!reste.length && x.chauffe !== 'oui' && x.paille !== 'oui' && x.resteMin !== null) { F.reste.nord = F.reste.sud = x.resteMin / 60; F.poids = x.kg === null ? '' : String(x.kg); }
    } else F.lots[x.lot] = {bon: x.chauffe === 'oui' || x.paille === 'oui' ? 0 : x.resteMin / 60, jete: x.chauffe === 'oui' || x.paille === 'oui' ? x.resteMin / 60 : null,
      etat: x.chauffe === 'oui' ? 'chauffe' : x.paille === 'oui' ? 'paille' : '', kg: ''};
  });
  return F;
}
const cleDe = f => { const m = /^(Q[0-9a-z]+)-/.exec(String(f.groupe || f.id)); return m ? m[1] : f.groupe ? String(f.groupe) : nomme(f.qui) + '|' + f.date + '|' + f.heure; };

async function lignes(E, ctx) {
  CTX = ctx;
  const J = journal(), today = auj(), qui = moi();
  let file = []; try { file = (A.socle && A.socle.file) ? await A.socle.file() : []; } catch (e) {}
  file = file.filter(it => /^(refus|auge)\./.test(it.action || '') && nomme(it.qui) === nomme(qui));
  const dansFile = new Map(file.map(it => [it._id, it]));

  const faits = new Map();   // le dernier posé gagne : file, puis téléphone, puis la base
  const poser = f => faits.set(f.id, Object.assign({}, faits.get(f.id), f));
  file.forEach(it => {
    const d = it.donnees || {}, q = new Date(Number(d._cree) || it.cree || Date.now());
    faitsDe(it.action, d, {qui: it.qui, date: iso(q), heure: hm(q), envoi: it._id,
      etat: it.refus ? 'refuse' : 'attente', erreur: it.refus ? it.refus.message : ''}).forEach(poser);
  });
  J.forEach(e => e.items.forEach(i => {
    const s = dansFile.get(i.id);
    /* plus dans la file : partie ; jamais mise dans la file (appli fermée au milieu) : à refaire */
    const etat = s ? (s.refus ? 'refuse' : 'attente') : i.etat === 'refuse' ? 'refuse' : !i.mis && !e.complet && !enCours.has(e.id) ? 'refuse' : 'parti';
    const erreur = s && s.refus ? s.refus.message : i.erreur || (etat === 'refuse' ? 'Pas fini d\'envoyer : corrige et renvoie.' : '');
    faitsDe(i.action, i.d, {qui: e.qui, date: e.date, heure: e.heure, etat, erreur, envoi: i.id}).forEach(poser);
  }));
  const base = (f) => poser(Object.assign(f, {etat: 'parti', erreur: ''}));
  ((E && E.auge && E.auge.evenements) || []).forEach(x => {
    if (!['reste', 'jete', 'nettoyage'].includes(x.type)) return;
    base({id: x.id, groupe: x.groupe || '', qui: x.auteur, date: String(x.date).slice(0, 10), heure: x.heure, type: x.type, couloir: x.couloir, valeur: val(x.valeur), unite: x.unite, motif: x.motif, kg: val(x.kg_confirme)});
  });
  const jour = (E && E.jour) || {};
  Object.keys(jour.lots || {}).forEach(code => {
    const x = (jour.lots[code] || {}).dernier; if (!x || !x.id) return;
    base({id: x.id, qui: x.prenom, date: today, heure: x.heure, type: 'lot', lot: code, kg: val(x.kgRestant), resteMin: val(x.resteMin), chauffe: x.chauffe, paille: x.paille, mangeable: x.mangeable});
  });
  (jour.auges || []).forEach(a => base({id: a.id, qui: a.prenom, date: today, heure: a.heure, type: 'auge6h', reste: a.reste, objet: a}));

  /* ce qui a été corrigé ne se montre plus (sauf si la base a refusé la correction) */
  const annules = new Set(), remplaces = new Set();
  J.forEach(e => {
    const c = e.F.corrige; if (!c) return;
    const refus = id => e.items.some(i => i.id === id && i.etat === 'refuse');
    (c.auge || []).forEach(id => { if (!refus('an-' + id)) annules.add(id); });
    if (c.cle && !e.items.some(i => i.etat === 'refuse')) remplaces.add(c.cle);
  });
  file.forEach(it => { if (it.action === 'auge.annuler' && !it.refus) annules.add((it.donnees || {}).id); });

  const groupes = new Map(), ecartes = new Map();
  faits.forEach(f => {
    const cle = cleDe(f);
    const ou = annules.has(f.id) || annules.has(f.groupe) || remplaces.has(cle) ? ecartes : groupes;
    if (!ou.has(cle)) ou.set(cle, []);
    ou.get(cle).push(f);
  });
  const out = [];
  groupes.forEach((l, cle) => {
    const etat = l.some(f => f.etat === 'refuse') ? 'refuse' : l.some(f => f.etat === 'attente') ? 'attente' : 'parti';
    const date = l[0].date;
    if (date !== today && etat === 'parti' && !J.some(e => e.id === cle && new Date(e.cree).toDateString() === new Date().toDateString())) return;
    const e = J.find(x => x.id === cle), heure = (e && e.heure) || l.map(f => f.heure).filter(Boolean).sort()[0] || '';
    let auge = l.find(f => f.type === 'auge6h'), objet = auge && auge.objet;
    /* une correction garde les photos et le « Vu » de la ligne remplacée */
    if (!auge && e && e.F.corrige && ecartes.has(e.F.corrige.cle)) { auge = ecartes.get(e.F.corrige.cle).find(f => f.type === 'auge6h'); objet = auge && auge.objet; }
    const photos = objet ? objet.photos.length : e ? e.items.filter(i => i.action === 'refus.auge_photo').length : 0;
    const peut = estKevin(ctx) || (date === today && nomme(l[0].qui) === nomme(qui));
    const F = e ? copie(e.F) : formulaireDe(l);
    const ids = [...new Set(l.filter(f => f.etat !== 'refuse' && ['reste', 'jete', 'nettoyage'].includes(f.type)).map(f => f.groupe || f.id))];
    Object.assign(F, {id: nouvelId(new Date()), photos: {}, date: date === today ? '' : date, heure, corrige: {auge: ids, cle, heure: date === today ? heure : ''}});
    delete F.repris;
    out.push({cle, date, heure, qui: l[0].qui, texte: texteDe(l), etat, erreur: (l.find(f => f.erreur) || {}).erreur || '', peutCorriger: peut,
      photos, auge6h: objet || null, vu: (objet && objet.vu_a) || '', F: peut ? F : null});
  });
  return out.sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure));
}

/* ---------- reprise de ce qui vient de la version 0.7.0 ---------- */
/* les envois de l'auge 6 h coupés : l'écran « Auge 6 h » sait les finir, avec SON coffre */
async function reprendre(ctx) {
  CTX = ctx; brancher();
  const M = A.modules.auge;
  if (M && M.reprendre) await M.reprendre();
}
const CLE_REPRIS = 'arvorik_refus_repris';
/* brouillons d'aujourd'hui, de la personne, jamais envoyés. Rien n'est effacé. */
async function ancienBrouillon(ctx) {
  CTX = ctx;
  const F = neuve(new Date()), today = auj(), qui = nomme(moi()), vus = new Set(lireLS(CLE_REPRIS, [])), repris = [], avis = [];
  if (!qui) return null;
  const prendre = k => { if (vus.has(k)) return false; repris.push(k); return true; };
  const deux = h => { if (F.reste.nord === null && F.reste.sud === null) F.reste = {nord: h, sud: h}; };

  /* le nettoyage du lundi d'abord : c'est lui qui donne le nord et le sud séparés. La case reste décochée. */
  const L = A.modules.auge_lundi && A.modules.auge_lundi._calc;
  const br = L ? (lireLS(L.cle(moi()), {}) || {}).br : null;
  if (br && br.jour === today && !br.date && br.jete && br.resteH) {
    const rempli = br.pk || COULOIRS.some(c => br.jete[c].valeur !== '' || br.resteH[c] !== null);
    if (rempli && prendre('lundi:' + qui + ':' + br.id)) {
      COULOIRS.forEach(c => { F.reste[c] = val(br.resteH[c]); });
      const j = COULOIRS.map(c => ({c, q: val(br.jete[c].valeur), u: br.jete[c].unite}));
      const unites = [...new Set(j.filter(x => x.q > 0).map(x => x.u))];
      if (unites.length > 1) avis.push('Jeté à écrire à nouveau : ' + j.map(x => x.c + ' ' + fr(x.q) + ' ' + (UNITES[x.u] ? UNITES[x.u].mot(x.q) : x.u)).join(', ') + '.');
      else j.forEach(x => { F.jete[x.c] = x.q; if (unites.length) F.jete.unite = unites[0]; });
      if (br.pk && br.pk.mode === 'tape') F.poids = br.pk.texte;
      if (estLundi(today)) avis.push('Si l\'auge est nettoyée, coche « Grand nettoyage du lundi ».');
    }
  }

  /* les brouillons de l'écran Refus, un par lot */
  const b = lireLS('arvorik_refus_brouillons_' + qui, null);
  if (b && b.date === today) {
    let photos = []; try { photos = (R().photosGardees ? await R().photosGardees() : []) || []; } catch (e) {}
    Object.keys(b.lots || {}).forEach(code => {
      const x = b.lots[code], lot = lotDe(code);
      if (!lot || !x || x.valide) return;          // validé = déjà dans la file
      const miennes = photos.filter(p => p.date === today && p.qui === qui && p.lot === code && p.snap && p.snap.photo && p.snap.photo.base64);
      if (x.resteMin === null && x.kg === null && !miennes.length) return;
      if (!prendre('refus:' + qui + ':' + today + ':' + code + ':' + (x.n || 0))) return;
      const mauvais = x.chauffe === 'oui' || x.paille === 'oui' || x.mangeable === 'non';
      const h = val(x.resteMin) === null ? null : x.resteMin / 60;
      if (mauvais) avis.push(lot.court + ' : tu avais noté des refus pas bons' + (h === null ? '' : ' (' + fr(h) + ' h)') + '. Écris ce qui est encore bon et ce qui est jeté.');
      else if (code === VL) {
        if (h !== null) deux(h);
        if (x.kgConfirme && val(x.kg) !== null && !F.poids) F.poids = String(x.kg);
      } else if (h !== null || val(x.kg) !== null) F.lots[code] = {bon: h, jete: null, etat: '', kg: val(x.kg) === null ? '' : String(x.kg)};
      if (code === VL) miennes.forEach(p => {
        const c = p.cote === 'entree' ? '1' : '2';
        F.photos[c] = {base64: p.snap.photo.base64, type: p.snap.photo.type || 'image/jpeg', prise_a: today + ' ' + (x.heure || ''), repere: p.cote === 'entree' ? 'Côté entrée' : 'Côté fond', galerie: false};
      });
    });
  }

  /* l'auge 6 h : réponse et photos pas envoyées */
  const cleAuge = 'arvorik_auge_' + qui, auges = lireLS(cleAuge, []);
  const d = (Array.isArray(auges) ? auges : []).filter(x => x.date === today && !x.envoi).pop();
  if (d && (d.reste || Object.keys(d.photos || {}).length) && prendre('auge:' + qui + ':' + d.id)) {
    const min = d.reste && A.modules.auge && A.modules.auge.RESTES ? A.modules.auge.RESTES[d.reste].min : null;
    if (d.chauffe === 'oui') avis.push('Auge 6 h : tu avais noté « ' + (RESTE_AUGE[d.reste] || '?') + ', ça chauffe ». Écris ce qui est encore bon et ce qui est jeté.');
    else if (min !== null) deux(min / 60);
    const coffre = ((A.socle && A.socle.ctx && A.socle.ctx('auge')) || ctx).coffre;
    for (const c of COTES) {
      const x = (d.photos || {})[c]; if (!x) continue;
      let p = null; try { p = coffre ? await coffre.lire(d.id + ':' + c) : null; } catch (e) {}
      if (p && p.base64) F.photos[c] = {base64: p.base64, type: p.type || 'image/jpeg', prise_a: x.prise_a, repere: x.repere, galerie: !!x.galerie};
    }
  }

  if (!repris.length) return null;
  F.repris = repris;
  if (avis.length) F.avis = avis.join(' ');
  return F;
}

A.refusEnvoi = {neuve, charger, estime, manque, actions, envoyer, lignes, reprendre, ancienBrouillon};
})();
