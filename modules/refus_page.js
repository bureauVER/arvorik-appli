/* Refus : auge par auge (et le godet) – Ferme d'Arvorik.
   Accueil : 7 gros boutons. Une auge : 5 étapes, chaque réponse déplie la suivante, tout reste visible et modifiable.
   Chaque auge part en UNE saisie (refus.passage), puis chaque photo à part (refus.passage_photo), avec des numéros fixes : c'est la
   base qui écrit les refus et le jeté. Brouillon : un par auge, par personne et par jour (réponses : localStorage ; photos : coffre).
   La consigne vient de deciderLot (refus.js), jamais recopiée. Voir docs/refus.md. Aucun prix, aucune donnée de la ferme ici. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};

const AUGES = [
  {k: 'vaches_nord', nom: 'Vaches nord', lot: 'VL_BREHAND', couloir: 'nord'},
  {k: 'vaches_sud', nom: 'Vaches sud', lot: 'VL_BREHAND', couloir: 'sud'},
  {k: 'box2', nom: 'Box 2', lot: 'PREPA', box: true},
  {k: 'box3', nom: 'Box 3', lot: 'PREPA', box: true},
  {k: 'hangar', nom: 'Hangar génisses', lot: 'GEN_HANGAR'},
  {k: 'maguelo', nom: 'Maguelo', lot: 'TAR_MAGUELO'},
  {k: 'plemy', nom: 'Plémy', lot: 'GEN_PLEMY'},
  {k: 'godet', nom: 'Godet'}
];
const HEURES = [[0, '0'], [0.5, '½'], [1, '1'], [2, '2'], [3, '3'], [4, '4']];
const RAISONS = ['Appareil en panne', 'Trop sombre', 'Pas le temps', 'Autre'];
const MOMENTS = {avant: 'Photos avant de repousser', apres: 'Photos après avoir repoussé'};
const COTES = {1: 'Un côté', 2: 'L\'autre côté'};
const PLACES = ['avant1', 'avant2', 'apres1', 'apres2'];
const OUINON = [['non', 'Non'], ['partie', 'Une partie'], ['tout', 'Tout']];
const LARGEUR = 1200;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const auj = () => iso(new Date());
const hFr = s => { const m = /(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? Number(m[1]) + '\u00a0h\u00a0' + m[2] : ''; };
const jjmm = s => String(s).slice(8, 10) + '/' + String(s).slice(5, 7);
const estLundi = s => new Date(s + 'T12:00:00').getDay() === 1;
const nb = n => Number(n).toLocaleString('fr-FR', {maximumFractionDigits: 2});
const num = v => { const t = String(v ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : null; };
const urlDe = p => 'data:' + (p.type || 'image/jpeg') + ';base64,' + p.base64;
/* 1 h 30, ½ h, 0 h */
const duree = h => { const m = Math.round(h * 60); return m === 30 ? '½ h' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + pad(m % 60) : ''); };
const auge = k => AUGES.find(a => a.k === k);
const nouvelId = () => 'P' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const S = () => A.refusEnvoi;
const R = () => A.modules.refus;
const arrondi = kg => A.modules.auge_jete._calc.arrondi(kg);

let CTX = null, EL = null, E = null, QUI = '', DU = '', chargee = false, tour = 0;
let VUE = '';               // '' accueil, 'prepas', 'lundi', ou le nom d'une auge
let FAIT = null;            // ce qui vient d'être enregistré (auge à l'écran)
let PASSE = null;           // Kevin, « une autre date » : {date, heure}
let NOTE = '';              // « Ce que tu avais commencé… »
let BR = {};                // brouillons du jour, un par auge
let FILE = new Map();       // saisies encore sur le téléphone : numéro → message du serveur ('' = pas refusée)
let ANCIENNES = [];         // lignes notées avec l'ancien écran
let CONV = 'godet', occupe = false, blocVu = null;
const IMG = {}, VUES = {}, OUVERTES = new Set(), GRATTES = {};

const estKevin = () => /^(kevin|admin)$/.test(((CTX || {}).utilisateur || {}).role || '');
const voit = n => !CTX.voit || CTX.voit(n);
const reglages = () => R().reglagesDe(CTX);
const moi = () => ((CTX || {}).utilisateur || {}).prenom || '';
const qui = () => (CTX.demo ? 'demo_' : '') + R().normPrenom(moi());
const coffre = () => ((A.socle && A.socle.ctx && A.socle.ctx('refus')) || CTX).coffre;
const jourFrais = () => (E && E.jour && E.jour.date === auj()) ? E.jour : null;
/* serveur d'avant : refus.jour sans « passages » */
const serveurVieux = () => !!jourFrais() && !Array.isArray(E.jour.passages);
const lotActif = a => !a.lot || a.lot === 'VL_BREHAND' || reglages().lots.includes(a.lot);
const visible = a => lotActif(a) && (a.k !== 'godet' || voit('auge_jete'));

/* ---------- gardé sur le téléphone ---------- */
const lireLS = (k, d) => { try { const x = JSON.parse(localStorage.getItem(k) || 'null'); return x === null ? d : x; } catch (e) { return d; } };
const ecrireLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const cleBr = () => 'arvorik_refus_auges_' + QUI;
const cleJ = () => 'arvorik_refus_passages_' + QUI;
const clePhoto = (k, place) => 'ra:' + QUI + ':' + k + ':' + place;
const journal = () => { const l = lireLS(cleJ(), []); return Array.isArray(l) ? l : []; };
const journalGarder = l => { const hier = iso(new Date(Date.now() - 864e5)); ecrireLS(cleJ(), l.filter(x => x.date >= hier || x.items.some(i => FILE.has(i)))); };

const neuf = k => ({id: nouvelId(), auge: k, heures: null, juste: false, kg: '', chauffe: '', jete: '', autre: '', raisons: {avant: '', apres: ''}, textes: {avant: '', apres: ''},
  ouvert: {}, photos: {}, gardees: {}, nb: null, prov: '', memeTas: null, corrige: '', heureC: '', date: '', heure: ''});
const vide = d => d.heures === null && !d.juste && !d.kg && !d.chauffe && !d.raisons.avant && !d.raisons.apres && !Object.keys(d.photos).length && d.nb === null && !d.prov && !d.corrige;
const brouillon = k => BR[k] || (BR[k] = neuf(k));
function garder() {
  const b = {};
  Object.keys(BR).forEach(k => { if (!vide(BR[k])) b[k] = BR[k]; });
  if (Object.keys(b).length) ecrireLS(cleBr(), {jour: auj(), b}); else { try { localStorage.removeItem(cleBr()); } catch (e) {} }
}
const oublierPhotos = k => PLACES.forEach(p => { delete IMG[clePhoto(k, p)]; try { coffre().effacer(clePhoto(k, p)).catch(() => {}); } catch (e) {} });
function finirBrouillon(k) { delete BR[k]; oublierPhotos(k); garder(); }

/* le brouillon d'un autre jour n'est jamais envoyé, et l'écran le dit */
function reprendreBrouillons() {
  BR = {};
  const x = lireLS(cleBr(), null);
  if (x && x.b && x.jour === auj()) { Object.keys(x.b).forEach(k => { if (auge(k)) BR[k] = Object.assign(neuf(k), x.b[k]); }); return; }
  if (x && x.b) {
    NOTE = 'Ce que tu avais commencé le ' + jjmm(x.jour) + ' n\'est pas parti (' + Object.keys(x.b).map(k => (auge(k) || {}).nom).filter(Boolean).join(', ') + ').';
    Object.keys(x.b).forEach(oublierPhotos);
    try { localStorage.removeItem(cleBr()); } catch (e) {}
  }
}
async function reprendrePhotos() {
  for (const k of Object.keys(BR)) for (const p of Object.keys(BR[k].photos)) {
    if (IMG[clePhoto(k, p)]) continue;
    let x = null; try { x = await coffre().lire(clePhoto(k, p)); } catch (e) {}
    if (x && x.base64) IMG[clePhoto(k, p)] = x; else delete BR[k].photos[p];
  }
}

/* ---------- les brouillons commencés avec l'ancien écran (0.7.x) : nord et sud donnent deux auges ---------- */
const VIEILLES_PLACES = {vaches_sud: {avant1: '1', avant2: '2'}, vaches_nord: {avant1: '3', avant2: '4'}};
async function convertir(F, photoDe) {
  const notes = [], parts = num(F.poids) !== null && num(F.reste.nord) !== null && num(F.reste.sud) !== null
    ? A.modules.auge_jete._calc.parts(num(F.poids), num(F.reste.nord), num(F.reste.sud)) : null;
  for (const c of ['nord', 'sud']) {
    const k = 'vaches_' + c, h = num(F.reste[c]), photos = [];
    for (const [place, vieille] of Object.entries(VIEILLES_PLACES[k])) { const p = await photoDe(vieille); if (p && p.base64) photos.push([place, p]); }
    const j = num((F.jete || {})[c]);
    if (h === null && !photos.length && !(j > 0)) continue;
    if (BR[k]) continue;
    const d = brouillon(k);
    d.heures = h;
    if (parts) d.kg = String(parts[c]);
    if (j > 0) notes.push('Jeté au ' + c + ' à redire : ' + nb(j) + ' ' + (F.jete.unite || ''));
    for (const [place, p] of photos) await poserImage(k, place, {base64: p.base64, type: p.type || 'image/jpeg'}, {prise_a: p.prise_a || '', galerie: !!p.galerie});
  }
  const LOTS = {PREPA: 'box2', GEN_HANGAR: 'hangar', TAR_MAGUELO: 'maguelo', GEN_PLEMY: 'plemy'};
  Object.keys(F.lots || {}).forEach(code => {
    const x = F.lots[code], k = LOTS[code];
    if (!k || BR[k] || num(x.bon) === null) return;
    const d = brouillon(k); d.heures = num(x.bon); if (num(x.kg) !== null) d.kg = String(num(x.kg));
    if (code === 'PREPA') notes.push('Prépas : vérifie le box 2 et le box 3');
    if (num(x.jete) > 0) notes.push(auge(k).nom + ' : jeté à redire');
  });
  if (notes.length || Object.keys(BR).length) NOTE = 'Ce que tu avais commencé est là.' + (F.avis ? ' ' + F.avis : '') + (notes.length ? ' ' + notes.join('. ') + '.' : '');
  garder();
}
async function reprendreAncien() {
  const cle = 'arvorik_refus_page_' + QUI, x = lireLS(cle, null);
  if (x && x.F) {
    try { localStorage.removeItem(cle); } catch (e) {}
    if (x.jour === auj() && !x.F.corrige && !x.F.motifLundi && !x.F.date) {
      await convertir(x.F, async c => {
        const m = (x.F.photos || {})[c]; if (!m) return null;
        let p = null; try { p = await coffre().lire('rp:' + QUI + ':' + c); } catch (e) {}
        return p && Object.assign({}, m, p);
      });
    } else NOTE = 'Ce que tu avais commencé le ' + jjmm(x.jour) + ' n\'est pas parti.';
    ['1', '2', '3', '4'].forEach(c => { try { coffre().effacer('rp:' + QUI + ':' + c).catch(() => {}); } catch (e) {} });
    return;
  }
  let vieux = null; try { vieux = await S().ancienBrouillon(CTX); } catch (e) { console.warn('Refus, ancien brouillon :', e); }
  if (!vieux) return;
  await convertir(vieux, async c => (vieux.photos || {})[c]);
  if (vieux.repris) ecrireLS('arvorik_refus_repris', lireLS('arvorik_refus_repris', []).concat(vieux.repris).slice(-100));
}

/* ---------- ce qui est noté aujourd'hui ---------- */
async function lireFile() {
  try { FILE = new Map((await CTX.saisiesGardees()).map(x => [x._id, x.refus || ''])); } catch (e) {}
}
const etatDe = j => j.items.some(i => FILE.get(i)) ? 'refuse' : j.items.some(i => FILE.has(i)) ? 'attente' : 'parti';
/* la base et le téléphone ; ce qui a été corrigé ne compte plus */
function passages() {
  const m = new Map(), J = jourFrais();
  ((J && J.passages) || []).forEach(p => m.set(p.id, Object.assign({etat: 'parti'}, p)));
  journal().filter(x => x.date === auj() && !x.passe).forEach(x => {
    const vu = m.get(x.id), etat = etatDe(x);
    const refus = x.items.map(i => FILE.get(i)).find(Boolean);
    m.set(x.id, Object.assign({}, x.x, {prenom: x.qui}, vu, {etat, erreur: refus || ''}));
  });
  const corriges = new Set([...m.values()].filter(p => p.corrige && p.etat !== 'refuse').map(p => p.corrige));
  return [...m.values()].filter(p => !corriges.has(p.id)).sort((a, b) => String(a.heure).localeCompare(String(b.heure)));
}
const derniere = k => passages().filter(p => p.auge === k).pop() || null;
const neuve = id => /^(P|V-|B-)/.test(String(id));
/* noté avec l'ancien écran (téléphone resté en 0.7.3) : les mêmes boutons se cochent */
function ancienFait(a) {
  const J = jourFrais();
  if (a.couloir) {
    const ev = ((E && E.auge && E.auge.evenements) || []).filter(x => x.type === 'reste' && x.couloir === a.couloir && String(x.date).slice(0, 10) === auj() && !neuve(x.id)).pop();
    if (ev) return {heure: ev.heure, heures: ev.unite === 'heure' ? Number(ev.valeur) : null, kg: ev.kg === '' ? null : Number(ev.kg)};
  }
  const x = J && ((J.lots || {})[a.lot] || {}).dernier;
  if (x && x.id && !neuve(x.id)) return {heure: x.heure, heures: x.resteMin === '' ? null : x.resteMin / 60, kg: a.couloir ? x.kgRestant / 2 : x.kgRestant};
  return null;
}
const heuresBonnes = p => p.chauffe === 'tout' ? 0 : (num(p.jeteKg) > 0 && num(p.kgConfirme) > 0) ? p.heures * Math.max(0, p.kgConfirme - p.jeteKg) / p.kgConfirme : p.heures;
const kgBons = p => p.chauffe === 'tout' ? 0 : num(p.kgConfirme) === null ? null : Math.max(0, p.kgConfirme - (num(p.jeteKg) || 0));
function statut(a) {
  if (a.k === 'godet') {
    const g = passages().filter(p => p.auge === 'godet');
    if (!g.length) return {t: 'Pas encore fait', c: ''};
    if (g.some(p => p.etat === 'refuse')) return {t: 'À corriger', c: 'b'};
    if (g.some(p => p.etat === 'attente')) return {t: 'Gardé sur le téléphone', c: 'w'};
    const n = g.reduce((s, p) => s + (Number(p.nbGodets) || 0), 0);
    return {t: nb(n) + (n > 1 ? ' godets notés' : ' godet noté'), c: 'ok'};
  }
  const p = derniere(a.k);
  if (p && p.etat === 'refuse') return {t: 'À corriger', c: 'b'};
  if (p && p.etat === 'attente') return {t: 'Gardé sur le téléphone', c: 'w'};
  const x = p ? {heure: p.heure, heures: heuresBonnes(p), kg: kgBons(p)} : ancienFait(a);
  if (!x) return {t: BR[a.k] && !vide(BR[a.k]) ? 'Commencé' : 'Pas encore fait', c: ''};
  return {t: 'Fait à ' + hFr(x.heure) + (x.heures === null ? '' : ' · ' + duree(x.heures)) + (x.kg === null ? '' : ' · environ ' + nb(Math.round(x.kg)) + ' kg'), c: 'ok'};
}
/* la tuile d'accueil (refus.js) : les deux côtés des vaches sont-ils notés sur ce téléphone ? */
function vachesNotees(ctx) {
  const c = ctx || CTX; if (!c) return null;
  const cle = 'arvorik_refus_passages_' + (c.demo ? 'demo_' : '') + R().normPrenom((c.utilisateur || {}).prenom || '');
  const l = lireLS(cle, []).filter(x => x.date === auj() && !x.passe), n = ['vaches_nord', 'vaches_sud'].map(k => l.filter(x => x.x.auge === k).pop());
  return n[0] && n[1] ? {attente: n.some(x => x.items.some(i => FILE.has(i)))} : null;
}

/* ---------- les kilos ---------- */
/* kg de ration par heure pour cette auge ; null = inconnu */
function consoDe(a) {
  const c = ((E && E.jour) || {}).consoAuge, x = c && Number(c[a.k]);
  if (x > 0) return x;
  const s = reglages();
  if (a.couloir) {
    const total = s.conso.VL_BREHAND || Number(E && E.taux) || Number((((E || {}).jour || {}).consoH || {}).VL_BREHAND);
    return total > 0 ? total / 2 : null;
  }
  if (a.box) return null;
  const v = s.conso[a.lot] || Number((((E || {}).jour || {}).consoH || {})[a.lot]);
  return v > 0 ? v : null;
}
function conversion() {
  const l = (((E && E.conversions) || [])).filter(c => c.unite === 'godet' && Number(c.kg_par_unite) > 0).sort((x, y) => String(x.du).localeCompare(String(y.du)));
  return l[l.length - 1] || null;
}
function estime(d) {
  if (d.auge === 'godet') { const c = conversion(); return c && d.nb ? arrondi(c.kg_par_unite * d.nb) : null; }
  if (d.heures === null) return null;
  const c = consoDe(auge(d.auge));
  return c ? arrondi(d.heures * c) : d.heures === 0 ? 0 : null;
}
/* le poids confirmé ou écrit ; null = pas encore */
const kgDe = d => { if (d.kg !== '') return num(d.kg); return d.juste ? estime(d) : null; };
const kgJete = d => d.chauffe === 'tout' ? kgDe(d) : d.chauffe === 'partie' || d.autre === 'partie' ? num(d.jete) : d.autre === 'tout' ? kgDe(d) : 0;
const toutJete = d => d.chauffe === 'tout' || d.autre === 'tout';
const kgBon = d => { const k = kgDe(d); return k === null ? null : toutJete(d) ? 0 : Math.max(0, k - (kgJete(d) || 0)); };

/* ---------- le même tas ---------- */
/* jeté déjà noté aujourd'hui du même côté : pour le godet, les auges ; pour une auge, les godets */
function memeTas(d) {
  if (d.auge === 'godet') {
    if (!d.prov) return [];
    const cote = c => d.prov === 'tout' || c === d.prov || c === 'tout';
    const l = passages().filter(p => auge(p.auge).couloir && num(p.jeteKg) > 0 && !p.lie_a && cote(auge(p.auge).couloir))
      .map(p => ({id: p.id, kg: p.jeteKg, heure: p.heure, cote: auge(p.auge).couloir}));
    const pris = new Set(passages().filter(p => p.auge === 'godet' && p.id !== d.corrige && p.lie_a).flatMap(p => String(p.lie_a).split(',')));
    const J = jourFrais();
    ((J && J.jetes) || []).forEach(x => { if (!neuve(x.id) && cote(x.couloir)) l.push({id: x.id, kg: x.kg, heure: x.heure, cote: x.couloir}); });
    return l.filter(x => !pris.has(x.id));
  }
  const a = auge(d.auge);
  if (!a.couloir || !(kgJete(d) > 0)) return [];
  return passages().filter(p => p.auge === 'godet' && !p.lie_a && (p.provenance === a.couloir || p.provenance === 'tout'))
    .map(p => ({id: p.id, kg: p.kgConfirme, heure: p.heure, cote: p.provenance, godet: true}));
}
function phraseTas(l) {
  const x = l[l.length - 1], kg = l.reduce((s, y) => s + Number(y.kg), 0), ou = x.cote === 'tout' ? 'des deux côtés' : 'au ' + x.cote;
  return x.godet ? 'Tu as déjà noté un godet de ' + nb(Math.round(kg)) + ' kg à ' + hFr(x.heure) + '. C\'est le même tas ?'
    : 'Tu as déjà noté ' + nb(Math.round(kg)) + ' kg jetés ' + ou + ' à ' + hFr(x.heure) + '. C\'est le même tas ?';
}

/* ---------- les étapes : ce qui est répondu ---------- */
const aPhoto = (d, place) => !!d.photos[place] || !!d.gardees[place];
const momentOk = (d, m) => !!PASSE || [1, 2].every(c => aPhoto(d, m + c) || raisonDe(d, m));
const raisonDe = (d, m) => d.raisons[m] === 'Autre' ? d.textes[m].trim() : d.raisons[m];
const godetPhotoOk = d => !!PASSE || aPhoto(d, 'avant1') || !!raisonDe(d, 'avant');
function etapes(d) {
  if (d.auge === 'godet') {
    const tas = memeTas(d);
    return [godetPhotoOk(d), !!d.prov && (!tas.length || d.memeTas !== null), d.nb !== null, kgDe(d) !== null && kgDe(d) >= 1];
  }
  const chauffe = d.chauffe === 'non' || d.chauffe === 'tout' || (d.chauffe === 'partie' && num(d.jete) > 0);
  const autre = d.autre !== 'partie' || num(d.jete) > 0;
  const tas = memeTas(d);
  return [momentOk(d, 'avant'), d.heures !== null, kgDe(d) !== null, chauffe && autre && (!tas.length || d.memeTas !== null), momentOk(d, 'apres')];
}
function manque(d) {
  const e = etapes(d);
  if (d.auge === 'godet') {
    if (!e[0]) return 'Prends la photo, ou dis pourquoi.';
    if (!d.prov) return 'Dis d\'où il vient.';
    if (!e[1]) return 'Dis si c\'est le même tas.';
    if (!e[2]) return 'Combien de godets ?';
    return e[3] ? '' : estime(d) === null ? 'Écris le poids, à peu près.' : 'Confirme le poids.';
  }
  if (!e[0]) return 'Prends la photo, ou dis pourquoi.';
  if (!e[1]) return 'Dans combien d\'heures cette auge sera vide ?';
  if (!e[2]) return estime(d) === null ? 'Écris le poids, à peu près.' : 'Confirme le poids.';
  if (!e[3]) return d.chauffe === '' ? 'Réponds : ça chauffe ?' : memeTas(d).length && d.memeTas === null ? 'Dis si c\'est le même tas.' : 'Combien tu jettes ?';
  return e[4] ? '' : 'Prends la photo, ou dis pourquoi.';
}

/* ---------- la consigne (deciderLot seul) et l'heure de fin ---------- */
function consigneDe(d, heure) {
  const a = auge(d.auge), lot = R().LOTS.find(l => l.code === a.lot), m = new Date(), h = /^(\d\d):(\d\d)$/.exec(heure);
  if (h) m.setHours(Number(h[1]), Number(h[2]), 0, 0);
  const tout = toutJete(d), c = consoDe(a), total = c ? (a.couloir ? c * 2 : c) : 0;
  const heuresBon = tout ? 0 : kgDe(d) > 0 && kgJete(d) > 0 ? d.heures * kgBon(d) / kgDe(d) : d.heures;
  const x = R().deciderLot({resteMin: Math.round(heuresBon * 60), kg: kgBon(d), consoH: total, chauffe: d.chauffe === 'tout' ? 'oui' : 'non', paille: d.autre === 'tout' ? 'oui' : 'non',
    mangeable: tout ? 'non' : 'oui', lotCode: a.lot, nomLot: lot.nom, maintenant: m, temps: (((E && E.jour) || {}).tempsRef || {})[lot.tournee] || null},
  reglages(), {lots: ((E && E.jour) || {}).lots || {}});
  if (!x) return null;
  /* kilos écrits à la main : ils donnent l'heure de fin, quand la consommation est connue */
  const est = estime(d), corrige = est !== null && kgDe(d) !== est;
  const min = corrige && c ? kgBon(d) / c * 60 : heuresBon * 60;
  const conso = ((E && E.jour) || {}).conso;
  const source = conso && conso.texte && (a.couloir) ? conso.texte : c && (corrige) ? 'd\'après la ration du jour' : c ? 'd\'après la ration du jour' : 'd\'après ce que tu as noté';
  return Object.assign(x, {finAffiche: tout ? '' : hm(new Date(m.getTime() + min * 60000)), source, jetePartie: !tout && kgJete(d) > 0});
}

/* ---------- envoi : la saisie, puis chaque photo à part, avec des numéros fixes ---------- */
async function envoyer(k) {
  const d = BR[k]; if (!d || occupe || manque(d)) return;
  occupe = true; dessiner();
  const a = auge(k), godet = k === 'godet', m = new Date(), heure = PASSE ? PASSE.heure : d.corrige && d.heureC ? d.heureC : hm(m);
  const consigne = godet ? null : consigneDe(d, heure);
  const tas = memeTas(d), lie = d.memeTas === true ? tas.map(x => x.id).join(',') : '';
  const x = {id: d.id, auge: k, heure, consigne: consigne ? consigne.consigneNotee : '', cas: consigne ? consigne.cas : '', impose: consigne ? !!(consigne.impose || consigne.jete) : false,
    kgEstime: estime(d) ?? '', kgConfirme: kgDe(d), corrige: d.corrige, memeTas: d.memeTas === true, lie_a: lie, raisons: {}};
  if (godet) Object.assign(x, {nbGodets: d.nb, provenance: d.prov});
  else Object.assign(x, {heures: d.heures, chauffe: d.chauffe, jeteKg: kgJete(d) || 0});
  if (PASSE) x.date = PASSE.date;
  PLACES.filter(p => (godet ? p === 'avant1' : true) && !aPhoto(d, p)).forEach(p => { const r = PASSE ? '' : raisonDe(d, p.slice(0, -1)); if (r) x.raisons[p] = r; });
  const photos = PLACES.filter(p => d.photos[p] && IMG[clePhoto(k, p)] && !PASSE && (!godet || p === 'avant1'));
  const items = [d.id].concat(photos.map(p => d.id + '-p' + p));
  const entree = {id: d.id, date: PASSE ? PASSE.date : auj(), passe: !!PASSE, qui: moi(), items,
    x: Object.assign({}, x, {photos: photos.map(p => ({moment: p.slice(0, -1), cote: p.slice(-1)}))})};
  const cree = m.getTime();
  try {
    journalGarder(journal().filter(y => y.id !== d.id).concat(entree));
    items.forEach(i => FILE.set(i, ''));
    let rep = await CTX.api('refus.passage', Object.assign({_ecriture: true, _file: true, _id: d.id, _cree: cree}, x));
    if (rep && rep.passages) E.jour = rep;
    for (const p of photos) {
      const img = IMG[clePhoto(k, p)];
      await CTX.api('refus.passage_photo', {_ecriture: true, _file: true, _id: d.id + '-p' + p, _cree: cree, id: d.id, moment: p.slice(0, -1), cote: Number(p.slice(-1)),
        prise_a: d.photos[p].prise_a, galerie: d.photos[p].galerie, photo: {base64: img.base64, type: img.type || 'image/jpeg'}});
    }
    finirBrouillon(k);
    FAIT = {auge: k, id: x.id, consigne, x};
    signaler();
  } catch (e) {
    journalGarder(journal().filter(y => y.id !== d.id));
    CTX.bandeau('Pas enregistré : ' + e.message, 'w');
  }
  occupe = false;
  await lireFile();
  if (EL && EL.isConnected) { dessiner(); if (FAIT) window.scrollTo(0, 0); }
}
const signaler = () => { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'refus'}})); } catch (e) {} };

/* ---------- lundi : le nettoyage reste celui de « auge_lundi » ---------- */
/* nord et sud pas encore notés : comme avant, le reste de lundi donne aussi la ligne des vaches (une seule) */
function suiteLundi(donnees) {
  if (donnees.date || ['vaches_nord', 'vaches_sud'].every(k => derniere(k) || ancienFait(auge(k)))) return;
  const F = S().neuve(new Date(), E);
  Object.assign(F, {lundi: true, reste: {nord: donnees.resteH.nord, sud: donnees.resteH.sud}, heure: donnees.heure,
    poids: donnees.resteConfirmeKg === undefined ? '' : String(donnees.resteConfirmeKg)});
  const a = S().actions(F, E, CTX).find(x => x.action === 'refus.enregistrer');
  if (a) CTX.api(a.action, a.donnees).then(r => R().noterReponse('enregistrer', a.donnees, r)).catch(e => CTX.bandeau(e.message, 'w'));
}
function preparerLundi() {
  const M = A.modules.auge_lundi, reste = {nord: null, sud: null}, jete = {nord: 0, sud: 0}, dits = [];
  ['nord', 'sud'].forEach(c => {
    const p = derniere('vaches_' + c), x = p ? {heures: heuresBonnes(p)} : ancienFait(auge('vaches_' + c));
    if (x && x.heures !== null) reste[c] = Math.min(48, Math.round(x.heures * 2) / 2);
  });
  passages().filter(p => num(p.jeteKg) > 0).forEach(p => { const c = p.auge === 'godet' ? p.provenance : auge(p.auge).couloir; if (c) { if (c !== 'sud') jete.nord = 1; if (c !== 'nord') jete.sud = 1; dits.push(nb(Math.round(p.auge === 'godet' ? p.kgConfirme : p.jeteKg)) + ' kg à ' + hFr(p.heure)); } });
  M.depuisRefus = {reste, jete, texte: dits.length ? 'Déjà noté aujourd\'hui : ' + dits.join(', ') + ' jetés. Note seulement ce que tu jettes en plus.' : '', suite: suiteLundi};
}

/* ---------- le dessin ---------- */
const q = s => EL.querySelector(s);
function note(cl, t, plus) { return `<div class="rp-note ${cl}" role="status">${esc(t)}${plus || ''}</div>`; }
function htmlMessages() {
  const l = [];
  if (CTX.enLigne && !CTX.enLigne()) l.push(note('w', 'Pas de réseau : ce que tu notes est gardé sur le téléphone et partira tout seul.'));
  else if (chargee && E.erreur && !E.jour) l.push(note('w', E.erreur));
  if (serveurVieux()) l.push(note('w', 'Le serveur n\'est pas encore à jour : tes saisies attendent sur le téléphone et partiront toutes seules après.'));
  if (NOTE) l.push(note('i', NOTE));
  if (PASSE) l.push(note('i', 'Jour passé : ' + jjmm(PASSE.date) + ' à ' + hFr(PASSE.heure) + '. Seules les vaches et le godet.', '<button type="button" class="rp-b" data-a="aujourdhui">Revenir à aujourd\'hui</button>'));
  return l.join('');
}
const bouton = a => {
  const s = PASSE ? {t: 'Jour passé', c: ''} : statut(a);
  return `<button type="button" class="rp-auge ${s.c}" data-auge="${a.k}"><b>${a.nom}</b><small>${esc(s.t)}</small></button>`;
};
function htmlAccueil() {
  const liste = AUGES.filter(a => visible(a) && !a.box && (!PASSE || a.couloir || a.k === 'godet'));
  const boxes = AUGES.filter(a => a.box && visible(a));
  const prepas = boxes.length && !PASSE ? `<button type="button" class="rp-auge ${boxes.every(a => statut(a).c === 'ok') ? 'ok' : boxes.map(a => statut(a).c).find(c => c === 'b' || c === 'w') || ''}" data-a="prepas"><b>Prépas</b><small>${esc(boxes.map(a => a.nom + ' : ' + (statut(a).c === 'ok' ? 'fait' : statut(a).t.toLowerCase())).join(' · '))}</small></button>` : '';
  const avant = liste.filter(a => a.couloir), apres = liste.filter(a => !a.couloir);
  const lundi = !PASSE && (estLundi(auj()) || estKevin() && E && E.lundiOublie) && voit('auge_lundi') && A.modules.auge_lundi;
  return `<div class="rp-tete"><h2>Refus</h2></div>${htmlMessages()}
    ${E && E.lundiOublie && estKevin() && !PASSE ? note('w', 'Lundi, pas de nettoyage noté. Combien restait-il avant la première mélangeuse ?', '<button type="button" class="rp-b" data-a="lundi">Le noter</button>') : ''}
    <div class="rp-auges">${avant.map(bouton).join('')}${prepas}${apres.map(bouton).join('')}</div>
    ${PASSE ? '' : htmlNotes()}
    ${PASSE ? '' : htmlGrattage()}
    ${lundi ? '<button type="button" class="rp-large" data-a="lundi">Grand nettoyage du lundi</button>' : ''}
    ${estKevin() ? htmlKevin() : ''}`;
}
function htmlPrepas() {
  return `<div class="rp-tete"><button type="button" class="rp-lien" data-a="retour">‹ Refus</button><h2>Prépas</h2></div>${htmlMessages()}
    <div class="rp-auges">${AUGES.filter(a => a.box && visible(a)).map(bouton).join('')}</div>`;
}

/* ---------- une auge ---------- */
const etape = (n, titre, corps) => `<section class="rp-etape" data-etape="${n}"><h3><span>${n}</span> ${esc(titre)}</h3>${corps}</section>`;
const choix = (attr, l, v) => `<div class="rp-choix n${l.length}">${l.map(([x, t]) => `<button type="button" ${attr}="${x}" aria-pressed="${v === x}">${t}</button>`).join('')}</div>`;
function casePhoto(d, place, titre) {
  const p = d.photos[place], img = IMG[clePhoto(d.auge, place)];
  return `<div class="rp-case${aPhoto(d, place) ? ' ok' : ''}"><button type="button" class="rp-prendre" data-photo="${place}" aria-label="${esc('Photo, ' + titre)}">
    ${p && img ? `<img alt="" src="${urlDe(img)}">` : '<span aria-hidden="true">📷</span>'}<b>${esc(titre)}</b>${p ? '<small>Prise ✓</small>' : d.gardees[place] ? '<small>Déjà envoyée ✓</small>' : ''}</button>
    <button type="button" class="rp-gal" data-galerie="${place}" aria-label="${esc('Galerie, ' + titre)}">Galerie</button>
    ${aPhoto(d, place) ? '' : `<button type="button" class="rp-lien" data-impossible="${place}" aria-expanded="${!!d.ouvert[place.slice(0, -1)]}">Impossible ?</button>`}</div>`;
}
function raisonsHtml(d, m) {
  if (!d.ouvert[m] && !d.raisons[m]) return '';
  return `<div class="rp-raisons" role="group" aria-label="Pourquoi pas de photo ?">${RAISONS.map(r => `<button type="button" data-raison="${m}" data-v="${r}" aria-pressed="${d.raisons[m] === r}">${r}</button>`).join('')}
    ${d.raisons[m] === 'Autre' ? `<input type="text" maxlength="120" data-k="texte-${m}" data-texte="${m}" value="${esc(d.textes[m])}" placeholder="Dis pourquoi" aria-label="Pourquoi pas de photo">` : ''}</div>`;
}
const photos = (d, m) => `<div class="rp-photos">${[1, 2].map(c => casePhoto(d, m + c, COTES[c])).join('')}</div>${raisonsHtml(d, m)}`;
const pasAPas = (attr, v, unite) => `<span class="rp-pas"><button type="button" data-${attr}="-1" aria-label="Moins">−</button><output>${v === null ? '—' : unite(v)}</output><button type="button" data-${attr}="1" aria-label="Plus">+</button></span>`;
const champKg = (d, label) => `<label class="rp-champ">${label} (kg)<input type="text" inputmode="decimal" autocomplete="off" data-k="kg" data-kg value="${esc(d.kg)}"></label>`;
function poidsHtml(d) {
  const e = estime(d);
  if (e === null) return champKg(d, 'Écris le poids, à peu près');
  const corriger = d.kg !== '' || d.corr;
  return `<p class="rp-env">Ça fait environ ${nb(e)} kg.</p><div class="rp-choix n2"><button type="button" data-juste aria-pressed="${d.juste && !corriger}">C'est juste</button><button type="button" data-corr aria-pressed="${corriger}">Corriger</button></div>
    ${corriger ? champKg(d, 'Le bon poids') : ''}`;
}
function jeteHtml(d) {
  return `<div class="rp-ajuste"><span>Combien tu jettes ? (kg)</span><span class="rp-pas"><button type="button" data-j="-1" aria-label="Moins">−</button><input type="text" inputmode="decimal" autocomplete="off" data-k="jete" data-jete value="${esc(d.jete)}" aria-label="Kilos jetés"><button type="button" data-j="1" aria-label="Plus">+</button></span></div>`;
}
function tasHtml(d) {
  const l = memeTas(d);
  return l.length ? `<div class="rp-tas"><p>${esc(phraseTas(l))}</p>${choix('data-tas', [['oui', 'Oui'], ['non', 'Non']], d.memeTas === null ? '' : d.memeTas ? 'oui' : 'non')}</div>` : '';
}
function chauffeHtml(d) {
  const jete = d.chauffe === 'partie' || d.autre === 'partie';
  const autre = d.chauffe === 'non' ? (d.autre ? `<div class="rp-autre"><p class="rp-petit">Trop de paille, pas mangé :</p>${choix('data-autre', [['partie', 'Une partie'], ['tout', 'Tout'], ['', 'Rien']], d.autre === 'ouvert' ? '?' : d.autre)}</div>`
    : '<button type="button" class="rp-lien" data-autre="ouvert">Je jette pour une autre raison</button>') : '';
  return choix('data-chauffe', OUINON, d.chauffe) + autre + (jete ? jeteHtml(d) : '')
    + (d.chauffe === 'partie' || d.chauffe === 'tout' || d.autre === 'partie' || d.autre === 'tout' ? '<p class="rp-metha">Ce qui n\'est plus bon : fumière de la métha.</p>' : '') + tasHtml(d);
}
function htmlEtapes(d) {
  const e = etapes(d), ouverte = n => !!d.corrige || e.slice(0, n - 1).every(Boolean);
  if (d.auge === 'godet') {
    const c = conversion(), est = estime(d);
    const corps = [
      () => PASSE ? '<p class="rp-petit">Jour passé : pas de photo.</p>' : `<div class="rp-photos un">${casePhoto(d, 'avant1', 'L\'intérieur')}</div>${raisonsHtml(d, 'avant')}`,
      () => choix('data-prov', [['nord', 'Nord'], ['sud', 'Sud'], ['tout', 'Les deux']], d.prov) + tasHtml(d),
      () => choix('data-nb', [[1, '1'], [2, '2'], [3, '3']], d.nb) + `<div class="rp-ajuste"><span class="rp-petit">± ½</span>${pasAPas('nbpas', d.nb, nb)}</div>`,
      () => (est === null ? '<p class="rp-env">Estimé : ce godet n\'a jamais été pesé.</p>' : `<p class="rp-petit">Estimé, godet pesé le ${jjmm(c.du)}.</p>`) + poidsHtml(d)
    ];
    const titres = [PASSE ? 'Photo' : 'Photo de l\'intérieur, refus dedans', 'D\'où il vient ?', 'Combien de godets ?', 'Les kilos'];
    return titres.map((t, i) => ouverte(i + 1) ? etape(i + 1, t, corps[i]()) : '').join('');
  }
  const h = d.heures;
  const corps = [
    () => PASSE ? '<p class="rp-petit">Jour passé : pas de photo.</p>' : photos(d, 'avant'),
    () => `<div class="rp-choix n6">${HEURES.map(([v, t]) => `<button type="button" data-h="${v}" aria-pressed="${h === v}">${t}</button>`).join('')}</div><div class="rp-ajuste"><span class="rp-petit">± ½ h</span>${pasAPas('hpas', h, duree)}</div>`,
    () => poidsHtml(d),
    () => chauffeHtml(d),
    () => PASSE ? '<p class="rp-petit">Jour passé : pas de photo.</p>' : photos(d, 'apres')
  ];
  const titres = [PASSE ? 'Photos' : MOMENTS.avant, 'Dans combien d\'heures cette auge sera vide ?', 'Les kilos', 'Ça chauffe ?', PASSE ? 'Photos' : MOMENTS.apres];
  return titres.map((t, i) => ouverte(i + 1) ? etape(i + 1, t, corps[i]()) : '').join('');
}
const boutonEnvoi = d => { const k = d.auge === 'godet' ? kgDe(d) : kgBon(d); return k === null ? 'Enregistrer' : d.auge === 'godet' ? 'Enregistrer le godet · ' + nb(Math.round(k)) + ' kg' : 'Enregistrer · ' + nb(Math.round(k)) + ' kg à l\'auge'; };
function htmlAuge(k) {
  const a = auge(k), tete = `<div class="rp-tete"><button type="button" class="rp-lien" data-a="retour">‹ Refus</button><h2>${a.nom}</h2></div>`;
  if (FAIT && FAIT.auge === k) return tete + htmlFait();
  const d = brouillon(k), ouvertes = htmlEtapes(d), dernier = d.corrige || etapes(d).slice(0, -1).every(Boolean), m = manque(d);
  return tete + htmlMessages()
    + (d.corrige ? note('i', 'Tu corriges la saisie de ' + hFr(d.heureC) + '. Les photos déjà envoyées sont gardées.', '<button type="button" class="rp-b" data-a="laisser">Ne pas corriger</button>') : '')
    + ouvertes
    + (dernier ? `<div class="rp-bas"><button type="button" class="rp-env-b" data-a="envoyer" ${m || occupe ? 'disabled' : ''}>${boutonEnvoi(d)}</button><p data-manque aria-live="polite">${esc(occupe ? 'Envoi…' : m)}</p></div>` : '');
}
const suivante = k => AUGES.filter(a => a.k !== 'godet' && visible(a) && (!PASSE || a.couloir) && a.k !== k).find(a => PASSE ? AUGES.indexOf(a) > AUGES.indexOf(auge(k)) : statut(a).c === '') || null;
function htmlFait() {
  const j = journal().find(x => x.id === FAIT.id), etat = j ? etatDe(j) : 'parti', c = FAIT.consigne, s = suivante(FAIT.auge);
  const etatTxt = etat === 'attente' ? '<p class="rp-etat w">Gardé sur le téléphone, pas encore parti.</p>' : etat === 'refuse' ? `<p class="rp-etat b">À corriger : ${esc(j.items.map(i => FILE.get(i)).find(Boolean))}</p>` : '';
  const corps = FAIT.auge === 'godet'
    ? `<p>${nb(FAIT.x.nbGodets)} godet(s), environ ${nb(Math.round(FAIT.x.kgConfirme))} kg.</p><p class="rp-metha">Vide-le à la fumière de la métha.</p>`
    : (c ? `<div class="rp-consigne ${esc(c.couleur)}"><b>${esc(c.consigne)}</b><p>${esc(c.detail)}</p></div>` : '')
      + (c && c.jetePartie ? '<p class="rp-metha">Jette ce qui n\'est plus bon : fumière de la métha.</p>' : '')
      + (c && c.finAffiche ? `<p class="rp-fin">Jusqu'à ${esc(hFr(c.finAffiche))} <small>· ${esc(c.source)}</small></p>` : '');
  return `<div class="rp-fait" role="status"><b>C'est noté.</b>${etatTxt}${corps}</div>
    ${s ? `<button type="button" class="rp-env-b" data-auge="${s.k}">Auge suivante : ${s.nom}</button>` : ''}
    <button type="button" class="rp-large" data-a="retour">Retour aux auges</button>`;
}

/* ---------- « Noté aujourd'hui » ---------- */
const peutCorriger = p => estKevin() || R().normPrenom(p.prenom) === R().normPrenom(moi());
function textePassage(p) {
  const a = auge(p.auge);
  if (p.auge === 'godet') return 'Godet (' + (p.provenance === 'tout' ? 'nord et sud' : p.provenance) + ') : ' + nb(p.nbGodets) + ', ' + nb(Math.round(p.kgConfirme)) + ' kg';
  const j = num(p.jeteKg) > 0 ? ', jeté ' + nb(Math.round(p.jeteKg)) + ' kg' : '', k = kgBons(p);
  return a.nom + ' : ' + duree(heuresBonnes(p)) + (k === null ? '' : ', ' + nb(Math.round(k)) + ' kg') + j;
}
function sansPhoto(p) {
  const r = p.raisons || {}, l = [...new Set(Object.keys(r).map(k => (k.startsWith('avant') ? 'avant : ' : 'après : ') + r[k]))];
  return l.length ? 'sans photo : ' + l.join(', ') : '';
}
function photosVues(ids) { return `<div class="rp-vues">${ids.map(([id, leg]) => VUES[id] ? `<figure><img alt="Photo de l'auge" src="${VUES[id]}"><figcaption>${esc(leg)}</figcaption></figure>` : `<span class="rp-petit">${VUES[id] === '' ? 'Photo pas lue' : 'Photo…'}</span>`).join('')}</div>`; }
function idsPhotos(p) { return (p.photos || []).filter(x => x.id).map(x => [x.id, (x.moment === 'avant' ? 'Avant' : 'Après') + ', ' + COTES[x.cote]]); }
function htmlNotes() {
  const l = passages().slice().reverse();
  const moiAussi = l.map(p => {
    const ids = estKevin() ? idsPhotos(p) : [], sans = sansPhoto(p);
    return `<li data-cle="${esc(p.id)}"><div class="rp-l"><span>${esc(hFr(p.heure))} · <b>${esc(p.prenom || '')}</b> · ${esc(textePassage(p))}${estKevin() && sans ? ' · ' + esc(sans) : ''}${p.vu_a ? ' · vu à ' + esc(hFr(p.vu_a)) : ''}</span>
      ${peutCorriger(p) && p.etat !== 'refuse' ? '<button type="button" class="rp-b" data-a="corriger">Corriger</button>' : ''}</div>
      ${p.etat === 'attente' ? '<p class="rp-etat w">Gardé sur le téléphone, pas encore parti.</p>' : p.etat === 'refuse' ? `<p class="rp-etat b">À corriger : ${esc(p.erreur)}</p>` : ''}
      ${estKevin() ? `<div class="rp-kev">${ids.length ? '<button type="button" class="rp-b" data-a="voir">Voir les photos</button>' : ''}${p.vu_a || p.etat !== 'parti' ? '' : '<button type="button" class="rp-b" data-a="vu">Vu</button>'}</div>${OUVERTES.has(p.id) ? photosVues(ids) : ''}` : ''}</li>`;
  });
  const vieilles = ANCIENNES.map(x => {
    const a = x.auge6h, ids = estKevin() && a ? (a.photos || []).filter(p => p.id).map(p => [p.id, p.repere || '']) : [];
    return `<li data-cle="${esc(x.cle)}"><div class="rp-l"><span>${x.date === auj() ? '' : 'le ' + esc(jjmm(x.date)) + ' · '}${esc(hFr(x.heure))} · <b>${esc(x.qui)}</b> · ${esc(x.texte)}${x.photos ? ' · ' + x.photos + ' photo' + (x.photos > 1 ? 's' : '') : ''}${x.vu ? ' · vu à ' + esc(hFr(x.vu)) : ''}</span>
      ${x.peutCorriger && x.jetes.length && x.etat === 'parti' ? '<button type="button" class="rp-b" data-a="annuler-jete">Annuler le jeté</button>' : ''}</div>
      ${x.etat === 'attente' ? '<p class="rp-etat w">Gardé sur le téléphone, pas encore parti.</p>' : x.etat === 'refuse' ? `<p class="rp-etat b">À corriger : ${esc(x.erreur)}</p>` : ''}
      ${estKevin() && a ? `<div class="rp-kev">${ids.length ? '<button type="button" class="rp-b" data-a="voir">Voir les photos</button>' : ''}${x.vu ? '' : '<button type="button" class="rp-b" data-a="vu">Vu</button>'}</div>${OUVERTES.has(x.cle) ? photosVues(ids) : ''}` : ''}</li>`;
  });
  const tout = moiAussi.concat(vieilles);
  return tout.length ? `<div class="rp-carte rp-notes"><h3>Noté aujourd'hui</h3><ul>${tout.join('')}</ul></div>` : '';
}
/* les saisies de l'ancien écran (ce téléphone, sa file, ou un autre) : sans ce que les auges ont écrit */
async function lireAnciennes() {
  const n = ++tour;
  const J = E.jour || {}, lots = {};
  Object.keys(J.lots || {}).forEach(c => { const x = J.lots[c]; lots[c] = x && x.dernier && neuve(x.dernier.id) ? Object.assign({}, x, {dernier: null}) : x; });
  const auge2 = E.auge && Object.assign({}, E.auge, {evenements: (E.auge.evenements || []).filter(x => !neuve(x.id))});
  let l = []; try { l = await S().lignes(Object.assign({}, E, {jour: Object.assign({}, J, {lots}), auge: auge2}), CTX); } catch (e) { console.warn('Refus, lignes :', e); }
  if (n !== tour) return;
  ANCIENNES = l.map(x => Object.assign(x, {jetes: ((E.auge && E.auge.evenements) || []).filter(e => e.type === 'jete' && !neuve(e.id) && e.auteur === x.qui && e.heure === x.heure && String(e.date).slice(0, 10) === x.date).map(e => e.id)}));
}

/* ---------- gratter l'auge ---------- */
function htmlGrattage() {
  const s = reglages(), J = (E.jour || {}).lots || {}, du = [];
  const faits = Object.assign({}, GRATTES);
  const att = lireLS('arvorik_refus_attente', null); if (att && att.date === auj()) Object.keys(att.gratt || {}).forEach(k => { faits[k] = 'attente'; });
  const l = s.lots.map(code => R().LOTS.find(x => x.code === code)).filter(Boolean).map(lot => {
    const g = (J[lot.code] || {}).grattage, fait = faits[lot.code], e = R().etatGrattage(fait ? 0 : g ? g.jours : null, g ? g.sur7 : 0, s);
    if (!fait && s.lotsGrattage.includes(lot.code) && e.niveau === 'consigne') du.push(lot.court);
    const dit = fait ? 'Gratté aujourd\'hui' + (fait === 'attente' ? ' (gardé sur le téléphone, pas encore parti)' : '') + '.' : e.texte;
    return `<div class="rp-ligne"><div><b>${esc(lot.court)}</b><small>${esc(chargee ? dit : 'Chargement…')}</small></div>
      <button type="button" class="rp-b" data-gratte="${lot.code}" aria-label="${esc('Grattée : ' + lot.court)}">Grattée</button></div>`;
  }).join('');
  return `<details class="rp-carte${du.length ? ' rp-du' : ''}" data-z="gratter"><summary>Gratter l'auge${du.length ? ' · à faire : ' + esc(du.join(', ')) : ''}</summary>${l}</details>`;
}
async function gratter(code, b) {
  b.disabled = true;
  const x = {_ecriture: true, lot: code, heure: hm(new Date())};
  try { const r = await CTX.api('refus.grattage', x); R().noterReponse('grattage', x, r); GRATTES[code] = r && r.enAttente ? 'attente' : 'parti'; }
  catch (e) { CTX.bandeau(e.message); }
  dessiner();
}

/* ---------- Kevin ---------- */
function htmlKevin() {
  const l = ((E && E.conversions) || []).filter(c => c.unite === CONV).sort((a, b) => String(a.du).localeCompare(String(b.du))), x = l[l.length - 1];
  const c = (jourFrais() || {}).controleVL;
  return `<details class="rp-carte" data-z="kevin"><summary>Kevin : poids du godet et du m³, comment l'appli décide</summary>
    ${c ? `<p data-controle>Contre-calcul par les kilos : environ ${nb(Math.round(c.kg))} kg à l'auge, jusqu'à ${esc(hFr(c.fin))}.</p>` : ''}
    <div class="rp-conv">${choix('data-conv', [['godet', 'Godet'], ['m3', 'm³']], CONV)}
      <p class="rp-petit">${x ? 'Aujourd\'hui : ' + nb(x.kg_par_unite) + ' kg, depuis le ' + jjmm(x.du) + '.' : chargee ? 'Pas encore pesé.' : 'Chargement…'}</p>
      <label class="rp-champ">Poids (kg)<input type="text" inputmode="decimal" autocomplete="off" data-k="conv-kg" data-convc="kg"></label>
      <label class="rp-champ">Depuis quand<input type="date" data-k="conv-du" data-convc="du" value="${auj()}"></label>
      <label class="rp-champ">Comment tu l'as pesé<input type="text" maxlength="120" data-k="conv-m" data-convc="methode"></label>
      <button type="button" class="rp-b" data-a="peser">Enregistrer le poids</button></div>
    <div class="rp-autre-date"><h4>Une autre date (vaches et godet)</h4>
      <label class="rp-champ">Date<input type="date" data-k="pd" data-passe="date" max="${auj()}"></label>
      <label class="rp-champ">Heure<input type="time" data-k="ph" data-passe="heure"></label>
      <button type="button" class="rp-b" data-a="passe">Noter ce jour-là</button></div>
    <div class="rf">${chargee ? R().reglesHtml(CTX, E.jour) : ''}</div></details>`;
}
async function peser(b) {
  const kg = num(q('[data-convc="kg"]').value), du = q('[data-convc="du"]').value || auj();
  if (!(kg > 0)) return CTX.bandeau('Mets le poids en kg.', 'w');
  b.disabled = true;
  const id = 'Q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    const r = await CTX.api('auge.conversion', {_ecriture: true, _file: true, _id: id, id, unite: CONV, kgParUnite: kg, du, methode: q('[data-convc="methode"]').value.trim()});
    E.conversions = (r && r.conversions) || (E.conversions || []).concat({id, unite: CONV, kg_par_unite: kg, du});
    const coupe = r && r.enAttente && CTX.enLigne && !CTX.enLigne();
    CTX.bandeau(coupe ? 'Poids gardé sur le téléphone, pas encore parti.' : 'Poids noté.', coupe ? 'w' : 'o');
  } catch (e) { CTX.bandeau('Pas enregistré : ' + e.message); }
  dessiner();
}

/* ---------- dessiner, sans perdre ce qu'on écrit ni ce qui est ouvert ---------- */
function dessiner() {
  if (!EL || !EL.isConnected) return;
  if (VUE === 'lundi') return dessinerLundi();
  const actif = document.activeElement, k = actif && EL.contains(actif) && actif.dataset.k;
  const ouverts = [...EL.querySelectorAll('details[data-z]')].filter(x => x.open).map(x => x.dataset.z);
  const saisis = {}; EL.querySelectorAll('[data-k]').forEach(i => { saisis[i.dataset.k] = i.value; });
  const debut = k && actif.selectionStart;
  const h = VUE === '' ? htmlAccueil() : VUE === 'prepas' ? htmlPrepas() : htmlAuge(VUE);
  EL.innerHTML = `<div class="rp-vue" data-vue="${VUE || 'accueil'}">${h}</div>`;
  ouverts.forEach(z => { const x = q(`details[data-z="${z}"]`); if (x) x.open = true; });
  ['conv-kg', 'conv-du', 'conv-m', 'pd', 'ph'].forEach(n => { const x = q(`[data-k="${n}"]`); if (x && saisis[n]) x.value = saisis[n]; });
  if (k) { const x = q(`[data-k="${k}"]`); if (x) { x.focus({preventScroll: true}); try { x.setSelectionRange(debut, debut); } catch (e) {} } }
  EL.onclick = clic; EL.oninput = saisie; EL.onchange = null;
}
function dessinerLundi() {
  if (q('[data-vue="lundi"]')) return;
  EL.innerHTML = `<div class="rp-vue" data-vue="lundi"><div class="rp-tete"><button type="button" class="rp-lien" data-a="retour">‹ Refus</button></div><div data-lundi></div></div>`;
  EL.onclick = clic; EL.oninput = null; EL.onchange = null;
  preparerLundi();
  const c = (A.socle && A.socle.ctx && A.socle.ctx('auge_lundi')) || CTX;
  Promise.resolve(A.modules.auge_lundi.rendre(q('[data-lundi]'), c)).catch(e => CTX.bandeau(e.message));
}
function aller(v) { VUE = v; FAIT = null; if (EL) { EL.innerHTML = ''; } dessiner(); window.scrollTo(0, 0); }

/* ---------- les gestes ---------- */
function choisirPhoto(k, place, galerie) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = 'image/*'; i.className = 'rp-fichier'; i.hidden = true; if (!galerie) i.setAttribute('capture', 'environment');
  document.querySelectorAll('.rp-fichier').forEach(x => x.remove());
  document.body.appendChild(i);
  const d = brouillon(k);
  i.addEventListener('change', async () => {
    const f = i.files && i.files[0]; i.remove(); if (!f) return;
    let p; try { p = await CTX.photo(f, LARGEUR); } catch (e) { CTX.bandeau(e.message); return; }
    if (!p || BR[k] !== d) return;
    const quand = galerie && f.lastModified ? new Date(f.lastModified) : new Date();
    await poserImage(k, place, {base64: p.base64, type: p.type || 'image/jpeg'}, {prise_a: iso(quand) + ' ' + hm(quand), galerie});
    garder(); dessiner();
  });
  i.click();
}
async function poserImage(k, place, img, meta) {
  IMG[clePhoto(k, place)] = img; brouillon(k).photos[place] = meta; delete brouillon(k).gardees[place];
  try { await coffre().ecrire(clePhoto(k, place), img); }
  catch (e) { CTX.bandeau('Le téléphone ne peut pas garder la photo : enregistre avant de fermer l\'appli.', 'w'); }
}
/* des heures ou un nombre de godets changés : le poids confirmé ou écrit ne vaut plus (seulement quand l'appli sait en estimer un autre) */
function poidsPerime(d) { d.juste = false; if (estime(d) !== null) { d.kg = ''; d.corr = false; } }
const moitie = d => { const k = kgDe(d); return k === null ? '' : String(Math.round(k / 2)); };
function corriger(p) {
  const d = BR[p.auge] = neuf(p.auge);
  Object.assign(d, {corrige: p.id, heureC: p.heure, chauffe: p.chauffe || '', heures: num(p.heures), nb: num(p.nbGodets), prov: p.provenance || '',
    kg: num(p.kgConfirme) === null ? '' : String(p.kgConfirme), memeTas: p.auge === 'godet' && p.lie_a ? true : null});
  if (num(p.jeteKg) > 0 && p.chauffe === 'partie') d.jete = String(p.jeteKg);
  if (num(p.jeteKg) > 0 && p.chauffe === 'non') { d.autre = num(p.jeteKg) >= num(p.kgConfirme) ? 'tout' : 'partie'; d.jete = String(p.jeteKg); }
  (p.photos || []).forEach(x => { d.gardees[x.moment + x.cote] = 1; });
  Object.keys(p.raisons || {}).forEach(k => { const m = k.slice(0, -1), r = p.raisons[k]; if (RAISONS.includes(r)) d.raisons[m] = r; else { d.raisons[m] = 'Autre'; d.textes[m] = r; } });
  oublierPhotos(p.auge); garder(); aller(p.auge);
}
async function voirPhotos(cle, ids) {
  OUVERTES.add(cle); dessiner();
  for (const id of ids) {
    if (VUES[id]) continue;
    try { const r = await CTX.api('refus.photo', {id}); VUES[id] = r && r.base64 ? urlDe(r) : ''; } catch (e) { VUES[id] = ''; }
    dessiner();
  }
}
async function noterVu(id, b) {
  b.disabled = true;
  try {
    const r = await CTX.api('refus.auge_vue', {_ecriture: true, _id: 'vu-' + id, id});
    const vu = (r && r.vu_a) || hm(new Date());
    const p = ((E.jour || {}).passages || []).find(x => x.id === id); if (p) p.vu_a = vu;
    const x = ANCIENNES.find(y => y.auge6h && y.auge6h.id === id); if (x) x.vu = x.auge6h.vu_a = vu;
    if (r && r.enAttente) CTX.bandeau('« Vu » est gardé sur le téléphone, pas encore parti.', 'w');
  } catch (e) { CTX.bandeau(e.message); }
  dessiner();
}
async function annulerJete(x, b) {
  b.disabled = true;
  try { for (const id of x.jetes) await CTX.api('auge.annuler', {_ecriture: true, _file: true, _id: 'an-' + id, id}); CTX.bandeau('Jeté annulé.', 'o'); }
  catch (e) { CTX.bandeau(e.message); }
  await relire();
}

function clic(ev) {
  const b = ev.target.closest('button'); if (!b || b.disabled || !EL.contains(b)) return;
  const x = b.dataset;
  if (x.a === 'retour') return aller(auge(VUE) && auge(VUE).box ? 'prepas' : '');
  if (x.auge) return aller(x.auge);
  if (x.a === 'prepas' || x.a === 'lundi') return aller(x.a);
  if (x.a === 'aujourdhui') { PASSE = null; Object.keys(BR).forEach(finirBrouillon); return aller(''); }
  if (x.gratte) return gratter(x.gratte, b);
  if (x.conv) { CONV = x.conv; return dessiner(); }
  if (x.a === 'peser') return peser(b);
  if (x.a === 'passe') {
    const date = q('[data-passe="date"]').value, heure = q('[data-passe="heure"]').value;
    if (!date || date >= auj() || !heure) return CTX.bandeau('Choisis un jour passé et une heure.', 'w');
    PASSE = {date, heure}; Object.keys(BR).forEach(finirBrouillon); return aller('');
  }
  if (x.a === 'corriger' || x.a === 'voir' || x.a === 'vu' || x.a === 'annuler-jete') {
    const cle = b.closest('[data-cle]').dataset.cle, p = passages().find(y => y.id === cle), vieux = ANCIENNES.find(y => y.cle === cle);
    if (x.a === 'corriger') return p && corriger(p);
    if (x.a === 'voir') return voirPhotos(cle, p ? idsPhotos(p).map(y => y[0]) : ((vieux.auge6h || {}).photos || []).map(y => y.id).filter(Boolean));
    if (x.a === 'vu') return noterVu(p ? p.id : vieux.auge6h.id, b);
    return annulerJete(vieux, b);
  }
  const d = BR[VUE]; if (!d) return;
  if (x.photo) return choisirPhoto(VUE, x.photo, false);
  if (x.galerie) return choisirPhoto(VUE, x.galerie, true);
  if (x.a === 'envoyer') return envoyer(VUE);
  if (x.a === 'laisser') { finirBrouillon(VUE); return aller(''); }
  if (x.impossible) { const m = x.impossible.slice(0, -1); d.ouvert[m] = !d.ouvert[m]; }
  else if (x.raison) d.raisons[x.raison] = d.raisons[x.raison] === x.v ? '' : x.v;
  else if (x.h !== undefined) { d.heures = Number(x.h); poidsPerime(d); }
  else if (x.hpas) { d.heures = d.heures === null ? (Number(x.hpas) > 0 ? 0.5 : 0) : Math.min(48, Math.max(0, d.heures + Number(x.hpas) * 0.5)); poidsPerime(d); }
  else if (x.juste !== undefined) { d.juste = true; d.kg = ''; d.corr = false; }
  else if (x.corr !== undefined) { d.corr = true; d.juste = false; }
  else if (x.chauffe) { d.chauffe = x.chauffe; d.autre = ''; d.memeTas = null; if (x.chauffe === 'partie') d.jete = moitie(d); }
  else if (x.autre !== undefined) { d.autre = x.autre; if (x.autre === 'partie') d.jete = moitie(d); }
  else if (x.j) { const max = kgDe(d) || 0, pas = max >= 200 ? 50 : 5; d.jete = String(Math.min(max, Math.max(0, (num(d.jete) || 0) + Number(x.j) * pas))); }
  else if (x.tas) d.memeTas = x.tas === 'oui';
  else if (x.prov) { d.prov = x.prov; d.memeTas = null; }
  else if (x.nb) { d.nb = Number(x.nb); poidsPerime(d); }
  else if (x.nbpas) { d.nb = d.nb === null ? 1 : Math.min(100, Math.max(0.5, d.nb + Number(x.nbpas) * 0.5)); poidsPerime(d); }
  else return;
  garder(); dessiner();
}
/* pendant qu'on écrit, l'écran n'est pas redessiné : seul le bouton du bas suit ; le reste se déplie en quittant la case */
function saisie(ev) {
  const t = ev.target, x = t.dataset, d = BR[VUE]; if (!d) return;
  if (x.kg !== undefined) { d.kg = t.value.trim(); d.juste = false; }
  else if (x.jete !== undefined) d.jete = t.value.trim();
  else if (x.texte) d.textes[x.texte] = t.value;
  else return;
  garder();
  const avant = EL.querySelectorAll('.rp-etape').length, dernier = d.corrige || etapes(d).slice(0, -1).every(Boolean);
  const b = q('[data-a=envoyer]');
  if (b) { const m = manque(d); b.disabled = !!m || occupe; b.textContent = boutonEnvoi(d); q('[data-manque]').textContent = m; }
  const apres = d.auge === 'godet' ? 4 : 5, e = etapes(d);
  let n = 0; while (n < apres && (d.corrige || e.slice(0, n).every(Boolean))) n++;
  if (n !== avant || dernier !== !!b) dessiner();
}

/* ---------- lecture ---------- */
async function relire() {
  const el = EL, ctx = CTX;
  const x = await S().charger(ctx);
  if (el !== EL) return;
  if (chargee) { x.auge = x.auge || E.auge; x.conversions = x.conversions.length ? x.conversions : E.conversions; x.taux = x.taux || E.taux; }
  E = x; chargee = true;
  if (x.jour) R().noterReponse('jour', {}, x.jour);
  await lireFile(); await lireAnciennes(); dessiner();
  await x.suite;
  if (el !== EL) return;
  await lireFile(); await lireAnciennes(); dessiner();
}
/* un lien vers l'ancien écran : ouvert au bon endroit, une seule fois */
function blocDe(ctx) {
  const p = ctx.params || {};
  if (ctx.redessin || !p.bloc || blocVu === p.t) return '';
  blocVu = p.t;
  return {auge: 'vaches_nord', auge_jete: 'godet', auge_lundi: 'lundi'}[p.bloc] || '';
}
async function rendre(el, ctx) {
  CTX = ctx; EL = el; el.classList.add('rp');
  const autre = !E || qui() !== QUI || DU !== auj();
  if (autre) { E = {jour: null, auge: null, taux: null, conversions: [], lundiOublie: null, erreur: ''}; chargee = false; ANCIENNES = []; OUVERTES.clear(); PASSE = null; NOTE = ''; Object.keys(GRATTES).forEach(k => delete GRATTES[k]); }
  if (autre || !ctx.redessin) { QUI = qui(); DU = auj(); reprendreBrouillons(); }
  /* l'appli peut redemander la même ouverture : le lien suivi une fois ne ramène pas à l'accueil */
  const memeLien = !!(ctx.params || {}).bloc && blocVu === ctx.params.t;
  if (!ctx.redessin && !memeLien) { VUE = blocDe(ctx); FAIT = null; PASSE = null; }
  el.innerHTML = ''; dessiner();
  await reprendreAncien(); await reprendrePhotos();
  if (el !== EL) return;
  dessiner();
  await relire();
}

if (typeof document !== 'undefined' && document.addEventListener) {
  ['arvorik:envoye', 'arvorik:refuse', 'arvorik:reessai', 'arvorik:abandon'].forEach(n => document.addEventListener(n, async ev => {
    const x = ev.detail || {};
    if (!/^(refus|auge)\./.test(x.action || '') || !CTX || !QUI) return;
    if (ev.type === 'arvorik:abandon') journalGarder(journal().filter(j => !j.items.includes(x._id)));
    if (x.action === 'refus.passage' && x.reponse && x.reponse.passages && E) { E.jour = x.reponse; R().noterReponse('jour', {}, x.reponse); }
    await lireFile();
    if (EL && EL.isConnected && VUE !== 'lundi') { if (E) await lireAnciennes(); dessiner(); }
  }));
  ['online', 'offline'].forEach(n => window.addEventListener(n, () => { if (EL && EL.isConnected) dessiner(); }));
}

A.refusPage = {rendre, vachesNotees};
})();
