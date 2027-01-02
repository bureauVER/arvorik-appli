/* L'ÉCRAN « MÉLANGEUSE » DE KEVIN (lot 2, écrans 9 à 12) – Ferme d'Arvorik.
   Ce n'est pas un module du menu : c'est un onglet de l'écran Mélangeuse (modules/melangeuse.js), qui l'affiche si A.commande.visible(ctx).
   Mode d'emploi, contrats et données : docs/commande_ecran.md.
   - Le calcul se fait sur le téléphone (calculs/ration_depart.js), donc aussi sans réseau. Le serveur vérifie et garde.
   - « Envoyer au chauffeur » = melangeuse.commander. Le chauffeur ouvre l'appli lui-même : aucun message ne part.
   - « J'ai déjà chargé… » et « Je me suis trompé » ouvrent « Je charge » : aucun 2e calcul ici.
   - L'état affiché est toujours l'état vrai : partie, pas encore partie, serveur pas à jour, refusée.
   - Kevin seul écrit ; un responsable lit ; un chauffeur ou un salarié ne voit rien. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
const MAX = 10000;                                  // une commande ne dépasse jamais 10 000 kg (10 500 : seulement après un trop, dans « Je charge »)
const VERSION_SERVEUR = [0, 6, 7];                  // première version du serveur qui connaît commander, declarer, pluie, augeVide
const CLE = 'arvorik_commande_v1', CLE_CHARGE = 'arvorik_mel_v03';
let P = null, CTX = null, EL = null, MEM = null;
const VIDE = () => ({vue: 'accueil', ouvert: '', confirme: false, partir: '', al: '', val: '', choix: '', par: '', heures: 24, jour: 1, finH: 600, ramene: false, dep: null, res: null, decl: null, msg: null});
let S = VIDE();

/* ---------- petits outils ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const kg = n => (Math.round((Number(n) || 0) * 10) / 10 >= 100 || Number.isInteger(Number(n)) ? Math.round(Number(n) || 0) : Math.round(Number(n) * 10) / 10).toLocaleString('fr-FR');
const n1 = n => Number(n).toLocaleString('fr-FR', {maximumFractionDigits: 1});
const min = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '').replace(/^'/, '')); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = x => { const m = ((Math.round(x) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
const hFr = s => { const m = min(s); return m === null ? '—' : Math.floor(m / 60) + ' h ' + pad(m % 60); };
const jourIso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const auj = () => jourIso(new Date());
const maintenant = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const nombre = s => { const t = String(s ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const cleL = l => String(l.cle || String(l.code || '').toUpperCase() || norm(l.aliment || l.nom));
const D = () => (A.calculs || {}).rationDepart;
const pont = () => A.melPont || {};
const V = () => (P && P.vl) || {};

/* ---------- qui ---------- */
const kevin = c => /^(kevin|admin)$/.test(((c && c.utilisateur) || {}).role || '');
const visible = c => kevin(c) || !!((c && c.utilisateur) || {}).responsable;

/* ---------- ce que CE téléphone retient, pour aujourd'hui et pour cette personne ----------
   cmd      {id, date, depart, lignes, total, prepaKg, equilibre, etat, heure, apres, suivante, erreur, annule, commencee, faite}
   pluie    {code: {baisse, avant, etat, _id}}
   heures   {hier | vide | auj | dem | nb: {v, etat, _id}}
   decl     [{_id, tournee, total, heure, etat, erreur}]
   etat : envoi | parti | garde | vieux (serveur pas à jour) | refus (« À corriger ») | echec (ni envoyé ni gardé) */
const qui = () => ((CTX && CTX.utilisateur) || {}).prenom || '';
function mem() {
  if (!MEM) { try { MEM = JSON.parse(localStorage.getItem(CLE) || 'null'); } catch (e) { MEM = null; } }
  if (!MEM || MEM.date !== auj() || MEM.qui !== qui()) MEM = {date: auj(), qui: qui(), cmd: null, pluie: {}, heures: {}, decl: [], al: (MEM && MEM.qui === qui() && MEM.al) || ''};
  return MEM;
}
const retenir = () => { try { localStorage.setItem(CLE, JSON.stringify(MEM)); } catch (e) {} };
const suivis = () => { const m = mem(); return [m.cmd, m.cmd && m.cmd.annule].concat(Object.values(m.pluie), Object.values(m.heures), m.decl).filter(Boolean); };
const vieux = () => { const v = /(\d+)\.(\d+)\.(\d+)/.exec(String((CTX && CTX.versionServeur && CTX.versionServeur()) || '')); if (!v) return false; for (let i = 0; i < 3; i++) if (Number(v[i + 1]) !== VERSION_SERVEUR[i]) return Number(v[i + 1]) < VERSION_SERVEUR[i]; return false; };
const enLigne = () => !CTX || !CTX.enLigne || CTX.enLigne();

/* ---------- envoyer : tout de suite, sinon gardé sur le téléphone ----------
   Le même _id part toujours : le serveur ne compte jamais deux fois. « Action inconnue » : la saisie est mise dans la file, elle attend le nouveau serveur. */
const ENCOURS = new Set();
let occupe = false;                                 // une commande, une annulation ou une déclaration à la fois
async function envoyer(action, d, x) {
  const corps = Object.assign({}, d, {_ecriture: true, _id: x._id});
  x.etat = 'envoi'; x.repart = {action, d}; ENCOURS.add(x._id); retenir();
  try {
    const r = await CTX.api(action, corps);
    x.etat = r && r.enAttente ? 'garde' : 'parti';
    if (x.etat === 'parti') { poser(r); if (r && r.dit) x.dit = String(r.dit); }
  } catch (e) {
    x.etat = 'echec'; x.erreur = e.message || String(e);
    if (CTX.actionAbsente && CTX.actionAbsente(e)) {
      try { await CTX.api(action, Object.assign({}, corps, {_file: true})); x.etat = 'vieux'; x.erreur = ''; } catch (y) { x.erreur = y.message || String(y); }
    }
  }
  ENCOURS.delete(x._id); delete x.repart; x.heure = hhmm(maintenant()); retenir();
  return x.etat;
}
function poser(r) { if (r && r.tournees) { P = r; if (pont().poserPlan) pont().poserPlan(r); } }
/* la file du socle a envoyé (ou pas) une de nos saisies */
function suivre(d, etat) {
  if (!d || !d._id || !CTX) return;
  const x = suivis().find(y => y._id === d._id); if (!x) return;
  x.etat = etat; x.erreur = etat === 'refus' ? String(d.erreur || '') : ''; x.heure = hhmm(maintenant());
  if (etat === 'parti') { poser(d.reponse); if (d.reponse && d.reponse.dit) x.dit = String(d.reponse.dit); menage(); }
  retenir(); redessiner();
}
if (typeof document !== 'undefined' && document.addEventListener)
  [['envoye', 'parti'], ['refuse', 'refus'], ['reessai', 'garde'], ['abandon', 'laisse']].forEach(([ev, etat]) => document.addEventListener('arvorik:' + ev, e => suivre(e.detail, etat)));
/* annulation partie : la commande n'existe plus */
function menage() {
  const m = mem();
  if (m.cmd && m.cmd.annule && m.cmd.annule.etat === 'parti') m.cmd = null;
  Object.keys(m.heures).forEach(k => { if (m.heures[k].etat === 'parti' && (V().reperes || /^(auj|nb)$/.test(k))) delete m.heures[k]; });      // le serveur a pu la décaler : la sienne fait foi
}
/* à l'ouverture : l'état affiché suit ce qui est vraiment encore dans le téléphone */
async function verifier() {
  if (!CTX.saisiesGardees) return;
  try {
    const g = new Map((await CTX.saisiesGardees()).map(x => [x._id, x]));
    suivis().forEach(x => { if (!/^(garde|vieux|refus)$/.test(x.etat)) return; const y = g.get(x._id); if (!y) x.etat = x.etat === 'refus' ? 'laisse' : 'parti'; else { x.etat = y.refus ? 'refus' : x.etat === 'vieux' ? 'vieux' : 'garde'; x.erreur = y.refus || ''; } });
    /* appli fermée pendant l'envoi : on ne sait pas s'il est arrivé. Le même _id repart, le serveur ne le compte qu'une fois. */
    for (const x of suivis()) if (x.etat === 'envoi' && x.repart && !ENCOURS.has(x._id)) { if (g.has(x._id)) x.etat = 'garde'; else await envoyer(x.repart.action, x.repart.d, x); }
    if (Object.values(mem().heures).some(x => x.etat === 'brouillon') && !minuterie) await envoyerHeures();
    menage(); retenir();
  } catch (e) {}
}
function etatTxt(x) {
  if (x.etat === 'envoi') return ['bleu', 'J\'envoie…'];
  if (x.etat === 'parti') return ['vert', 'Partie à ' + hFr(x.heure) + '. Le chauffeur la trouve dans l\'appli.'];
  if (x.etat === 'vieux' || (x.etat === 'garde' && enLigne() && vieux())) return ['orange', 'Pas encore partie : le serveur n\'est pas à jour. Rien n\'est perdu, elle attend sur ce téléphone.'];
  if (x.etat === 'garde') return ['orange', 'Pas encore partie. Elle attend sur ce téléphone' + (enLigne() ? ', envoi en cours.' : ' et partira au retour du réseau.')];
  if (x.etat === 'refus') return ['rouge', 'Le serveur l\'a refusée : « ' + x.erreur + ' »'];
  if (x.etat === 'laisse') return ['orange', 'Pas envoyée : tu l\'as laissée tomber.'];
  return ['rouge', 'Pas envoyée : ' + (x.erreur || 'erreur') + ' Les kilos restent à l\'écran, réessaie.'];
}

/* ---------- le plan du serveur ---------- */
const chargement = () => { try { const c = JSON.parse(localStorage.getItem(CLE_CHARGE) || 'null'); return c && c.date === auj() && !c.fini ? c : null; } catch (e) { return null; } };
const faites = () => ((V().melangeuses) || []).filter(m => m.fait).length;
function prochaine() {
  const pas = new Set(mem().decl.filter(x => /^(envoi|garde|vieux)$/.test(x.etat)).map(x => x.tournee));      // déclarées, le serveur ne le sait pas encore
  const t = ((P && P.tournees) || []).filter(x => !pas.has(x.id));
  return (pont().prochaineVL ? pont().prochaineVL({tournees: t, faits: (P || {}).faits}) : t.find(x => x.calcul === 'appli' && !x.faitAilleurs && !((P.faits || {})[x.id]))) || null;
}
/* les commandes à charger aujourd'hui, dans l'ordre des numéros (serveur 0.7.3 : plusieurs) */
function posees() {
  const v = V(), l = Array.isArray(v.commandes) ? v.commandes.filter(x => !x.date || x.date === ((P || {}).date || auj())) : v.commande ? [v.commande] : [];
  return l.map((x, i) => {
    const t = ((P && P.tournees) || []).find(y => y.commande && y.commande.id === x.id);
    return Object.assign({}, x, {numero: Number(x.numero || (t && t.commande.numero)) || faites() + i + 1});
  }).sort((a, b) => a.numero - b.numero);
}
/* « VL 2 » seulement quand il y en a plusieurs, ou que ce n'est pas la première */
const nomCmd = c => { const x = posees().find(y => c && y.id === c.id); return x && (posees().length > 1 || x.numero > 1) ? 'VL ' + x.numero : ''; };
function htmlAutres(c) {
  const l = posees().filter(x => x.id !== (c && c.id));
  return l.length ? note('bleu', 'Aussi envoyée' + (l.length > 1 ? 's' : '') + ' : ' + l.map(x => 'VL ' + x.numero + ', ' + kg(x.total) + ' kg').join(' ; ') + '. Pour la refaire ou l\'annuler : écran « Préparer ».') : '';
}
/* la commande qui vaut encore : celle de ce téléphone, sinon celle que le serveur rend (vl.commande) */
function commande() {
  const m = mem(), c = m.cmd, neuf = 'commandes' in V() || !!V().reperes;                    // serveur 0.6.7 : il rend sa commande
  const encore = !neuf || !c || c.etat !== 'parti' || (!(min(P.heure) > min(c.heure)) && faites() <= c.apres) || posees().some(x => x.id === c.id);   // dans la même minute : une mélangeuse de plus est faite, c'est elle
  /* plusieurs commandes posées : c'est la première à faire qui compte, pas la dernière partie de ce téléphone */
  const autre = c && c.etat === 'parti' && posees().length > 1 && (V().commande || {}).id !== c.id;
  if (!autre && encore && c && !(c.annule && /^(envoi|parti|garde|vieux)$/.test(c.annule.etat)) && !c.commencee && !c.faite && c.etat !== 'laisse' && (neuf || faites() <= c.apres)) return c;
  const s = V().commande;
  if (!s || !Array.isArray(s.lignes) || !s.lignes.length || (c && c.id === s.id && !autre)) return null;
  return {id: s.id, _id: s.id, depart: s.depart, lignes: s.lignes, total: Number(s.total) || somme(s.lignes), prepaKg: s.prepaKg, equilibre: s.equilibre, etat: 'parti', heure: String(s.heure || ''), serveur: true, suivante: !!s.attend};
}
const somme = l => Math.round(l.reduce((a, x) => a + (Number(x.kg) || 0), 0) * 10) / 10;
const brutVache = () => (V().base || []).reduce((a, x) => a + (Number(x.kgBrut) || 0), 0);   // pour dire un écart en kg par vache
const plafond = () => Number(V().cap) > 0 ? Number(V().cap) : MAX;
const pleine = () => Math.min(MAX, plafond());

/* ---------- matière sèche du jour : une ligne par maïs ----------
   avant = la matière sèche de l'analyse. Tant que la baisse n'est pas partie (et même après), le calcul du téléphone prend avant − baisse. */
const baisses = () => {
  const s = V().pluie, o = {};
  (Array.isArray(s) ? s : Object.keys(s || {}).map(c => typeof s[c] === 'object' && s[c] ? Object.assign({code: c}, s[c]) : {code: c, baisse: s[c]})).forEach(x => { if (Number(x.baisse) > 0) o[String(x.code || x.cle)] = {baisse: Number(x.baisse), avant: Number(x.msNormale) || null}; });
  return o;
};
function pluieDe(b) {
  const code = String(b.code || b.cle), e = mem().pluie[code], s = baisses()[code];
  if (e && !/^(refus|laisse|echec)$/.test(e.etat) && !(e.etat === 'parti' && V().reperes)) return {baisse: e.baisse, avant: e.avant, ms: e.avant - e.baisse, etat: e.etat};
  if (s) return {baisse: s.baisse, avant: s.avant || Number(b.ms) + s.baisse, ms: Number(b.ms), etat: 'parti'};
  return {baisse: 0, avant: Number(b.ms), ms: Number(b.ms), etat: e ? e.etat : ''};
}
const mais = () => (V().base || []).filter(b => D().famille({nom: b.aliment, famille: b.famille}) === 'mais' && Number(b.ms) > 0);
const msDuJour = lignes => { const o = {}; mais().forEach(b => { const k = cleL(b), l = lignes.find(x => String(x.cle) === k), p = pluieDe(b); if (l && Number(l.ms) > 0 && Math.abs(l.ms - p.ms) > 0.001) o[k] = Math.round(p.ms * 100) / 100; }); return o; };

/* ---------- le calcul : tout vient de calculs/ration_depart.js ---------- */
function ration() {
  const l = D().rationDepuisAppli(V().base).map(a => a);
  if (!l.length) return {ok: false, message: 'La ration de base n\'est pas arrivée. Ouvre l\'écran avec du réseau une fois.'};
  return D().changerMS(l, msDuJour(l));
}
/* l'ordre de chargement gardé ; un aliment neuf (la paille) va à la suite de sa famille */
function ranger(lignes) {
  const o = (V().ordre || []).map(x => String(x.cle)), t = prochaine(), ref = t && t.lignes && t.lignes.length ? t.lignes.map(cleL) : o.length ? o : (V().base || []).map(cleL);
  const rang = l => { const i = ref.indexOf(String(l.cle)); if (i >= 0) return i; const f = D().famille(l), v = f ? lignes.find(x => ref.includes(String(x.cle)) && D().famille(x) === f) : null; return v ? ref.indexOf(String(v.cle)) + 0.5 : 99; };
  return lignes.slice().sort((a, b) => rang(a) - rang(b));
}
/* v0.6.8 : une commande est déjà là : prepaJour est la part de CETTE commande. Refaite après un nouveau comptage du box 3, elle doit prendre la part qu'il faut maintenant. */
const prepaDuJour = () => { const v = V(), p = v.prepa || {}; return Number(v.commande && !v.commande.attend && p.box ? (p.prochaine === v.date && !p.donneeAujourdhui ? p.kg : 0) : v.prepaJour) || 0; };
const prepaNom = () => auj() >= '2027-01-02' ? 'la prépa vêlage (box 2 et 3)' : 'la prépa vêlage';
const prepaKg = total => Math.max(0, Math.min(Math.round(prepaDuJour()), Math.round(total)));
function conso() {
  const v = V(), ap = v.appetit || {}, st = v.stock || {}, hD = min(heure('auj').h) ?? 600, C = Number(v.C) || 0;
  if (!(Number(v.vaches) > 0)) return null;
  const c = {vaches: v.vaches, margePct: Math.round((Number(v.marge) || 0) * 1000) / 10, prepaKg: Math.max(0, prepaDuJour()), distribution: (v.date || auj()) + 'T' + hhmm(hD),
    resteAugeKg: Math.max(0, (Number(st.kg) || 0) - C * Math.max(0, hD - (min(v.heure) ?? hD)) / 60)};
  if (Number(ap.kgVacheH) > 0) c.kgVacheH = Number(ap.kgVacheH);
  return c;
}
/* aliments de la ferme hors de la ration des vaches (la paille quand le foin manque) : lus dans les autres mélangeuses du jour */
function autres() {
  const dedans = new Set((V().base || []).map(cleL)), o = {};
  ((P && P.tournees) || []).forEach(t => (t.lignes || []).forEach(l => { const k = cleL(l); if (!dedans.has(k) && !o[k] && Number(l.ms) > 0 && D().famille({nom: l.aliment})) o[k] = {cle: k, nom: l.aliment, code: l.code || '', ms: Number(l.ms)}; }));
  return Object.values(o);
}
/* le point de départ de « Il m'en manque » et de « Fait sans l'appli » : la commande, sinon la mélangeuse prévue, sinon une pleine */
function depart(pasDeCalcul) {
  const c = commande(), t = prochaine();
  if (c) return {ok: true, lignes: c.lignes.map(l => ({cle: cleL(l), nom: l.aliment, code: l.code || '', ms: Number(l.ms) || null, kg: Number(l.kg)})), titre: 'la commande'};
  if (t && (t.lignes || []).length) {
    const p = {ok: true, plafond: plafond(), lignes: t.lignes.map(l => ({cle: cleL(l), nom: l.aliment, code: l.code || '', ms: Number(l.ms) || null, kg: Number(l.cible) || 0})), titre: 'la mélangeuse prévue'};
    const ms = pasDeCalcul ? {} : msDuJour(p.lignes);
    return Object.keys(ms).length ? Object.assign(D().ajusterPlanMS(p, ms, {plafond: plafond()}), {titre: p.titre}) : p;
  }
  if (pasDeCalcul) return null;
  const r = ration(); return r.ok ? Object.assign(D().melangeusePleine(r.ration, {plafond: pleine()}), {titre: 'une mélangeuse pleine'}) : r;
}
function calculPartir() {
  const r = ration(); if (!r.ok) return r;
  const o = {plafond: pleine(), conso: conso() || undefined}, v = nombre(S.val);
  let p, dep;
  if (S.partir === 'total') {
    if (v === null) return S.val.trim() ? {ok: false, message: 'Écris seulement des chiffres.'} : null;
    p = D().melangeusePleine(r.ration, {total: v, plafond: pleine()}); dep = {type: 'total', kg: v};
  } else if (/^(poids|stock)$/.test(S.partir)) {
    if (v === null) return S.val.trim() ? {ok: false, message: 'Écris seulement des chiffres.'} : null;
    dep = {type: S.partir, cle: S.al, kg: v}; p = D().jeParsDe(r.ration, dep, o);
    /* ces kilos sont déjà dans la mélangeuse : une ligne plus petite serait fausse, donc rien à envoyer */
    if (p.ok && S.partir === 'poids' && p.equilibre === 'impossible') return {ok: false, message: p.messages[p.messages.length - 1] + ' S\'il est déjà dedans, passe par « J\'ai déjà chargé… ».'};
  } else {
    if (!o.conso) return {ok: false, message: 'Nombre de vaches pas connu : ouvre l\'écran avec du réseau une fois.'};
    const d = new Date(); d.setDate(d.getDate() + S.jour);
    dep = S.partir === 'duree' ? {type: 'heures', valeur: S.heures} : {type: 'fin', jusqua: jourIso(d) + 'T' + hhmm(S.finH)};
    p = D().jeParsDe(r.ration, dep, o);
  }
  return p.ok ? Object.assign(p, {de: dep}) : p;
}
function calculManque() {
  const v = nombre(S.val); if (!S.dep || !S.dep.ok) return S.dep;
  if (v === null) return S.val.trim() ? {ok: false, message: 'Écris seulement des chiffres.'} : null;
  if (!S.choix) return null;
  const o = {plafond: plafond(), autres: autres(), kevin: true, brutVache: brutVache()};
  let p = D().ilMenManque(S.dep, {cle: S.al, kg: v, choix: S.choix, par: S.par || undefined}, o);
  if (!p.ok) return p;
  if (S.ramene && p.total > pleine()) p = Object.assign(D().ajusterPlanMS(p, {}, {plafond: pleine()}), {equilibre: p.equilibre === 'impossible' ? 'possible' : p.equilibre, messages: ['Ramenée à ' + kg(pleine()) + ' kg, mêmes proportions.']});
  return p.ok ? Object.assign(p, {de: {type: 'manque', cle: S.al, kg: v, choix: S.choix, par: S.par || ''}}) : p;
}
/* voyant d'équilibre : calculs/equilibre.js (evaluer), s'il est là. Absent, en erreur, ou « on ne sait pas » : aucune couleur. */
function voyant(lignes) {
  try {
    const E = A.calculs && A.calculs.equilibre; if (!E || typeof E.evaluer !== 'function') return null;
    const r = ration(); if (!r.ok) return null;
    const v = E.evaluer(lignes.map(l => ({cle: cleL(l), nom: l.nom || l.aliment, kg: Number(l.kg), ms: l.ms})), r.ration, E.reglages ? {reglages: E.reglages(c => CTX.reglage(c, ''))} : undefined);
    return v && v.ok && /^(vert|orange|rouge)$/.test(v.etat) ? v : null;
  } catch (e) { return null; }
}
const voyantHtml = lignes => { const v = voyant(lignes); return v ? `<div class="cmd-n ${v.etat}" data-voyant="${v.etat}"><b class="cmd-voy">${esc(v.titre)}</b>${(v.messages || []).map(m => `<br>${esc(m)}`).join('')}</div>` : ''; };

/* ---------- commander, annuler ---------- */
const lignesDe = p => ranger(p.lignes).filter(l => l.kg > 0).map(l => ({cle: String(l.cle), code: l.code || '', aliment: l.nom || l.aliment, kg: l.kg, ms: l.ms}));
const signature = l => l.map(x => x.cle + ':' + x.kg).sort().join('|');
const charge = c => ({id: c.id, date: c.date, depart: c.depart, lignes: c.lignes, total: c.total, prepaKg: c.prepaKg, equilibre: c.equilibre});
async function commander(p) {
  if (occupe || !kevin(CTX) || !p || !p.ok || !(p.total > 0) || p.total > pleine()) return;
  const lignes = lignesDe(p), total = somme(lignes), v = voyant(lignes), ch = chargement(), id = 'K' + nid();
  if (total > pleine()) return;
  const c = {id, _id: id, date: auj(), depart: p.de, lignes, total, prepaKg: prepaKg(total), equilibre: v ? {etat: v.etat, titre: v.titre, messages: v.messages || []} : null, etat: 'envoi', heure: hhmm(maintenant()),
    apres: faites() + (ch && !((P.tournees || []).find(t => t.id === ch.tournee) || {}).faitAilleurs ? 1 : 0), suivante: !!ch};
  mem().cmd = c; retenir(); occupe = true; S.msg = null; redessiner();
  try { await envoyer('melangeuse.commander', charge(c), c); } finally { occupe = false; }
  redessiner();
}
async function annuler() {
  const c = commande(); if (!c || occupe || !kevin(CTX)) return;
  if (/^(refus|echec|laisse)$/.test(c.etat)) { mem().cmd = null; retenir(); dire('Commande annulée.', 'vert'); return; }      // jamais arrivée au serveur
  if (c.serveur) mem().cmd = Object.assign({}, c, {apres: faites()});
  const x = mem().cmd.annule = {_id: c.id + '-annule', etat: 'envoi'}; retenir(); occupe = true;
  let e; try { e = await envoyer('melangeuse.commander', {id: c.id, annule: true}, x); } finally { occupe = false; }
  if (e === 'parti') { menage(); retenir(); dire('Commande annulée.', 'vert'); }
  else if (e === 'echec') { const t = x.erreur; if (mem().cmd) delete mem().cmd.annule; retenir(); dire('Pas annulée : ' + t, 'rouge'); }
  else dire('Annulée sur ce téléphone. ' + (e === 'vieux' ? 'Le serveur n\'est pas à jour : l\'annulation attend ici.' : 'L\'annulation n\'est pas encore partie : elle attend le réseau.'), 'orange');
}
/* pas de réseau et c'est Kevin qui charge : la mélangeuse commandée part sur CE téléphone, dans « Je charge » */
function chargerIci() {
  const c = commande(), t = prochaine();
  if (!c || !t || chargement() || !pont().demarrer || !pont().tourneeVL) return false;
  const x = pont().tourneeVL(P, t, c.total, c.prepaKg, 'commande de Kevin');
  x.commande = {id: c.id, par: qui(), heure: c.heure};                                      // « fin » dira quelle commande a été chargée, même si le serveur ne l'avait pas encore
  x.lignes = c.lignes.map(l => Object.assign({}, (t.lignes || []).find(y => cleL(y) === l.cle), {cle: l.cle, code: l.code, aliment: l.aliment, cible: l.kg, ms: l.ms}));
  if (pont().demarrer(x, 1, 'commande de Kevin') === false) return false;                    // le chargement s'ouvre tout seul
  if (mem().cmd && mem().cmd.id === c.id) { mem().cmd.commencee = true; retenir(); }
  S = VIDE(); return true;
}
function jeCharge(id) { S = VIDE(); CTX.aller('melangeuse', {page: 'charger', tournee: id || (prochaine() || {}).id, t: Date.now()}); }

/* ---------- les heures et les distributions : melangeuse.vljour ---------- */
const CHAMP = {hier: 'debutVeille', vide: 'augeVide', dem: 'demain'};
function heure(k) {
  const v = V(), p = v.params || {}, h = v.heures || {}, e = mem().heures[k], st = v.stock || {}, S1 = (v.semaine || [])[1] || {};
  if (e && !/^(refus|echec|laisse)$/.test(e.etat)) return {h: e.v, etat: e.etat};
  const R = v.reperes || {}, d = x => String(x || '').replace(/^'/, '');                     // reperes : serveur 0.6.7 ; sinon ce que l'ancien rend déjà
  if (k === 'hier') return {h: (R.hier || {}).heure || d(p.debut_veille) || (v.precedent || {}).debut || ''};
  if (k === 'vide') { const x = R.augeVide; return x ? {h: x.joursPlus ? '' : x.heure || '', estime: !x.donnee} : {h: st.joursPlus ? '' : st.jusqua || '', estime: true}; }
  if (k === 'auj') return {h: h.mel1 || (R.aujourdhui || {}).heure || ''};
  return {h: (R.demain || {}).heure || d(p.demain) || S1.heure || ''};
}
let minuterie = null;
function bouger(k, v) {
  mem().heures[k] = {v, etat: 'brouillon', _id: 'H' + nid()}; retenir();
  clearTimeout(minuterie); minuterie = setTimeout(envoyerHeures, 2500);        // pas de « OK » : l'heure part quand même
}
/* un appel par heure changée ; le serveur ne garde que la dernière valeur de chaque champ */
async function envoyerHeures() {
  clearTimeout(minuterie); minuterie = null; if (!CTX || !kevin(CTX)) return;
  const m = mem(), l = Object.keys(m.heures).filter(k => m.heures[k].etat === 'brouillon');
  for (const k of l) {
    const x = m.heures[k]; x.etat = 'envoi';
    if (k === 'vide' && vieux()) { x.etat = 'vieux'; retenir(); dire('Auge vide : gardée sur ce téléphone. Le serveur n\'est pas à jour, il ne s\'en sert pas encore.', 'orange'); continue; }
    const d = k === 'nb' ? {nb: x.v, portee: 'toujours'} : {[k === 'auj' ? (faites() ? 'mel2' : 'mel1') : CHAMP[k]]: x.v};
    const e = await envoyer('melangeuse.vljour', d, x);
    if (e === 'echec') { const t = x.erreur; delete m.heures[k]; dire('Pas changé : ' + t, 'rouge'); }
    else if (e === 'garde') S.msg = {t: 'Pas encore parti : gardé sur ce téléphone. La semaine se recalcule au retour du réseau.', n: 'orange'};
  }
  if (l.length) { menage(); retenir(); redessiner(); }
}
async function pleuvoir(code, v) {
  const b = mais().find(x => String(x.code || x.cle) === code); if (!b || !kevin(CTX)) return;
  const p = pluieDe(b), x = mem().pluie[code] = {baisse: p.baisse === v ? 0 : v, avant: Math.round(p.avant * 100) / 100, etat: 'envoi', _id: 'P' + nid()};
  retenir(); redessiner();
  const e = await envoyer('melangeuse.pluie', {code, baisse: x.baisse, date: auj()}, x);
  if (e === 'echec') { const t = x.erreur; delete mem().pluie[code]; retenir(); dire('Pas changé : ' + t, 'rouge'); return; }
  const fin = commande() ? ' La commande déjà faite ne change pas : refais-la si tu veux.' : chargement() ? ' Ça vaut pour la mélangeuse suivante, pas pour celle en cours.' : '';
  S.msg = e === 'parti' ? (fin ? {t: fin.trim(), n: 'bleu'} : null) : {t: (e === 'vieux' || vieux() ? 'Pas encore parti : le serveur n\'est pas à jour. ' : 'Pas encore parti : gardé sur ce téléphone. ') + 'Le calcul d\'ici en tient compte.' + fin, n: 'orange'};
  redessiner();
}

/* ---------- fait sans l'appli : melangeuse.declarer ---------- */
function ouvrirDeclarer() {
  const t = prochaine(), d = t ? depart(true) : null, h = t ? min(t.heure) : null, m = maintenant();
  S = VIDE(); S.vue = 'declarer';
  S.decl = d ? {tournee: t.id, lignes: ranger(d.lignes).map(l => ({cle: l.cle, code: l.code, aliment: l.nom, ms: l.ms, prevu: l.kg, v: ''})), h: h !== null && h <= m ? h : Math.floor(m / 5) * 5, edit: false, auge: '', chauffe: ''} : null;
}
const declKg = l => l.v === '' ? l.prevu : nombre(l.v);
async function declarer() {
  const d = S.decl; if (!d || occupe || !kevin(CTX) || d.lignes.some(l => declKg(l) === null)) return;
  const lignes = d.lignes.map(l => ({cle: l.cle, code: l.code, aliment: l.aliment, kg: declKg(l), ms: l.ms})).filter(l => l.kg > 0), id = 'D' + nid();
  if (!lignes.length) return;
  const x = {_id: id, tournee: d.tournee, total: somme(lignes), heure: '', etat: 'envoi'}, c = commande();
  mem().decl.push(x); retenir(); occupe = true; d.fait = x; d.hFaite = hhmm(d.h); redessiner();
  let e; try { e = await envoyer('melangeuse.declarer', {id, date: auj(), heure: hhmm(d.h), tournee: d.tournee, lignes, total: x.total, auge: d.auge, chauffe: d.chauffe, prepaKg: c ? c.prepaKg : prepaKg(x.total), commande: c ? c.id : ''}, x); } finally { occupe = false; }
  if (e === 'echec') { mem().decl = mem().decl.filter(y => y !== x); d.fait = null; S.msg = {t: 'Pas enregistrée : ' + x.erreur + ' Tout est encore à l\'écran.', n: 'rouge'}; }
  else { S.msg = null; if (c && mem().cmd && mem().cmd.id === c.id) mem().cmd.faite = true; }
  retenir(); redessiner();
}

/* ---------- dessin ---------- */
function dire(t, n) { S.msg = {t, n}; redessiner(); }
const b = (f, t, o = {}) => `<button type="button" class="cmd-b${o.p ? ' p' : ''}${o.c ? ' ' + o.c : ''}" data-f="${f}"${o.v !== undefined ? ` data-v="${esc(o.v)}"` : ''}${o.on !== undefined ? ` aria-pressed="${!!o.on}"` : ''}${o.off ? ' disabled' : ''}${o.lab ? ` aria-label="${esc(o.lab)}"` : ''}>${t}</button>`;
const note = (n, t) => `<p class="cmd-n ${n}" role="status">${esc(t)}</p>`;
const msgHtml = () => S.msg ? note(S.msg.n, S.msg.t) : '';
function lignesHtml(lignes, avant) {
  return `<div class="cmd-lignes">${lignes.map(l => { const a = avant && avant.find(x => x.cle === l.cle), k = avant && (!a || Math.abs(a.kg - l.kg) >= 0.5);
    return `<div class="cmd-l${k ? ' change' : ''}" data-cle="${esc(l.cle)}"><span>${esc(l.aliment || l.nom)}${D().famille({nom: l.aliment || l.nom}) === 'mais' && l.ms ? ` <small>MS ${n1(l.ms)} %</small>` : ''}</span><b>${k ? `<small>${a ? kg(a.kg) : 0} →</small> ` : ''}${kg(l.kg)} kg</b></div>`; }).join('')}</div>`;
}
function resultat(p, titre, avant) {
  const l = lignesDe(p), t = somme(l), c = conso(), d = c ? D().duree({lignes: l.map(x => ({cle: x.cle, nom: x.aliment, kg: x.kg, ms: x.ms}))}, Object.assign({kgMSVacheJour: (V().base || []).reduce((a, x) => a + (Number(x.kgBrut) || 0) * (Number(x.ms) || 0) / 100, 0)}, c)) : null, pr = prepaKg(t);
  return `<div class="cmd-carte cmd-res"><div class="cmd-tot"><h3>${titre}</h3><b class="cmd-gros" data-total="${t}">${kg(t)} kg</b></div>${lignesHtml(l, avant)}
    ${pr || (d && d.ok) ? `<p class="cmd-pt">${[pr ? 'Dont ' + kg(pr) + ' kg pour ' + prepaNom() + '.' : '', d && d.ok && d.heures > 0 ? 'Ça tient environ ' + Math.round(d.heures) + ' h pour ' + esc(c.vaches) + ' vaches.' : ''].filter(Boolean).join(' ')}</p>` : ''}</div>
    ${voyantHtml(l)}${(p.messages || []).map(m => note('orange', m)).join('')}`;
}
/* sous le résultat : envoyer, ou l'état vrai si c'est déjà commandé */
function etatCommande(c, voir) {
  const [n, t] = etatTxt(c), rate = /^(refus|echec|laisse)$/.test(c.etat), attend = /^(garde|vieux)$/.test(c.etat);
  return `<p class="cmd-n ${n}" role="status" data-etat="${esc(c.etat)}"><b>${nomCmd(c) ? nomCmd(c) + ', ' : ''}${kg(c.total)} kg.</b> ${esc(t)}${c.suivante && !rate ? ' Un chargement est en cours : elle vaut pour la mélangeuse suivante.' : ''}</p>
    ${c.dit ? note('orange', c.dit) : ''}${htmlAutres(c)}${(V().commande || {}).id === c.id ? (V().avertissements || []).filter(x => /^Il manque \d+ kg pour les vaches/.test(x)).map(x => note('orange', x)).join('') : ''}
    ${attend && kevin(CTX) && !chargement() && pont().demarrer ? b('ici', 'C\'est moi qui charge : commencer ici') : ''}
    ${kevin(CTX) ? `<div class="cmd-2">${b('annuler', nomCmd(c) ? 'Annuler la ' + nomCmd(c) : 'Annuler la commande', {off: c.etat === 'envoi'})}${rate && !c.serveur ? b('renvoyer', 'Réessayer', {p: true}) : voir ? b('kilos', 'Voir les kilos', {p: true}) : b('accueil', 'Retour', {p: true})}</div>` : voir ? b('kilos', 'Voir les kilos') : b('accueil', 'Retour')}`;
}
function piedResultat(p, mot) {
  const c = commande();
  if (p && p.ok && c && signature(c.lignes) === signature(lignesDe(p))) return etatCommande(c, false);
  if (p && p.ok && p.total > pleine()) return note('orange', kg(p.total) + ' kg : c\'est plus que ' + kg(pleine()) + ' kg. Ça ne part pas comme ça.') + b('ramener', 'Ramener à ' + kg(pleine()) + ' kg', {p: true}) + b('retour', 'Retour');
  return (p && p.ok && p.total > 0 ? (c ? note('gris', 'Elle remplacera la commande de ' + kg(c.total) + ' kg' + (nomCmd(c) ? ' (' + nomCmd(c) + '). Les autres restent.' : '.')) : '') + (chargement() ? note('bleu', 'Un chargement est en cours : elle vaudra pour la mélangeuse suivante.') : '') + `<div class="cmd-2 env">${b('retour', 'Retour')}${b('envoyer', mot, {p: true})}</div>` : b('retour', 'Retour'));
}

function accueil() {
  const v = V(), K = kevin(CTX), c = commande(), reste = (v.melangeuses || []).filter(m => !m.fait).length, nF = faites(), nbE = mem().heures.nb, R = (v.reperes || {}).nb || {}, tj = nbE && nbE.etat !== 'echec' ? Number(nbE.v) || 0 : R.portee === 'toujours' ? Number(R.toujours) || 0 : 0, nb = tj || Math.max(nF + reste, 1);
  const t = prochaine(), lus = c ? c.lignes : t ? (t.lignes || []).map(l => ({cle: cleL(l), code: l.code, aliment: l.aliment, kg: l.cible, ms: l.ms})) : [];
  const temps = [['hier', 'Distribué hier à'], ['vide', 'Auge vide à'], ['auj', nF && !reste ? 'Distribué aujourd\'hui à' : nF ? 'Je redistribue à' : 'Je distribue aujourd\'hui à'], ['dem', 'Demain à']].map(([k, txt]) => {
    const h = heure(k), o = K && S.ouvert === k, fixe = !K || (k === 'auj' && nF > 0 && !reste);
    const g = h.etat === 'garde' || h.etat === 'vieux' ? '<small>pas encore parti</small>' : h.estime && h.h ? '<small>estimé</small>' : '';
    const val = k === 'auj' && nF && !reste ? ((v.melangeuses || []).filter(m => m.fait).pop() || {}).heure : h.h;
    return o ? `<div class="cmd-ch ouvert"><label for="cmd-h">${txt}</label><input id="cmd-h" type="time" data-h="${k}" value="${esc(val || '')}"></div>
        <div class="cmd-3">${b('moins', '− 15 min', {v: k})}${b('plus', '+ 15 min', {v: k})}${b('ok', 'OK', {v: k})}</div>`
      : `<button type="button" class="cmd-ch" data-f="ouvrir" data-v="${k}"${fixe ? ' disabled' : ''}><span>${txt}${g}</span><b>${val ? hFr(val) : 'à dire'}</b></button>`;
  }).join('');
  const sem = (v.semaine || []).slice(0, 7), J = {dim: 'Dim.', lun: 'Lun.', mar: 'Mar.', mer: 'Mer.', jeu: 'Jeu.', ven: 'Ven.', sam: 'Sam.'};
  const M = D() ? mais() : [];
  return `<div class="cmd-corps">
    ${P.date && P.date !== auj() ? note('orange', 'Plan d\'un autre jour : pas de réseau. Les kilos se calculent quand même, les heures sont à revoir.') : ''}
    ${(v.prepa || {}).alerte ? note('orange', v.prepa.alerte) : ''}${(v.avertissements || []).filter(x => /pas finie \(|^Prépa vêlage : /.test(x)).map(x => note('orange', x)).join('')}
    ${(v.melangeuses || []).filter(m => (m.declares || []).length).map(m => note('orange', `Mélangeuse ${m.num}, déclaré sans être pesé : ${m.declares.map(x => x.aliment + ' ' + kg(x.kg) + ' kg').join(', ')}.`) + (K && CTX.voit && CTX.voit('semaine') ? b('semaine', 'Corriger') : '')).join('')}
    <div class="cmd-temps">${temps}
      <div class="cmd-2">${[1, 2].map(n => b('nb', n + ' distribution' + (n > 1 ? 's' : ''), {v: n, on: Math.min(2, nb) === n, off: !K})).join('')}</div>
      <p class="cmd-pt" data-nbtxt>${!tj && v.nbChoisi && !v.reperes ? 'Aujourd\'hui seulement : le serveur n\'est pas à jour.' : !tj ? 'L\'appli choisit chaque jour.' : 'Tous les jours, jusqu\'à ce que tu changes.' + (tj > 1 ? ' Jour de Plémy : 1 seule. Si une mélangeuse suffit : deux moitiés.' : '')}</p>${tj && K ? b('nb', 'Laisser l\'appli choisir', {v: 'auto', c: 'lien'}) : ''}</div>
    ${msgHtml()}
    <div class="cmd-carte cmd-sem"><h3>La semaine</h3>${sem.length ? `<table><thead><tr><th scope="col">Jour</th><th scope="col">Mélangeuses</th><th scope="col" class="d">Heures</th></tr></thead><tbody>${sem.map(j =>
      `<tr><td><b>${esc(J[j.jour] || j.jour)} ${Number(String(j.date).slice(8, 10))}</b></td><td>${esc(j.nb)}</td><td class="d">${[j.heure, j.heure2].filter(Boolean).map(hFr).join(', ') || '—'}</td></tr>`).join('')}</tbody></table>` : '<p>Pas encore calculée.</p>'}</div>
    ${lus.length && D() ? voyantHtml(lus) : ''}
    ${K && (v.base || []).length && D() ? `<div class="cmd-2">${b('partir', 'Je pars de…')}${b('deja', 'J\'ai déjà chargé…')}${b('manque', 'Il m\'en manque')}${b('trompe', 'Je me suis trompé')}</div>
    ${b('declarer', 'C\'est fait sans l\'appli')}
    ${M.length ? `<div class="cmd-carte cmd-pluie"><h3>Il a plu ? MS du maïs</h3>${M.map(x => { const p = pluieDe(x), code = String(x.code || x.cle);
      return `<div data-mais="${esc(code)}"><p><b>${esc(x.aliment)} : analyse ${n1(p.avant)} %</b></p><div class="cmd-3">${[0.5, 1, 2].map(n => b('pluie', '−' + n1(n), {v: code + '|' + n, on: p.baisse === n, lab: x.aliment + ' : baisser de ' + n1(n) + ' point'})).join('')}</div>
        <p>${p.baisse ? `<b>${n1(p.ms)} %</b> jusqu'à ce soir. Demain, retour à ${n1(p.avant)} %.${/^(garde|vieux)$/.test(p.etat) ? ' Pas encore parti.' : ''}` : ''}</p></div>`; }).join('')}<p>S'il pleut, baisse ici. Ça vaut jusqu'à ce soir.</p></div>` : ''}` : ''}
  </div>
  ${c || (K && (v.base || []).length && D()) ? `<div class="cmd-pied">${c ? etatCommande(c, true) : S.confirme ? `<h3>Mélangeuse pleine, ${kg(pleine())} kg. Tu confirmes ?</h3>${chargement() ? note('bleu', 'Un chargement est en cours : elle vaudra pour la mélangeuse suivante.') : ''}<div class="cmd-2">${b('non', 'Non')}${b('oui', 'Oui, envoyer', {p: true})}</div>`
    : b('plein', 'Mélangeuse pleine · ' + kg(pleine()) + ' kg', {p: true})}</div>` : ''}`;
}
const CHOIX = [['poids', 'Un aliment déjà chargé'], ['stock', 'Ce qu\'il me reste d\'un aliment'], ['total', 'Un total en kg'], ['duree', 'Une durée'], ['fin', 'Une date de fin']];
const options = l => l.map(x => `<option value="${esc(x.cle)}"${x.cle === S.al ? ' selected' : ''}>${esc(x.nom)}</option>`).join('');
const champKg = (lab) => `<label for="cmd-kg">${lab}</label><input id="cmd-kg" class="cmd-ch x" inputmode="numeric" autocomplete="off" enterkeyhint="done" value="${esc(S.val)}">`;
function partir() {
  if (!S.partir) return `<div class="cmd-corps"><h3 class="cmd-q">Tu pars de quoi ?</h3>${CHOIX.map(x => b('de', x[1], {v: x[0], c: 'g'})).join('')}</div><div class="cmd-pied">${b('accueil', 'Retour')}</div>`;
  const r = ration(), l = r.ok ? ranger(r.ration) : [];
  const saisie = /^(poids|stock)$/.test(S.partir) ? `<label for="cmd-al">${S.partir === 'poids' ? 'Déjà dans la mélangeuse' : 'Il me reste de…'}</label><select id="cmd-al" class="cmd-ch">${options(l)}</select>${champKg('Combien de kg ?')}${b('pasprevu', 'Il n\'est pas dans la liste ?', {c: 'lien'})}`
    : S.partir === 'total' ? champKg('Total voulu, en kg')
    : S.partir === 'duree' ? `<p><b>Ça doit tenir</b> <b class="cmd-gros">${S.heures} h</b></p><div class="cmd-3">${[12, 24, 36].map(n => b('h', n + ' h', {v: n, on: S.heures === n})).join('')}</div><div class="cmd-2">${b('hh', '− 1 h', {v: -1})}${b('hh', '+ 1 h', {v: 1})}</div>`
    : `<p><b>Ça doit tenir jusqu'à</b> <b class="cmd-gros">${hFr(hhmm(S.finH))}</b></p><div class="cmd-3">${['Aujourd\'hui', 'Demain', 'Après-dem.'].map((t, i) => b('jour', t, {v: i, on: S.jour === i})).join('')}</div><div class="cmd-2">${b('fh', '− 30 min', {v: -30})}${b('fh', '+ 30 min', {v: 30})}</div>`;
  return `<div class="cmd-corps"><h3 class="cmd-q">${CHOIX.find(x => x[0] === S.partir)[1]}</h3><div class="cmd-carte">${saisie}</div><div id="cmd-res"></div></div><div class="cmd-pied" id="cmd-pied"></div>`;
}
function manque() {
  if (!S.dep || !S.dep.ok) return `<div class="cmd-corps">${note('orange', (S.dep && S.dep.message) || 'Pas de mélangeuse prévue.')}</div><div class="cmd-pied">${b('accueil', 'Retour')}</div>`;
  const l = S.dep.lignes.find(x => x.cle === S.al);
  return `<div class="cmd-corps"><h3 class="cmd-q">Il m'en manque</h3><div class="cmd-carte"><label for="cmd-al">Il me manque de…</label><select id="cmd-al" class="cmd-ch">${options(ranger(S.dep.lignes))}</select>
      ${champKg('J\'en ai seulement (kg)')}<div id="cmd-zero"></div><p>Il en faudrait <b>${kg(l.kg)} kg</b> dans ${esc(S.dep.titre)}.</p></div>
    <h3>On fait quoi ?</h3><div id="cmd-choix" class="cmd-temps"></div><div id="cmd-res"></div></div><div class="cmd-pied" id="cmd-pied"></div>`;
}
function majChoix() {
  const v = nombre(S.val), zero = v === 0, ch = D().choixManque(S.dep, S.al, {kg: v === null ? undefined : v, autres: autres(), kevin: true, brutVache: brutVache()});
  if (S.choix && !ch.choix.includes(S.choix)) S.choix = '';
  EL.querySelector('#cmd-zero').innerHTML = b('rien', 'Je n\'en ai pas du tout', {on: zero});
  EL.querySelector('#cmd-choix').innerHTML = ch.remplacants.map(x => b('choix', 'Remplacer par ' + esc(x.nom) + ' (même matière sèche)', {v: 'remplacer|' + x.cle, on: S.choix === 'remplacer' && S.par === x.cle, c: 'g'})).join('')
    + (ch.remplacants.length ? '' : note('orange', 'Rien ne remplace cet aliment.' + (zero ? ' À toi de décider.' : '')))
    + (ch.choix.includes('plus_petit') ? b('choix', 'Faire une mélangeuse plus petite', {v: 'plus_petit|', on: S.choix === 'plus_petit', c: 'g'}) : '') + b('choix', 'Enregistrer sans rattraper', {v: 'enregistrer|', on: S.choix === 'enregistrer', c: 'g'});
}
/* le résultat suit ce qu'on tape, sans toucher au champ */
function majRes() {
  const z = EL && EL.querySelector('#cmd-res'), f = EL && EL.querySelector('#cmd-pied'); if (!z || !f) return;
  if (S.vue === 'manque') majChoix();
  const p = S.res = S.vue === 'manque' ? calculManque() : calculPartir();
  z.innerHTML = msgHtml() + (!p ? '' : !p.ok ? note('orange', p.message) : resultat(p, S.vue === 'manque' ? 'Total' : 'Mélangeuse de', S.vue === 'manque' ? S.dep.lignes : null));
  f.innerHTML = piedResultat(p, S.vue === 'manque' && S.choix === 'enregistrer' ? 'Enregistrer' : 'Envoyer au chauffeur');
}
function kilos() {
  const c = commande(); if (!c) { S.vue = 'accueil'; return accueil(); }
  return `<div class="cmd-corps">${msgHtml()}<div class="cmd-carte cmd-res"><div class="cmd-tot"><h3>Mélangeuse ${nomCmd(c) || 'de'}</h3><b class="cmd-gros" data-total="${c.total}">${kg(c.total)} kg</b></div>${lignesHtml(c.lignes)}
    ${Number(c.prepaKg) > 0 ? `<p class="cmd-pt">Dont ${kg(c.prepaKg)} kg pour ${prepaNom()}.</p>` : ''}</div>${voyantHtml(c.lignes)}</div><div class="cmd-pied">${etatCommande(c, false)}</div>`;
}
const AUGE = [['vide', 'Vide'], ['un_peu', 'Un peu'], ['beaucoup', 'Beaucoup']];
function declTotal() { const d = S.decl; return d.lignes.some(l => declKg(l) === null) ? null : somme(d.lignes.map(l => ({kg: declKg(l)}))); }
function declarerHtml() {
  const d = S.decl, ch = chargement();
  if (!d || ch) return `<div class="cmd-corps">${note('bleu', ch ? 'Un chargement est en cours sur ce téléphone. Finis-le d\'abord dans « Je charge ».' : 'Toutes les mélangeuses prévues aujourd\'hui sont déjà notées.')}</div><div class="cmd-pied">${b('accueil', 'Retour')}</div>`;
  if (d.fait) {
    const x = d.fait, [n, t] = etatTxt(x);
    return `<div class="cmd-corps"><div class="cmd-n bleu cmd-decl"><b class="cmd-gros">Mélangeuse DÉCLARÉE</b><b class="cmd-gros">${kg(x.total)} kg</b></div><p>Faite à ${hFr(d.hFaite)}. Elle n'a pas été pesée avec l'appli : elle ne sera jamais marquée « pesée ».</p>
      <p class="cmd-n ${n}" role="status" data-etat="${esc(x.etat)}">${esc(x.etat === 'parti' ? 'Partie à ' + hFr(x.heure) + '.' : t)}</p></div><div class="cmd-pied">${CTX.voit && CTX.voit('semaine') ? b('semaine', 'Voir la semaine', {p: true}) : ''}${b('accueil', 'Retour')}</div>`;
  }
  const tot = declTotal(), quand = `<div class="cmd-3 cmd-heure">${b('dh', '− 15 min', {v: -15})}<b class="cmd-gros">${hFr(hhmm(d.h))}</b>${b('dh', '+ 15 min', {v: 15})}</div>`;
  const auge = `<div class="cmd-carte"><p><b>L'auge avant ?</b> Si tu le sais.</p><div class="cmd-3">${AUGE.map(x => b('auge', x[1], {v: x[0], on: d.auge === x[0]})).join('')}</div>${d.auge && d.auge !== 'vide' ? `<p><b>Ça chauffait ?</b></p><div class="cmd-2">${b('chauffe', 'Oui', {v: 'oui', on: d.chauffe === 'oui'})}${b('chauffe', 'Non', {v: 'non', on: d.chauffe === 'non'})}</div>` : ''}</div>`;
  const total = `<div class="cmd-tot"><b>Total</b><b class="cmd-gros" id="cmd-dt">${tot === null ? '—' : kg(tot) + ' kg'}</b></div>`;
  return !d.edit ? `<div class="cmd-corps"><h3 class="cmd-q">La mélangeuse de ${hFr(hhmm(d.h))} est faite comme prévu ?</h3>${quand}${msgHtml()}<div class="cmd-carte cmd-res">${lignesHtml(d.lignes.map(l => ({cle: l.cle, aliment: l.aliment, ms: l.ms, kg: declKg(l)})))}${total}</div>${auge}</div>
      <div class="cmd-pied">${b('declok', 'Oui', {p: true})}<div class="cmd-2">${b('declnon', 'Non, j\'ai changé des kilos')}${b('accueil', 'Retour')}</div></div>`
    : `<div class="cmd-corps"><h3 class="cmd-q">Change seulement ce qui n'est pas pareil</h3>${quand}${msgHtml()}<div class="cmd-carte">${d.lignes.map((l, i) => `<label class="cmd-ed"><span>${esc(l.aliment)}</span><input class="cmd-ch" inputmode="numeric" autocomplete="off" data-dl="${i}" value="${esc(l.v)}" placeholder="${kg(l.prevu)}"><span>kg</span></label>`).join('')}${total}</div>${auge}</div>
      <div class="cmd-pied">${b('declok', 'Enregistrer', {p: true, off: !(tot > 0)})}${b('declprevu', 'Retour')}</div>`;
}

function redessiner() {
  if (!EL || !EL.isConnected || !P) return;
  const f = document.activeElement, id = f && EL.contains(f) && f.tagName === 'INPUT' && f.id, pos = id && f.type !== 'time' ? f.selectionStart : null;
  EL.innerHTML = !D() && S.vue !== 'accueil' ? '' : {accueil, partir, manque, kilos, declarer: declarerHtml}[S.vue]();
  majRes();
  const n = id && EL.querySelector('#' + id); if (n) { n.focus({preventScroll: true}); if (pos !== null) try { n.setSelectionRange(pos, pos); } catch (e) {} }
}
function aller(vue) { const m = S.msg && vue === 'accueil' ? S.msg : null; S = VIDE(); S.vue = vue; S.msg = m; redessiner(); try { scrollTo(0, 0); } catch (e) {} }
/* départ de « Il m'en manque » : figé à l'ouverture (la commande envoyée ne devient pas son propre départ) */
function ouvrirManque(cle) {
  aller('manque'); S.dep = depart();
  if (S.dep && S.dep.ok) { const l = S.dep.lignes; S.al = (l.find(x => x.cle === cle) || l.find(x => x.cle === mem().al) || l.find(x => D().famille(x) === 'mais') || l[0]).cle; premierChoix(); }
  redessiner(); focus();
}
/* un remplaçant existe : proposé d'office, Kevin peut changer. Rien ne remplace : il choisit. */
function premierChoix() { const c = D().choixManque(S.dep, S.al, {autres: autres()}); S.choix = c.ok && c.remplacants.length ? 'remplacer' : ''; S.par = S.choix ? c.remplacants[0].cle : ''; S.ramene = false; }
const focus = () => { const i = EL.querySelector('#cmd-kg'); if (i) i.focus({preventScroll: true}); };

const GESTES = {
  accueil: () => aller('accueil'), kilos: () => aller('kilos'),
  retour: () => { if (S.vue === 'partir' && S.partir) aller('partir'); else aller('accueil'); },
  ouvrir: k => { if (S.ouvert) envoyerHeures(); S.ouvert = k; redessiner(); },
  ok: () => { S.ouvert = ''; envoyerHeures(); redessiner(); },
  moins: k => { bouger(k, hhmm((min(heure(k).h) ?? 600) - 15)); redessiner(); },
  plus: k => { bouger(k, hhmm((min(heure(k).h) ?? 600) + 15)); redessiner(); },
  nb: n => { mem().heures.nb = {v: n === 'auto' ? n : Number(n), etat: 'brouillon', _id: 'H' + nid()}; retenir(); envoyerHeures(); redessiner(); },
  plein: () => { S.confirme = true; S.msg = null; redessiner(); }, non: () => { S.confirme = false; redessiner(); },
  oui: () => { const r = ration(), p = r.ok ? D().melangeusePleine(r.ration, {plafond: pleine()}) : r; S.confirme = false; if (!p.ok) return dire(p.message, 'orange'); return commander(Object.assign(p, {de: {type: 'pleine', kg: pleine()}})); },
  partir: () => aller('partir'), manque: () => ouvrirManque(), declarer: () => { ouvrirDeclarer(); redessiner(); try { scrollTo(0, 0); } catch (e) {} },
  deja: () => { const c = commande(); if (!(c && c.etat !== 'parti' && c.etat !== 'envoi' && chargerIci())) jeCharge(); }, trompe: () => jeCharge(), ici: () => chargerIci(),
  de: t => { aller('partir'); S.partir = t; const r = ration(), l = r.ok ? ranger(r.ration) : []; S.al = (l.find(x => x.cle === mem().al) || l.find(x => D().famille(x) === 'mais') || l[0] || {}).cle || ''; redessiner(); focus(); },
  pasprevu: () => { const r = ration(), f = r.ok && r.ration.find(x => D().famille(x) === 'fibre'); ouvrirManque(f && f.cle); dire('Dis l\'aliment qui manque : l\'appli propose ce qui peut le remplacer.', 'bleu'); },
  h: n => { S.heures = Number(n); redessiner(); }, hh: n => { S.heures = Math.max(1, Math.min(72, S.heures + Number(n))); redessiner(); },
  jour: n => { S.jour = Number(n); redessiner(); }, fh: n => { S.finH = (S.finH + Number(n) + 1440) % 1440; redessiner(); },
  rien: () => { S.val = nombre(S.val) === 0 ? '' : '0'; redessiner(); },
  choix: v => { [S.choix, S.par] = v.split('|'); S.ramene = false; redessiner(); }, ramener: () => { S.ramene = true; redessiner(); },
  envoyer: () => { mem().al = S.al || mem().al; return commander(S.res); },
  renvoyer: () => { const c = mem().cmd; if (c) return commander({ok: true, total: c.total, de: c.depart, lignes: c.lignes.map(l => Object.assign({nom: l.aliment}, l))}); },
  annuler, pluie: v => { const [c, n] = v.split('|'); return pleuvoir(c, Number(n)); },
  dh: n => { S.decl.h = Math.max(0, Math.min(maintenant(), S.decl.h + Number(n))); redessiner(); },
  auge: v => { S.decl.auge = S.decl.auge === v ? '' : v; if (!S.decl.auge || v === 'vide') S.decl.chauffe = ''; redessiner(); }, chauffe: v => { S.decl.chauffe = v; redessiner(); },
  declok: () => declarer(), declnon: () => { S.decl.edit = true; redessiner(); }, declprevu: () => { S.decl.edit = false; S.decl.lignes.forEach(l => { l.v = ''; }); redessiner(); },
  semaine: () => { S = VIDE(); CTX.aller('semaine'); }
};
/* gestes permis à qui lit seulement */
const LECTURE = new Set(['accueil', 'kilos', 'retour']);
function brancher(el) {
  el.addEventListener('click', e => { const x = e.target.closest('[data-f]'); if (!x || x.disabled || !el.contains(x)) return; const f = x.dataset.f;
    if (!kevin(CTX) && !LECTURE.has(f)) return;
    if (S.vue === 'accueil' && S.ouvert && !/^(moins|plus|ok|ouvrir)$/.test(f)) { S.ouvert = ''; envoyerHeures(); }
    Promise.resolve().then(() => GESTES[f] && GESTES[f](x.dataset.v)).catch(panne); });
  el.addEventListener('input', e => { const x = e.target;
    if (x.id === 'cmd-kg') { S.val = x.value; S.msg = null; S.ramene = false; majRes(); }
    else if (x.dataset.dl !== undefined) { const l = S.decl.lignes[x.dataset.dl]; l.v = x.value.trim(); x.classList.toggle('ko', declKg(l) === null); const t = declTotal(); el.querySelector('#cmd-dt').textContent = t === null ? '—' : kg(t) + ' kg'; el.querySelector('[data-f="declok"]').disabled = !(t > 0); } });
  el.addEventListener('change', e => { const x = e.target;
    if (x.id === 'cmd-al') { S.al = x.value; S.msg = null; if (S.vue === 'manque') premierChoix(); redessiner(); }
    else if (x.dataset.h && min(x.value) !== null) bouger(x.dataset.h, x.value.slice(0, 5)); });
}
function panne(e) { console.error('Écran Mélangeuse de Kevin :', e); if (EL && EL.isConnected) EL.innerHTML = `<div class="cmd-corps">${note('rouge', 'Cet écran a un problème : ' + (e && e.message || e))}<p>Les autres onglets marchent.</p></div>`; }

/* une saisie commencée et pas envoyée : l'écran ne se redessine pas tout seul (ouvrir l'onglet ne suffit pas) */
function brouillon() {
  if (occupe || S.confirme) return true;
  if (S.vue === 'partir') return !!S.partir && (!!S.val.trim() || S.heures !== 24 || S.jour !== 1 || S.finH !== 600);
  if (S.vue === 'manque') return !!S.val.trim();
  const d = S.vue === 'declarer' && S.decl;
  return !!d && !d.fait && (!!d.auge || d.lignes.some(l => l.v !== ''));
}

/* rendre(zone, ctx, plan) : plan = celui que l'écran Mélangeuse a déjà ; sans lui, il est demandé */
async function rendre(zone, ctx, plan) {
  CTX = ctx;
  if (!visible(ctx)) { zone.innerHTML = '<div class="card">Cet écran est pour Kevin.</div>'; return; }
  const el = document.createElement('div'); el.className = 'cmd'; zone.replaceChildren(el);
  try {
    brancher(el); EL = el;
    if (plan && plan.tournees) P = plan; else { el.innerHTML = '<p>Je cherche le plan du jour…</p>'; P = await ctx.api('melangeuse.plan', {}); }
    if (EL !== el) return;
    if (!D()) S = Object.assign(VIDE(), {msg: {t: 'Le calcul n\'est pas chargé : ferme l\'appli et rouvre-la.', n: 'orange'}});
    if (V().erreur || !V().base) S.msg = {t: V().erreur ? 'Ration pas calculée : ' + V().erreur : 'La ration des vaches n\'est pas calculée par l\'appli.', n: 'orange'};
    redessiner(); await verifier(); if (EL === el) redessiner();
  } catch (e) { panne(e); }
}

/* ligne lisible dans « Saisies en attente » */
const decrire = (a, d) => a === 'melangeuse.commander_jour' ? (d.mels || []).length + ' mélangeuses · ' + kg((d.mels || []).reduce((s, x) => s + (Number(x.total) || 0), 0)) + ' kg' : a === 'melangeuse.commander' ? (d.annule ? 'Commande de mélangeuse annulée' : 'Commande de mélangeuse · ' + kg(d.total) + ' kg') : a === 'melangeuse.declarer' ? 'Mélangeuse faite sans l\'appli · ' + kg(d.total) + ' kg à ' + hFr(d.heure)
  : a === 'melangeuse.pluie' ? 'Il a plu : maïs −' + n1(d.baisse) + ' point' : '';

/* ---------- démo : la ration fictive de melangeuse.js, avec nos trois actions ---------- */
const DM = {cmd: null, pluie: {}};
const demoPlan = p => {
  const v = p.vl; if (!v || !v.base) return p;
  v.base.forEach(x => { const n = DM.pluie[x.code]; if (n) { x.kgBrut = x.kgBrut * x.ms / (x.ms - n); x.ms -= n; } }); 
  const t = p.tournees.find(x => x.calcul === 'appli' && !x.faitAilleurs && !(p.faits || {})[x.id]);
  if (DM.cmd && t) { t.lignes = DM.cmd.lignes.map(l => ({cle: l.cle, code: l.code, aliment: l.aliment, cible: l.kg, ms: l.ms})); v.commande = DM.cmd; }
  return p;
};
const dBase = (k, d) => { const m = A.modules.melangeuse; return demoPlan((m.demoBase || m.demo)[k](d)); };
A.demoMel = Object.assign(A.demoMel || {}, {
  plan: d => dBase('plan', d), vljour: d => dBase('vljour', d),
  commander: c => { DM.cmd = c.annule ? null : Object.assign({}, c, {heure: hhmm(maintenant())}); return dBase('plan'); },
  pluie: c => { DM.pluie[c.code] = Number(c.baisse) || 0; return dBase('plan'); },
  declarer: c => { const m = A.demoAlim.mel, k = {}; c.lignes.forEach(l => { k[l.cle] = l.kg; }); (m.vlFaits = m.vlFaits || []).push({kg: k, total: Math.round(c.total), heure: c.heure, chauffeur: qui()}); DM.cmd = null; return dBase('plan'); }
});

A.commande = {titre: 'Mélangeuse', visible, rendre, decrire, brouillon, _test: {vieux, somme}};
})();
