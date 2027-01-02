/* Arvorik v0.6.0 – santé v6 – ÉCRANS du diagnostic et du soin (lot 6). Contrat : docs/sante_v6.md, PLAN § C et D.13.
   Ce fichier ne déclare PAS de module du socle : il ajoute à ARVORIK.sante6 (le même objet que S6, sante6/contrat.js)
   rendre(el, ctx), tuile(ctx), alertes(ctx), ouvertPour(ctx), demo (actions sante.v6_* du mode démo) et ecran (outils pour
   « Bovins à consulter », integres.js). Le module reste « sante » : modules/sante.js passe la main ici quand la v6 est
   ouverte pour la personne (réglage sante.v6.ouvert_pour), sinon l'écran v0.5 reste, inchangé (rendreV05, alertesV05).
   Pour qui : les salariés dans l'étable, sur téléphone, avec des gants. Donc :
   - une question par écran, boutons de réponse pleine largeur de 64 px au moins, texte de 18 px et plus ;
   - en haut toujours : « ‹ Retour » (case précédente, la réponse est gardée) · n° de l'animal · « ☎ Appeler » ;
   - décision de Kevin du 20/12 (G1) : une question dont le robot connaît la réponse (donnée de moins de 24 h) est sautée par
     le moteur (S6.moteur, réglage sante.v6.prerempli) ; jamais l'urgence ni les températures (données du paquet) ; la carte
     montre « 🤖 Le robot a répondu : … » avec une touche pour y revenir. Questions de sécurité : le robot ne débloque jamais
     seul (réglage sante.v6.securite_robot = confirmer, lu par S6.controles) ; « elle est debout et elle avale ? » est posée
     à chaque drench ou bolus (règle du paquet, jamais répondue par le robot) ;
   - températures rectale ET vaginale, pavé de chiffres ;
   - carte de traitement lisible d'un coup d'œil : produit, dose en mL calculée (fourchette « de … à … mL »), nombre de points,
     voie, quand refaire, fin du lait et de la viande en date et heure ; blocage : pourquoi + la consigne d'appel exacte, sans
     bouton « valider » ;
   - décision de Kevin du 20/12 (G3) : aucune injection en veine par un salarié (le paquet le dit ligne par ligne : voies_salarie,
     qui) ; un geste réservé montre le produit et « réservé à … » (ou « En veine : seulement le vétérinaire »), sans dose, avec
     la consigne d'appel ; le reste de la carte se fait ;
   - rien n'est perdu : le diagnostic est gardé sur le téléphone à chaque réponse (reprise proposée moins de
     sante.v6.reprise_h heures après) ; tout marche sans réseau une fois le paquet reçu (écritures dans la file du socle) ;
   - aucun appel au serveur entre deux cases : l'arbre, la dose et les contrôles sont calculés sur le téléphone (noyau S6.*).
   Mode démo : la v6 n'est ouverte que si le réglage sante.v6.ouvert_pour est posé dans la démo, ou avec « &v6=1 » dans
   l'adresse (= Kevin ; Xavier), « &v6=tous », « &v6=Matteo »… (sans cela les écrans v0.5 de la démo restent tels quels).
   Règles : aucune dose, aucun délai, aucun seuil écrit ici (tout vient du paquet et du noyau S6.*) ; aucun prix ; le
   vétérinaire n'est jamais nommé (formule d'appel du paquet) ; une ligne sans dose vérifiée n'affiche aucun chiffre ;
   le bloc « direction » du paquet n'est jamais affiché ici (il est retiré par le serveur pour les salariés). */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};
const S6 = A.sante6 = A.sante6 || (self.S6 = self.S6 || {});

/* ---------- outils ---------- */
const DEF_ACT = {PAQUET: 'sante.v6_paquet', ANIMAL: 'sante.v6_animal', TRACE: 'sante.v6_trace', VALIDER: 'sante.v6_valider',
  ADMINISTRATION: 'sante.v6_administration', ARRETER: 'sante.v6_arreter', EN_COURS: 'sante.v6_en_cours', REGISTRE: 'sante.v6_registre',
  ALERTES: 'sante.v6_alertes', TROUPEAU_SUIVI: 'troupeau.suivi', STOCK: 'sante.v6_stock', DATE_PRODUIT: 'sante.v6_date_produit', VELAGE: 'sante.v6_velage'};
const ACT = n => ((S6.C && S6.C.ACTIONS) || {})[n] || DEF_ACT[n];
const STO = () => Object.assign({SESSION: 'arvorik_s6_session_', SOINS: 'arvorik_s6_soins'}, (S6.C && S6.C.STOCKAGE) || {});
const CLE_ENCOURS = 'arvorik_s6_en_cours';          // dernière réponse de sante.v6_en_cours (tuile, hors réseau)
const SRC = () => Object.assign({SALARIE: 'salarie', HORIZON_CONFIRME: 'horizon_confirme', HORIZON_CORRIGE: 'horizon_corrige', MESURE: 'mesure', AUTO: 'auto', ROBOT: 'robot'}, (S6.C && S6.C.SRC) || {});
const FORMULE_SECOURS = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone";
const escS = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const LS = {
  lire(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  ecrire(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  effacer(k) { try { localStorage.removeItem(k); } catch (e) { /* rien */ } },
  cles(prefixe) { const l = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(prefixe)) l.push(k); } } catch (e) { /* rien */ } return l; }
};
const p2 = n => String(n).padStart(2, '0');
/* instant ISO avec le décalage de l'appareil : « 2026-12-20T08:10:00+01:00 » */
function isoLocal(d) {
  d = d || new Date(); const z = -d.getTimezoneOffset(), a = Math.abs(z);
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + (z >= 0 ? '+' : '-') + p2(Math.floor(a / 60)) + ':' + p2(a % 60);
}
const uid = p => (S6.outils && S6.outils.uid ? S6.outils.uid(p) : p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
const numS = v => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : null; };
const frN = (n, d) => { const x = numS(n); if (x === null) return ''; return S6.outils && S6.outils.fr ? S6.outils.fr(x, d) : String(x).replace('.', ','); };
const normS = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const listeS = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : String(v ?? '').split(/\s*[;,]\s*/).map(x => x.trim()).filter(Boolean);
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const memeJour = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
/* « aujourd'hui à 8 h », « demain à 8 h 30 », « mar. 30/12 à 8 h » ; relatif = false : toujours la date */
function quand(iso, relatif = true) {
  if (!iso) return '';
  const d = new Date(iso); if (isNaN(d)) return '';
  const h = d.getHours() + ' h' + (d.getMinutes() ? ' ' + p2(d.getMinutes()) : ''), auj = new Date(), dem = new Date(auj.getTime() + 864e5), hier = new Date(auj.getTime() - 864e5);
  if (relatif && memeJour(d, auj)) return "aujourd'hui à " + h;
  if (relatif && memeJour(d, dem)) return 'demain à ' + h;
  if (relatif && memeJour(d, hier)) return 'hier à ' + h;
  return JOURS[d.getDay()] + ' ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + ' à ' + h;
}
const finJour = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };
function reg(ctx, cle, def) {
  if (!ctx || typeof ctx.reglage !== 'function') return def;
  try { const v = ctx.reglage(cle, def); return v === undefined || v === null || v === '' ? def : v; } catch (e) { return def; }
}
function regJson(ctx, cle) { const v = reg(ctx, cle, ''); if (v && typeof v === 'object') return v; try { return v ? JSON.parse(v) : {}; } catch (e) { return {}; } }
const defReg = cle => ((S6.C && S6.C.REGLAGES) || {})[cle];
/* réglages de la v6 que le contrat n'a pas encore (demande de changement du lot 6) : leur défaut ici */
const DEFAUTS_ECRAN = {'sante.v6.securite_robot': 'confirmer'};
const defV6 = cle => defReg(cle) !== undefined ? defReg(cle) : DEFAUTS_ECRAN[cle];
const actionAbsente = (ctx, e) => (ctx && typeof ctx.actionAbsente === 'function' ? ctx.actionAbsente(e) : /Action inconnue/i.test(String((e && e.message) || '')));
const CAT_AFF = {vache: 'vache', genisse: 'génisse', veau: 'veau'};
const catDe = c => /veau/i.test(c || '') ? 'veau' : /g[ée]nisse/i.test(c || '') ? 'genisse' : /vache|\bvl\b|tarie|lactation/i.test(c || '') ? 'vache' : '';
const QUARTIERS = {AVG: 'avant gauche', AVD: 'avant droit', ARG: 'arrière gauche', ARD: 'arrière droit'};
const RONDS = '①②③④⑤⑥⑦⑧⑨';
/* voie (S6.C.VOIES) → mots simples */
const VOIES_TXT = {IM: 'IM · dans le muscle', SC: 'SC · sous la peau', IV: 'IV · dans la veine', intramammaire: 'intramammaire', orale: 'par la bouche',
  bolus: 'bolus · par la bouche', drench: 'drench · à la sonde', locale: 'sur place', intra_uterine: 'intra-utérine', pansement: 'pansement', autre: ''};
/* jamais la veine pour un salarié (Kevin, 20/12) : même texte que S6.doses */
const PAS_VEINE = 'En veine : pas par un salarié';
const estVeine = v => S6.C.estVeine(v);   // toutes les écritures (sante6/contrat.js)
const voieFermee = v => !!v && !S6.C.voiePermise(v);   // salarié : la veine, ou une voie inconnue
const VOIE_INCONNUE = 'Voie pas claire sur la carte : appelle Xavier ou Kevin.';
const voieTxt = v => VOIES_TXT[v] !== undefined ? VOIES_TXT[v] : String(v || '');
/* texte d'une case (celui du PDF, jamais réécrit) : lignes « • … » en liste, le reste en paragraphes */
function texteHtml(t) {
  let h = '', ul = [];
  const vider = () => { if (ul.length) { h += '<ul>' + ul.map(x => '<li>' + escS(x) + '</li>').join('') + '</ul>'; ul = []; } };
  String(t || '').split('\n').forEach(l => { const m = /^\s*[•\-–]\s*(.*)$/.exec(l); if (m) ul.push(m[1]); else { vider(); if (l.trim()) h += '<p>' + escS(l) + '</p>'; } });
  vider();
  return h;
}
const majuscule = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);

/* le noyau (lots 1 à 4) est-il là ? Sans lui, la v6 reste fermée (l'écran v0.5 reste) */
const noyauPret = () => !!(S6.C && S6.outils && S6.moteur && S6.horizon && S6.doses && S6.controles && S6.paquet
  && typeof S6.moteur.demarrer === 'function' && typeof S6.moteur.courant === 'function' && typeof S6.horizon.animal === 'function'
  && typeof S6.doses.prescrire === 'function' && typeof S6.controles.evaluer === 'function' && typeof S6.paquet.charger === 'function');

/* ---------- qui ---------- */
function utilisateurV6(ctx) {
  const u = (ctx && ctx.utilisateur) || {}, C = S6.C || {};
  const direction = C.direction ? !!C.direction(reg(ctx, 'sante.v6.direction', defReg('sante.v6.direction') || 'Xavier'), u.prenom, u.role) : u.role === 'kevin';
  /* salarié « formé » par geste : réglage sante.v6.formes {injection: [prénoms], intramammaire: [..], voie_orale: [..]} ;
     clé absente = décisions de Kevin du 20/12 (G2 et réponse 9) : injections, seringues, drench et bolus (vache debout qui
     avale) pour tous ceux qui ont l'écran Santé. La règle « vache couchée » (S-…) reste bloquante pour un salarié. */
  const F = regJson(ctx, 'sante.v6.formes'), dedans = (l, p) => listeS(l).map(normS).includes(normS(p));
  const forme = {};
  (C.GESTES || ['injection', 'intramammaire', 'voie_orale']).forEach(g => {
    forme[g] = direction ? true : Object.prototype.hasOwnProperty.call(F, g) ? dedans(F[g], u.prenom) : true;
  });
  return {prenom: u.prenom || '', role: u.role || '', direction, forme};
}
/* réglages passés au noyau (contexte.reglages) : jamais de donnée réservée dans un réglage */
function reglagesV6(ctx) {
  const o = {};
  ['sante.v6.dose_reservee_visible', 'sante.v6.arrondi_ml', 'sante.v6.poids_age_max_j', 'sante.v6.propylene_max_ml', 'sante.v6.prerempli', 'sante.v6.securite_robot', 'sante.v6.mastigram_pour', 'sante.v6.poids_defaut', 'sante.suivi.jours_defaut']
    .forEach(k => { o[k] = reg(ctx, k, defV6(k) === undefined ? '' : defV6(k)); });
  for (let n = 1; n <= 10; n++) { const k = S6.C && S6.C.CLE_QK ? S6.C.CLE_QK(n) : 'sante.v6.qk' + p2(n); o[k] = reg(ctx, k, ''); }
  return o;
}

/* ---------- le paquet : S6.paquet.charger (IndexedDB, « inchangé », réglages QK appliqués), gardé ici en mémoire ---------- */
const MEM = {prenom: '', paquet: null, cleReg: '', verifie: 0, promesse: null, erreur: null, absente: false};
const cleReglages = (ctx, p) => { try { return p && S6.paquet.reglagesDe ? JSON.stringify(S6.paquet.reglagesDe(p, (c, d) => reg(ctx, c, d))) : ''; } catch (e) { return ''; } };
function relirePaquet(ctx, o) {
  if (MEM.promesse) return MEM.promesse;
  brancherDemo();
  /* un serveur encore en v0.5 répond « Action inconnue » : noté pour afficher l'écran v0.5 avec la carte « mise à jour » */
  const c2 = Object.assign({}, ctx, {api: (a, d) => Promise.resolve().then(() => ctx.api(a, d)).catch(e => { if (actionAbsente(ctx, e)) MEM.absente = true; throw e; })});
  MEM.promesse = Promise.resolve()
    .then(() => S6.paquet.charger(c2, Object.assign({nouveau: p => { if (p) { MEM.paquet = p; MEM.cleReg = cleReglages(ctx, p); } }}, o || {})))
    .then(p => { MEM.verifie = Date.now(); MEM.erreur = null; if (p && p.arbres) { MEM.paquet = p; MEM.cleReg = cleReglages(ctx, p); MEM.absente = false; } return MEM.paquet; })
    .catch(e => { MEM.erreur = e; if (!MEM.paquet) throw e; return MEM.paquet; })
    .finally(() => { MEM.promesse = null; });
  return MEM.promesse;
}
function chargerPaquet(ctx) {
  const u = (ctx && ctx.utilisateur) || {};
  if (MEM.prenom !== u.prenom) { MEM.prenom = u.prenom; MEM.paquet = null; MEM.verifie = 0; MEM.absente = false; }
  if (MEM.paquet) {
    if (cleReglages(ctx, MEM.paquet) !== MEM.cleReg) return relirePaquet(ctx, {sansVerifier: true});   // réglage QK changé : préparé à nouveau
    if (Date.now() - MEM.verifie > 10 * 60000) relirePaquet(ctx).catch(() => {});                   // nouvelle version ? en fond
    return Promise.resolve(MEM.paquet);
  }
  return relirePaquet(ctx);
}
/* paquet si déjà là (ou arrivé dans le délai), sinon null (l'écran n'attend pas) */
function paquetVite(ctx, ms) {
  if (MEM.paquet && MEM.prenom === ((ctx && ctx.utilisateur) || {}).prenom) return Promise.resolve(MEM.paquet);
  return Promise.race([chargerPaquet(ctx).catch(() => null), new Promise(r => setTimeout(() => r(null), ms || 0))]);
}
const estArbre = (P, id) => !!(P && P.arbres && P.arbres[id]);
const arbreIdDe = (P, id) => (estArbre(P, id) ? id : String(id).split('/')[0]);
const caseDe = (P, id) => { const a = P && P.arbres && P.arbres[arbreIdDe(P, id)]; return a && a.cases ? a.cases[id] || null : null; };
const formule = P => (P && P.formule_appel) || FORMULE_SECOURS;

/* ---------- ce qui est gardé sur le téléphone ---------- */
/* diagnostic en cours (reprise) : arvorik_s6_session_<numero> (mode T : arvorik_s6_session_T_<fiche>) → {prenom, maj, D} */
const cleSession = (mode, x) => STO().SESSION + (mode === 'T' ? 'T_' + x : String(x));
function sessionsEnCours(ctx) {
  const u = (ctx && ctx.utilisateur) || {}, h = Number(reg(ctx, 'sante.v6.reprise_h', defReg('sante.v6.reprise_h') || 24)) || 24, l = [];
  LS.cles(STO().SESSION).forEach(k => {
    const o = LS.lire(k);
    if (!o || !o.D) { LS.effacer(k); return; }
    if (Date.now() - (o.maj || 0) > h * 3600e3) { LS.effacer(k); return; }          // trop vieux : oublié
    if (o.prenom !== u.prenom) return;
    if (o.D.session && !(o.D.session.etapes || []).some(e => !e.annule && e.src !== 'auto') && !o.D.carte) return;   // rien de répondu
    l.push(Object.assign({cle: k}, o));
  });
  return l.sort((a, b) => b.maj - a.maj);
}
/* soins validés sur ce téléphone (affichage « à continuer » hors réseau, administrations notées) : arvorik_s6_soins */
const soinsLocaux = () => (LS.lire(STO().SOINS) || []).filter(s => s && s.id);
function soinsEcrire(l) {
  const limite = Date.now() - 21 * 864e5;
  LS.ecrire(STO().SOINS, l.filter(s => new Date(s.cree_le).getTime() > limite || !s.fini).slice(0, 40));
}
function soinMaj(id, f) { const l = soinsLocaux(), s = l.find(x => x.id === id); if (s) { f(s); soinsEcrire(l); } return s || null; }

/* ---------- appel (formule exacte du paquet, numéros = réglages sante.tel.*) ---------- */
function telDe(ctx, qui) { return String(reg(ctx, 'sante.tel.' + normS(qui).split(' ')[0], '') || '').replace(/[^\d+]/g, ''); }
function directionPrenoms(ctx) { return ['Kevin'].concat(listeS(reg(ctx, 'sante.v6.direction', defReg('sante.v6.direction') || 'Xavier')).filter(p => normS(p) !== 'kevin')); }
function boutonsAppel(ctx, direct) {
  const b = (tel, titre, sous, cls) => tel
    ? `<a class="s6-tel ${cls || ''}" href="tel:${escS(tel)}"><b>☎ ${escS(titre)}</b>${sous ? `<small>${escS(sous)}</small>` : ''}</a>`
    : `<span class="s6-tel off ${cls || ''}"><b>☎ ${escS(titre)}</b><small>${escS(sous ? sous + ' · ' : '')}numéro pas encore réglé (Administration › Réglages)</small></span>`;
  const veto = b(telDe(ctx, 'clinique'), 'Vétérinaire', direct ? 'appel direct' : 'si Kevin et Xavier sont absents', direct ? 'urgent' : '');
  const dir = directionPrenoms(ctx).map(p => b(telDe(ctx, p), p, '', direct ? '' : 'urgent'));
  return `<div class="s6-tels">${direct ? veto + dir.join('') : dir.join('') + veto}</div>`;
}
function blocFormule(P, appel) {
  return appel === 'direct'
    ? '<p class="s6-formule"><b>Ici : appeler directement le vétérinaire.</b></p>'
    : `<p class="s6-formule"><b>Consigne d'appel :</b> ${escS(formule(P))}.</p>`;
}
/* message aux personnes de la direction (Kevin + réglage sante.v6.direction) : urgence, geste réservé, « J'ai eu… » */
async function prevenirDirection(ctx, texte, lien, urgent) {
  if (!ctx.messages || typeof ctx.messages.envoyer !== 'function') return 0;
  const moi = normS((ctx.utilisateur || {}).prenom);
  const l = directionPrenoms(ctx).filter(p => normS(p) !== moi);
  for (const p of l) { try { await ctx.messages.envoyer({a: normS(p) === 'kevin' ? 'kevin' : p, texte, lien: lien || 'sante', heures: urgent ? false : undefined}); } catch (e) { /* hors réseau : gardé par le socle */ } }
  return l.length;
}

/* ---------- la démo : branchée sur le module sante (ARVORIK.modules.sante.demo) dès qu'il est chargé ---------- */
function brancherDemo() {
  const m = A.modules.sante;
  if (!m || !m.demo || typeof m.demo !== 'object' || !S6.demo) return false;
  if (m.demo.v6_paquet === S6.demo.v6_paquet) return true;
  Object.keys(S6.demo).forEach(k => { m.demo[k] = S6.demo[k]; m.demo['sante.' + k] = S6.demo[k]; });
  return true;
}

/* ---------- encyclopédie v7 : le stock sur le téléphone (jamais attendu), les dates de péremption dites ici ---------- */
const CLE_DATES = 'arvorik_s6_dates';               // {produit: {perime_le, t}} : une date dite n'est plus redemandée, même avant l'envoi
const cleStock = () => STO().STOCK || 'arvorik_s6_stock';
const MEM_STOCK = {promesse: null, hors: false};
const paquetV7 = P => !!(P && S6.choix && S6.C && P.format === S6.C.FORMAT_PAQUET_2);
function stockGarde(ctx) { const o = LS.lire(cleStock()); return o && o.prenom === ((ctx && ctx.utilisateur) || {}).prenom ? o : null; }
function datesDites() { return LS.lire(CLE_DATES) || {}; }
const stockLire = ctx => { const o = stockGarde(ctx); return o && o.stock ? o.stock : null; };
function stockRelire(ctx) {
  if (MEM_STOCK.promesse) return MEM_STOCK.promesse;
  brancherDemo();
  MEM_STOCK.promesse = Promise.resolve().then(() => ctx.api(ACT('STOCK'), {})).then(r => {
    MEM_STOCK.hors = false;
    if (!r || !r.stock) { LS.effacer(cleStock()); return null; }
    const dites = datesDites();
    Object.keys(dites).forEach(p => { const e = (r.stock.produits || {})[p]; if (e && !e.perime_le && dites[p].perime_le && Date.now() - dites[p].t < 3 * 864e5) e.perime_le = dites[p].perime_le; });
    const o = {prenom: ((ctx && ctx.utilisateur) || {}).prenom, t: Date.now(), stock: r.stock, listes: r.listes || null};
    LS.ecrire(cleStock(), o);
    return o;
  }).catch(e => {
    if (actionAbsente(ctx, e)) { LS.effacer(cleStock()); MEM_STOCK.hors = false; return null; }   // serveur pas à jour : comme sans stock
    MEM_STOCK.hors = true; return stockGarde(ctx);
  }).finally(() => { MEM_STOCK.promesse = null; });
  return MEM_STOCK.promesse;
}
/* « Stock de ce matin, 6 h 10 » : montré sans réseau */
function stockHeure(ctx) {
  const st = stockLire(ctx); if (!st || !(MEM_STOCK.hors || (typeof navigator !== 'undefined' && navigator.onLine === false))) return '';
  const d = new Date(st.calcule_le); if (isNaN(d)) return '';
  const h = d.getHours() + ' h' + (d.getMinutes() ? ' ' + p2(d.getMinutes()) : '');
  return 'Stock ' + (memeJour(d, new Date()) ? (d.getHours() < 12 ? 'de ce matin' : "d'aujourd'hui") : 'du ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1)) + ', ' + h;
}
/* « pas trouvé », date de péremption, « illisible » : envoyé tout de suite, ou gardé dans la file du socle sans réseau.
   Une erreur ne bloque jamais le soin. */
function direProduit(ctx, o) {
  const id = uid('p');
  Promise.resolve().then(() => ctx.api(ACT('DATE_PRODUIT'), Object.assign({_ecriture: true, _id: id, id, date: '', fait_le: isoLocal()}, o))).catch(e => console.warn('Santé v7 : date_produit', e));
}
/* le téléphone retient la date (ou « illisible ») avant la réponse du serveur */
function retenirDate(ctx, P, produit, perimeLe) {
  const d = datesDites(); d[produit] = {perime_le: perimeLe || null, t: Date.now()}; LS.ecrire(CLE_DATES, d);
  const o = stockGarde(ctx); if (!o || !o.stock || !perimeLe) return;
  const pr = ((P && P.produits) || {})[produit] || {}, ps = pr.stock || {};
  o.stock.produits = o.stock.produits || {};
  const e = o.stock.produits[produit] = o.stock.produits[produit] || {base_id: ps.base_id || '', nom: pr.nom || '', stock: null, unite: '', contenance: null, unite_contenance: '', suppose_present: !!ps.suppose_present, stock_perime: 0, ouvert_le: null, introuvable: null, non_converti: []};
  e.perime_le = perimeLe; LS.ecrire(cleStock(), o);
}
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const jourFr = j => String(j || '').slice(0, 10).split('-').reverse().join('/');
const aujourdhuiJour = (decal) => { const d = new Date(); d.setDate(d.getDate() + (decal || 0)); return isoLocal(d).slice(0, 10); };

/* ---------- « à continuer » : administrations prévues, lait jeté (serveur + soins de ce téléphone pas encore confirmés) ----------
   Forme d'une administration prévue (AdminPrevue, réponse a_faire de sante.v6_en_cours) :
   {soin, animal, categorie, carte, carte_nom, ligne, produit, produit_nom, n, nb, prevu, dose_texte, quantite, unite, voie,
    points_texte, quartiers, au_robot, en_retard} */
const ligneFaite = (s, ligne, n) => (s.faits || []).some(f => f.ligne === ligne && Number(f.n) === Number(n));
const lignesDuSoin = s => (((s.prescription || {}).lignes) || []).filter(x => ['ok', 'texte', 'reserve', 'a_completer'].includes(x.etat) && !(s.reservees || []).includes(x.ligne));
function doseAffichee(x, aj) {
  if (aj !== undefined && aj !== null) return frN(aj) + ' mL';
  if (x.etat === 'texte') return x.texte_source || x.dose_texte || '';
  if (x.etat === 'a_completer') return 'quantité à noter';
  if (numS(x.dose_ml_max) !== null && numS(x.dose_ml) !== null) return 'de ' + frN(x.dose_ml) + ' à ' + frN(x.dose_ml_max) + ' mL';
  return x.dose_texte || '';
}
function prevuesDuSoin(s) {
  const l = [];
  if (s.fini || s.statut === 'arrêté' || s.appel_seul) return l;
  lignesDuSoin(s).forEach(x => {
    const adm = (x.administrations || []).length ? x.administrations : [{n: 1, prevu: s.cree_le}];
    adm.forEach(a => {
      if (ligneFaite(s, x.ligne, a.n)) return;
      const aj = (s.ajuste || {})[x.ligne];
      l.push({soin: s.id, animal: s.numero, categorie: s.categorie, carte: s.carte, carte_nom: s.carte_nom, ligne: x.ligne, produit: x.produit, produit_nom: x.produit_nom,
        n: a.n, nb: adm.length, prevu: a.prevu || s.cree_le, dose_texte: doseAffichee(x, aj),
        quantite: aj || x.quantite, unite: x.unite, voie: x.voie_choisie || x.voie, points_texte: x.points ? x.points.texte : '', quartiers: x.par === 'quartier' ? s.quartiers || null : null,
        au_robot: s.au_robot, local: true});
    });
  });
  return l;
}
function fusionEnCours(r, locaux) {
  r = r || {};
  const conf = new Set([].concat(r.a_faire || [], r.recents || [], r.lait_jete || [], r.attend_velage || []).map(x => x.soin || x.id).filter(Boolean));
  /* un soin de ce téléphone pas encore vu par le serveur, ou dont une écriture attend dans la file : il fait foi */
  const loc = locaux.filter(s => !conf.has(s.id) || s.attente);
  const aFaire = (r.a_faire || []).filter(x => !loc.some(s => s.id === x.soin)).concat(...loc.map(prevuesDuSoin));
  const lait = (r.lait_jete || []).filter(x => !loc.some(s => s.id === x.soin));
  loc.forEach(s => { const f = s.fin && s.fin.lait, q = f && (f.prevue || f.au_moins); if (q && new Date(q) > new Date() && s.statut !== 'arrêté') lait.push({animal: s.numero, fin: q, fin_texte: f.texte, soin: s.id, carte: s.carte}); });
  aFaire.sort((a, b) => new Date(a.prevu) - new Date(b.prevu));
  lait.sort((a, b) => new Date(a.fin) - new Date(b.fin));
  /* taries : la fin du lait attend le vrai vêlage (serveur + soins de ce téléphone) */
  const vele = new Set(locaux.filter(s => s.velage || s.statut === 'arrêté').map(s => s.id));
  const attend = (r.attend_velage || []).filter(x => !vele.has(x.soin));
  loc.forEach(s => { const f = s.fin && s.fin.lait; if (f && f.attend === 'velage' && !vele.has(s.id) && !attend.some(x => x.soin === s.id))
    attend.push({animal: s.numero, soin: s.id, carte: s.carte, produit_nom: lignesDuSoin(s).map(l => l.produit_nom).join(', '), traite_le: s.cree_le, texte: f.texte || ''}); });
  return {a_faire: aFaire, lait_jete: lait, viande: r.viande || [], recents: r.recents || [], attend_velage: attend};
}
async function enCours(ctx) {
  const u = (ctx && ctx.utilisateur) || {};
  let r = null;
  try { brancherDemo(); r = await ctx.api(ACT('EN_COURS'), {}); if (r) LS.ecrire(CLE_ENCOURS, {prenom: u.prenom, t: Date.now(), r}); }
  catch (e) { const c = LS.lire(CLE_ENCOURS); r = c && c.prenom === u.prenom ? c.r : null; }
  return fusionEnCours(r, soinsLocaux());
}
function enCoursGarde(ctx) { const u = (ctx && ctx.utilisateur) || {}, c = LS.lire(CLE_ENCOURS); return fusionEnCours(c && c.prenom === u.prenom ? c.r : null, soinsLocaux()); }
const duAujourdhui = l => l.filter(x => new Date(x.prevu) <= finJour());

/* « Fait » trop tôt ? (S6.doses.tropTot, même règle que le serveur) → null ou {texte}. Soin venu du serveur seulement : le jour prévu
   de l'administration, et ce que ce téléphone vient de noter */
const NOTES = [];   // [{soin, ligne, n, fait_le}] notées depuis l'ouverture de l'appli
function tropTot(it) {
  const s = soinsLocaux().find(x => x.id === it.soin), l = s && (((s.prescription || {}).lignes) || []).find(x => x.ligne === it.ligne);
  return S6.doses.tropTot(l || {ligne: it.ligne, administrations: [{n: it.n, prevu: it.prevu}]}, it.n, ((s && s.faits) || []).concat(NOTES.filter(x => x.soin === it.soin)), isoLocal());
}
/* 1re prise d'une ligne : à donner aujourd'hui, ou plus tard (ligne qui commence un autre jour) */
const commenceAujourdhui = l => !S6.doses.tropTot(l, 1, [], isoLocal());

/* une administration faite (« Fait ») : registre, stock, fin des délais recalculée. Une touche par administration. */
async function faireAdministration(ctx, it, o) {
  o = o || {};
  const s = soinsLocaux().find(x => x.id === it.soin);
  const saisi = o.saisi_horizon !== undefined ? !!o.saisi_horizon : s ? !!s.saisi_horizon : Number(it.n) > 1 || it.premiere === false;
  if (Number(it.n) === 1 && it.au_robot !== false && !saisi) throw new Error("D'abord : saisis le traitement dans Horizon (le robot sépare le lait).");
  const tot = tropTot(it);
  if (tot) throw new Error(tot.texte + " Rien n'est noté.");
  const d = {_ecriture: true, id: uid('a'), soin: it.soin, ligne: it.ligne, n: Number(it.n), fait_le: isoLocal(), quantite: o.quantite !== undefined ? o.quantite : (it.quantite ?? null),
    unite: it.unite || '', saisi_horizon: saisi, marque: o.marque !== undefined ? !!o.marque : !!(s && s.marque), remarque: o.remarque || ''};
  if (o.quartiers || it.quartiers) d.quartiers = o.quartiers || it.quartiers;
  const voie = o.voie || it.voie;
  /* un soin commencé par Kevin, ou gardé d'une ancienne version : la veine reste fermée au salarié */
  if (voieFermee(voie) && !utilisateurV6(ctx).direction) throw new Error((estVeine(voie) ? PAS_VEINE + '. ' : VOIE_INCONNUE + ' ') + majuscule(formule(MEM.paquet)) + '.');
  if (voie && voie !== 'autre') d.voie = voie;
  if (it.prevu) d.prevu = it.prevu;
  d._id = d.id;
  /* d'abord sur le téléphone (rien n'est perdu), puis la base (ou la file sans réseau) */
  const loc = soinMaj(it.soin, x => { x.faits = (x.faits || []).concat({ligne: it.ligne, n: Number(it.n), fait_le: d.fait_le, quartiers: d.quartiers || null}); if (saisi) x.saisi_horizon = true; if (d.marque) x.marque = true; });
  let r;
  try { r = await ctx.api(ACT('ADMINISTRATION'), d); }
  catch (e) { soinMaj(it.soin, x => { x.faits = (x.faits || []).filter(f => !(f.ligne === it.ligne && Number(f.n) === Number(it.n))); }); throw e; }
  NOTES.push({soin: it.soin, ligne: it.ligne, n: Number(it.n), fait_le: d.fait_le});
  const reste = r && typeof r.reste === 'number' ? r.reste : loc ? prevuesDuSoin(soinsLocaux().find(x => x.id === it.soin) || {}).length : null;
  soinMaj(it.soin, x => {
    if (r && r.fin && (r.fin.lait !== undefined || r.fin.viande !== undefined)) x.fin = r.fin;
    else if (S6.doses && typeof S6.doses.delais === 'function' && x.prescription) { try { const f = S6.doses.delais(x.prescription, (x.faits || []).map(f => ({ligne: f.ligne, n: f.n, fait_le: f.fait_le})), isoLocal()); if (f && (f.lait || f.viande)) x.fin = f; } catch (e) { /* garde l'ancienne */ } }
    if (r && r.enAttente) x.attente = true;
    if (reste === 0) { x.fini = true; x.delais_definitifs = true; }
  });
  try { const c = LS.lire(CLE_ENCOURS); if (c && c.r && c.r.a_faire) { c.r.a_faire = c.r.a_faire.filter(x => !(x.soin === it.soin && x.ligne === it.ligne && Number(x.n) === Number(it.n))); LS.ecrire(CLE_ENCOURS, c); } } catch (e) { /* rien */ }
  return Object.assign({reste, attente: !!(r && r.enAttente)}, r || {});
}

/* ---------- ce que le socle et modules/sante.js appellent ---------- */
/* ouverte pour cette personne ? (réglage sante.v6.ouvert_pour, même règle que le serveur : S6.C.ouvert).
   ctx peut être le petit contexte de voit() (app.js) : {utilisateur, prenom, role, reglage, demo}. */
S6.ouvertPour = function (ctx) {
  try {
    if (!noyauPret() || !ctx || typeof S6.C.ouvert !== 'function') return false;
    if (ctx.params && ctx.params.v05) return false;                    // écran v0.5 demandé (À revoir, Photos…) : modules/sante.js le dessine
    const u = ctx.utilisateur || {prenom: ctx.prenom, role: ctx.role};
    let v = reg(ctx, 'sante.v6.ouvert_pour', '');
    if (ctx.demo) {
      /* démo : fermée tant que le réglage n'est pas posé dans la démo, sauf « &v6=… » dans l'adresse */
      if (!S6.DEMO_PAQUET) return false;
      if (v === '') { let q = ''; try { q = new URLSearchParams(location.search).get('v6') || ''; } catch (e) { q = ''; } v = /^(1|oui)$/i.test(q) ? (defReg('sante.v6.ouvert_pour') || 'Kevin ; Xavier') : q || 'non'; }
    }
    return !!S6.C.ouvert(v === '' ? (defReg('sante.v6.ouvert_pour') || 'Kevin ; Xavier') : v, u.prenom, u.role);
  } catch (e) { return false; }
};
/* tuile du module sante (v6) : soins à continuer aujourd'hui, diagnostic en cours */
S6.tuile = async function (ctx) {
  brancherDemo();
  let ec; try { ec = await Promise.race([enCours(ctx), new Promise(r => setTimeout(() => r(null), 1500))]); } catch (e) { ec = null; }
  ec = ec || enCoursGarde(ctx);
  const auj = duAujourdhui(ec.a_faire), passes = auj.filter(x => x.en_retard || new Date(x.prevu) < new Date()), ses = sessionsEnCours(ctx);
  return {titre: 'Diagnostic et soins', sous: auj.length ? auj.length + ' soin' + (auj.length > 1 ? 's' : '') + " à faire aujourd'hui" + (passes.length ? ' (' + passes.length + ' déjà dû' + (passes.length > 1 ? 's' : '') + ')' : '')
    : ses.length ? 'Diagnostic en cours : à reprendre' : 'Le diagnostic, la carte de soin, les soins à continuer',
    etat: passes.length ? 'alerte' : auj.length || ses.length ? 'a_faire' : 'ok', badge: auj.length ? String(auj.length) : ''};
};
/* alertes pour « Ma journée » : celles de la santé v0.5 (contrôles à revoir, PIRE, Horizon…) + celles de la v6 (serveur)
   + les soins à continuer aujourd'hui : une touche → le soin, une touche → « Fait » */
S6.alertes = async function (ctx) {
  brancherDemo();
  const m = A.modules.sante || {};
  const v05 = typeof m.alertesV05 === 'function' ? Promise.resolve().then(() => m.alertesV05(ctx)) : Promise.resolve().then(() => ctx.api('sante.alertes', {})).then(r => (r && r.alertes) || []);
  const [a, b, ec] = await Promise.all([v05.catch(() => []), Promise.resolve().then(() => ctx.api(ACT('ALERTES'), {})).then(r => (r && r.alertes) || []).catch(() => []),
    Promise.race([enCours(ctx), new Promise(r => setTimeout(() => r(null), 1500))]).catch(() => null)]);
  const parSoin = {};
  duAujourdhui(((ec || enCoursGarde(ctx)).a_faire) || []).forEach(x => { (parSoin[x.soin] = parSoin[x.soin] || []).push(x); });
  const locales = Object.keys(parSoin).map(id => { const l = parSoin[id], x = l[0], du = l.some(y => new Date(y.prevu) < new Date());
    return {id: 's6_continuer_' + id + '_' + isoLocal().slice(0, 10), module: 'sante', niveau: du ? 'orange' : 'jaune',
      titre: x.animal + ' : ' + (x.produit_nom || 'soin') + ' (' + x.n + (x.nb ? '/' + x.nb : '') + ') ' + quand(x.prevu), sous: x.carte_nom || '', lien: 'sante?soin6=' + id}; });
  const vus = new Set(), out = [];
  [].concat(b || [], locales, a || []).forEach(x => { if (!x || (!x.titre && !x.texte)) return; const k = x.lien && /soin6=/.test(x.lien) && /continuer|a_faire|retard/.test(String(x.id || '')) ? x.lien : x.id || (x.titre || x.texte); if (vus.has(k)) return; vus.add(k); out.push(x); });
  return out;
};
/* outils pour « Bovins à consulter » (integres.js) */
S6.ecran = {
  ouvert: ctx => S6.ouvertPour(ctx),
  paquet: (ctx, ms) => paquetVite(ctx, ms),
  /* « Le robot dit » + « Piste » d'une vache de la liste Horizon : {animal, piste: {arbre, titre, dit}|null} */
  piste(P, ligne, extra) {
    try { if (!P || !S6.horizon) return null; const an = S6.horizon.animal(ligne, Object.assign({maintenant: isoLocal()}, extra || {})); return {animal: an, piste: S6.horizon.piste ? S6.horizon.piste(P, an, {maintenant: isoLocal()}) : null}; } catch (e) { return null; }
  },
  enCours: ctx => enCours(ctx),
  enCoursGarde: ctx => enCoursGarde(ctx),
  aujourdhui: l => duAujourdhui(l || []),
  fait: (ctx, it, o) => faireAdministration(ctx, it, o),
  quand,
  /* diagnostic en cours sur ce téléphone pour cet animal : {cle, n, titre, maj} ou null */
  reprise(ctx, numero) {
    const o = sessionsEnCours(ctx).find(x => x.D.mode === 'A' && String(x.D.numero) === String(numero));
    if (!o) return null;
    const P = MEM.paquet, c = P && o.D.session ? caseDe(P, o.D.session.case) : null, a = P && c ? P.arbres[arbreIdDe(P, c.id)] : null;
    return {cle: o.cle, n: c ? c.n : '', titre: a ? a.titre : '', maj: o.maj, ecran: o.D.ecran, carte: o.D.carte || ''};
  }
};

/* ---------- anciens écrans v0.5 gardés (À revoir et contrôles Mieux / Pareil / Pire, Photos, À valider, Horizon, Efficacité) ----------
   modules/sante.js les dessine : rendreV05 (lot 8b), sinon rendre avec params.v05 = 1 (S6.ouvertPour rend alors faux) */
let DANS_V05 = false;
function rendreV05(el, ctx, majServeur) {
  const m = A.modules.sante;
  if (!m || DANS_V05) { el.innerHTML = '<div class="s6"><div class="alert w">Cet écran (santé v0.5) n\'est pas disponible ici.</div></div>'; return; }
  const c2 = Object.assign({}, ctx, {params: Object.assign({}, ctx.params || {}, {v05: majServeur ? 'serveur' : 1})});
  const haut = majServeur
    ? (typeof ctx.carteMajServeur === 'function' ? ctx.carteMajServeur("l'écran santé ci-dessous marche comme avant.") : '<div class="alert i">La santé v6 attend la mise à jour du serveur. L\'écran ci-dessous marche comme avant.</div>')
    : '<div class="s6-v05bar"><button type="button" class="btn petit" data-s6v05="retour">‹ Diagnostic et soins</button></div>';
  el.innerHTML = haut + '<div class="s6-v05"></div>';
  const b = el.querySelector('[data-s6v05]');
  if (b) b.addEventListener('click', () => ctx.aller('sante', {}));
  DANS_V05 = true;
  try { return (typeof m.rendreV05 === 'function' ? m.rendreV05 : m.rendre).call(m, el.querySelector('.s6-v05'), c2); } finally { DANS_V05 = false; }
}
/* le diagnostic ou la fiche en cours (gardé quand on change d'écran ; rechargé depuis le téléphone après une fermeture) */
let COURANT = null;
S6.rendre = async function (el, ctx) {
  brancherDemo();
  const p = ctx.params || (ctx.params = {});
  if ((p.onglet && p.onglet !== 'signaler' && p.onglet !== 'diagnostic') || (p.soin && !p.soin6)) return rendreV05(el, ctx);
  if (!MEM.paquet) el.innerHTML = '<div class="s6"><p class="mut s6-charge">Chargement de la santé…</p></div>';
  let P = null;
  try { P = await chargerPaquet(ctx); } catch (e) { P = null; }
  if (!P && MEM.absente) return rendreV05(el, ctx, true);
  const V = vue(el, ctx, P);
  if (!P) return V.sansPaquet();
  if (paquetV7(P)) stockRelire(ctx);                                  // en fond : l'écran n'attend pas
  if (S6.complements) {                                              // sources et hypothèses : en fond, l'écran n'attend pas
    const avant = S6.complements(ctx);
    S6.complements.charger(ctx).then(c => { if (c && c !== avant) V.complementsArrives(); }).catch(() => {});
  }
  return V.ouvrir(p);
};

/* =====================================================================
   LES ÉCRANS
   D (le dossier en cours, gardé sur le téléphone à chaque réponse) :
   {v, mode: 'A'|'T', numero, cat, source, signaleId, fiche, alerte, animal, enCours, session, ecran, cartes, carte, choix,
    quartiers, onglons, reponses, ordre, etat, lus, appel, soin, suite, retourA, debut}
   ecran : case | cartes | question | carte | blocage | fiche | renvoiT
   ===================================================================== */
/* questions des faits qu'une ligne de dose demande, quand le noyau ne donne pas le texte (mots simples) */
const QUESTIONS_FAITS = {
  'animal.gestante': {q: 'Elle est pleine ?', type: 'oui_non'}, 'animal.gestation_j': {q: 'Combien de jours de gestation ? (0 si elle n\'est pas pleine)', type: 'nombre', unite: 'jours'},
  'animal.age_j': {q: 'Quel âge a-t-il, en jours ?', type: 'nombre', unite: 'jours'}, 'animal.jours_lactation': {q: 'Vêlée depuis combien de jours ?', type: 'nombre', unite: 'jours'},
  'animal.tarie': {q: 'Elle est tarie ?', type: 'oui_non'}, 'animal.au_robot': {q: 'Elle est traite au robot ?', type: 'oui_non'},
  'animal.propylene_robot': {q: 'Elle reçoit du propylène au robot ?', type: 'oui_non'},
  'etat.couchee': {q: 'Elle est couchée ?', type: 'oui_non'}, 'etat.sur_sternum': {q: 'Elle est calée sur le sternum ?', type: 'oui_non'},
  'etat.avale': {q: 'Elle avale bien ?', type: 'oui_non'}, 'etat.debout_avale': {q: 'Elle est debout et elle avale bien ?', type: 'oui_non'},
  'etat.deshydrate': {q: 'Il est déshydraté ?', type: 'oui_non'}, 'etat.faible': {q: 'Il est faible ?', type: 'oui_non'}, 'etat.a_jeun': {q: 'Il est à jeun ?', type: 'oui_non'},
  'etat.diarrhee_depuis_h': {q: 'La diarrhée a commencé il y a combien d\'heures ?', type: 'nombre', unite: 'heures'}, 'etat.choc': {q: 'Signes de choc ?', type: 'oui_non'},
  'etat.direction_absente': {q: 'Kevin et Xavier sont absents (pas là dans le temps) ?', type: 'oui_non'}, 'etat.kevin_xavier_absents': {q: 'Kevin et Xavier sont absents (pas là dans le temps) ?', type: 'oui_non'},
  'etat.ains_aujourdhui': {q: 'Un anti-inflammatoire déjà donné aujourd\'hui ?', type: 'oui_non'}, 'etat.corticoide_aujourdhui': {q: 'Un corticoïde déjà donné aujourd\'hui ?', type: 'oui_non'},
  'animal.categorie': {q: 'Quel animal ?', type: 'choix', options: [{v: 'vache', texte: 'Vache'}, {v: 'genisse', texte: 'Génisse'}, {v: 'veau', texte: 'Veau'}]},
  'animal.resultat_labo': {q: 'Résultat du laboratoire ?', type: 'choix', options: [{v: 'germe', texte: 'Germe trouvé'}, {v: 'pas_de_pousse', texte: 'Pas de pousse'}, {v: 'attente', texte: 'Pas encore'}]}
};
/* raisons courantes d'arrêt d'un traitement (écran « Arrêter ce traitement », Kevin ou Xavier) */
const RAISONS_ARRET = ['Sur avis du vétérinaire', 'Effet indésirable', 'Animal guéri : décision de Kevin ou Xavier', 'Animal sorti de la ferme', 'Erreur de saisie'];
function animalVide(numero, cat, source) {
  return {numero: String(numero || ''), nom: '', categorie: cat || null, sexe: null, age_j: null, lactation: null, jours_lactation: null, tarie: null,
    gestante: null, gestation_j: null, poids_kg: null, poids_source: null, au_robot: null, propylene_robot: null, lot: '', cellules: null,
    quartier_alerte: null, quartiers: {}, alertes_robot: [], mesures: {}, normale: {}, source: source || 'manuel'};
}
const vide = v => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
const estOrale = l => { const g = (S6.C && S6.C.VOIES) || {}; return g[l.voie] === 'voie_orale'; };

function vue(el, ctx, P0) {
  const U = utilisateurV6(ctx), JETON = uid('v');
  el.dataset.s6vue = JETON;                       // un seul écran actif par élément (le socle donne d'habitude un élément neuf)
  const actif = () => el.dataset.s6vue === JETON;
  let P = P0, D = null, MSG = '', CONFIRMER = '';
  const T0 = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  /* ---------- garder / reprendre ---------- */
  const cleD = () => cleSession(D.mode, D.mode === 'T' ? D.fiche : D.numero);
  function sauver() { if (!D) return; D.maj = Date.now(); COURANT = D; LS.ecrire(cleD(), {prenom: U.prenom, maj: D.maj, D}); }
  function oublier(d) { d = d || D; if (!d) return; LS.effacer(cleSession(d.mode, d.mode === 'T' ? d.fiche : d.numero)); if (COURANT === d) COURANT = null; }
  function trace(statut) {
    if (!D || !D.session) return;
    const s = Object.assign({}, D.session, {statut: statut || D.session.statut || 'en_cours', maj: isoLocal(), cartes: D.carte ? [D.carte] : (D.session.cartes || [])});
    Promise.resolve().then(() => ctx.api(ACT('TRACE'), {_ecriture: true, _id: uid('t'), session: s})).catch(() => { /* gardée dans la file ou serveur pas à jour */ });
  }

  /* ---------- le contexte du noyau (D.3) ---------- */
  function contexte() {
    const an = Object.assign({}, D.animal || animalVide(D.numero, D.cat), {numero: D.numero, categorie: D.cat || (D.animal && D.animal.categorie) || null});
    const etat = Object.assign({}, D.etat || {});
    const mes = (D.session && D.session.mesures) || {};
    Object.keys(mes).forEach(k => { if (etat[k] === undefined || etat[k] === null) etat[k] = mes[k]; });
    return {animal: an, etat, en_cours: enCoursAnimal(), maintenant: isoLocal(), utilisateur: U, reglages: reglagesV6(ctx), reponses_securite: Object.assign({}, D.reponses || {})};
  }
  /* traitements en cours : ceux du serveur (null = inconnu, hors réseau) + ceux notés sur ce téléphone */
  function enCoursAnimal() {
    if (!Array.isArray(D.enCours)) return null;
    const l = D.enCours.slice(), vus = new Set(l.map(x => x.soin + '|' + x.produit + '|' + x.quand));
    soinsLocaux().filter(s => String(s.numero) === String(D.numero)).forEach(s => (s.faits || []).forEach(f => {
      const lp = ((s.prescription || {}).lignes || []).find(x => x.ligne === f.ligne); if (!lp || !lp.produit) return;
      const k = s.id + '|' + lp.produit + '|' + f.fait_le; if (vus.has(k)) return; vus.add(k);
      l.push({produit: lp.produit, classes: ((P.produits || {})[lp.produit] || {}).classes || [], quantite: lp.quantite, unite: lp.unite, quand: f.fait_le, soin: s.id, source: 'appli'});
    }));
    return l;
  }
  /* fiche de l'animal (poids, gestation, traitements en cours) : en fond, l'écran n'attend pas */
  function chercherAnimal() {
    if (!D || D.mode !== 'A' || !D.numero) return;
    const d = D;
    Promise.resolve().then(() => ctx.api(ACT('ANIMAL'), {numero: d.numero, categorie: d.cat || ''})).then(r => {
      if (!r || d !== D || !actif()) return;
      if (r.animal) Object.keys(r.animal).forEach(k => { if (k !== 'numero' && vide(d.animal[k]) && !vide(r.animal[k])) d.animal[k] = r.animal[k]; });
      if (Array.isArray(r.en_cours)) d.enCours = r.en_cours;
      if (!d.cat && r.animal && r.animal.categorie) d.cat = catDe(r.animal.categorie);
      sauver();
      if (['carte', 'question', 'blocage'].includes(d.ecran) && d.carte) { const avant = d.ecran + '|' + QS.length; calculer(); if (avant !== d.ecran + '|' + QS.length) dessiner(); }   // les questions devenues inutiles disparaissent
    }).catch(() => { /* hors réseau : l'appli pose les questions */ });
  }

  /* ---------- le moteur (S6.moteur, lot 1) : il fait aussi sauter au robot ce qu'il sait (G1) ---------- */
  const M = {
    courant() { try { return S6.moteur.courant(P, D.session, contexte()) || null; } catch (e) { console.warn('Santé v6 : moteur.courant', e); return null; } },
    fin() { try { return S6.moteur.fin(P, D.session) || null; } catch (e) { console.warn('Santé v6 : moteur.fin', e); return null; } },
    repondre(r, src, v) { const s = S6.moteur.repondre(P, D.session, {r, src, v: v === undefined ? null : v, t: isoLocal()}); if (s) D.session = s; },
    choisir(cible, src) { const s = S6.moteur.choisir(P, D.session, cible, {src: src || SRC().SALARIE, t: isoLocal()}); if (s) D.session = s; },
    revenir() { const s = S6.moteur.revenir(P, D.session, {t: isoLocal()}); if (s) D.session = s; }
  };
  const etapesActives = () => ((D.session && D.session.etapes) || []).filter(e => !e.annule);
  /* options de la case (moteur) : reponse | suite | renvoi | fiche_T | reprise ; secours si le moteur n'en donne pas */
  function optionsDe(k, c) {
    if (k && Array.isArray(k.options)) return k.options;
    const q = c.t === 'question', o = [];
    (c.sorties || []).forEach(s => o.push({genre: q ? 'reponse' : 'suite', r: s.r, vers: s.vers, action: q ? 'repondre' : 'choisir', titre: s.r || ((P.arbres[s.vers] || {}).titre) || s.vers}));
    [].concat(c.arbres || [], c.cases_cibles || []).forEach(id => { const a = P.arbres[arbreIdDe(P, id)]; const T = D.mode === 'A' && a && a.type === 'T';
      o.push({genre: T ? 'fiche_T' : 'renvoi', r: '', vers: id, arbre: arbreIdDe(P, id), action: T ? 'ouvrir' : 'choisir', titre: a ? a.titre : id}); });
    return o;
  }
  /* libellé d'un renvoi : la ligne du texte de la case qui le cite (« • vache couchée : A-0.2 »), sinon le titre de l'arbre */
  function libelle(c, o) {
    const id = o.vers, l = String(c.texte || '').split('\n').find(x => x.includes(id));
    let lib = l ? l.replace(/^\s*[•\-–]\s*/, '').replace(new RegExp('\\s*:?\\s*' + String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b.*$'), '').trim() : '';
    if (!lib || lib === id) lib = o.titre || o.r || id;
    return majuscule(lib);
  }

  /* ---------- avancer : passe ce qui n'a pas besoin du salarié, s'arrête à la case suivante ---------- */
  function avancer() {
    for (let i = 0; i < 40; i++) {
      const f = M.fin();
      if (f && (f.type === 'carte' || f.type === 'renvoi_T')) return finAtteinte(f);
      const k = M.courant(), c = k && k.case;
      if (!c) break;
      const opts = optionsDe(k, c), mobiles = opts.filter(o => o.action !== 'ouvrir');
      /* l'entrée (« animal qui ne va pas bien ») : on vient d'une alerte ou d'un signalement, on passe à l'urgence */
      if (D.mode === 'A' && !etapesActives().length && c.t === 'observation' && !(c.mesures || []).length && mobiles.length === 1
        && mobiles[0].genre === 'suite' && P.arbres[S6.C.ARBRE_ENTREE] && P.arbres[S6.C.ARBRE_ENTREE].depart === c.id) { M.choisir(mobiles[0].vers, SRC().AUTO); continue; }
      /* un renvoi qui n'a qu'une seule suite : on y va tout seul */
      if (c.t === 'renvoi' && mobiles.length === 1 && opts.length === 1 && mobiles[0].genre !== 'reponse') { M.choisir(mobiles[0].vers, SRC().AUTO); continue; }
      break;
    }
    D.fin = M.fin(); D.ecran = 'case';
    if (!D.hypo && ouEnEstHypo().auto) { D.hypo = {id: ouEnEstHypo().auto}; D.ecran = 'hypo'; }
    sauver(); dessiner();
  }

  /* ---------- hypothèses, sources, prélèvement (compléments du paquet) ---------- */
  const CASES_HYPO = ['A-0.1/01', 'A-2.1/01'];          // en haut de l'examen d'entrée, après les urgences
  const compl = () => (S6.complements ? S6.complements(ctx) : null);
  const tableaux = () => ((compl() || {}).differentiels || {}).tableaux || [];
  const ciblesLa = t => S6.hypotheses.cibles(t).every(v => caseDe(P, v));      // compléments d'une autre version : pas de saut
  /* {auto: id|null, liste: bool} : ce qu'on peut proposer sur la case courante */
  function ouEnEstHypo() {
    const rien = {auto: null, liste: false};
    if (!D || D.mode !== 'A' || D.cat !== 'vache' || !D.session || !S6.hypotheses || CASES_HYPO.indexOf(D.session.case) < 0) return rien;
    if (!S6.moteur.urgenceEcartee(D.session) || !tableaux().length) return rien;
    if (D.attention && D.attention.niveau_alerte === 'a_surveiller') return rien;
    const c = contexte(), t = S6.hypotheses.choisir(compl(), c.animal, D.attention, {temperature: c.etat.temperature_rectale, maintenant: c.maintenant});
    return {auto: t && ciblesLa(t) ? t.id : null, liste: true};
  }
  function fermerHypo() { D.hypo = {fait: true}; D.ecran = 'case'; sauver(); dessiner(); }
  /* « Continuer » après l'examen : une étape de trace (source « hypothese ») vers la case donnée par le tableau */
  function allerHypo(vers, dit) {
    const num = D.numero;
    try { D.session = S6.moteur.aller(P, D.session, vers, {dit, t: isoLocal()}); } catch (e) { MSG = e.message || String(e); return dessiner(); }
    D.hypo = {fait: true}; D.ecran = 'case'; D.fin = null; MSG = '';
    const a = P.arbres[arbreIdDe(P, vers)];
    if (a && a.type === 'T') { trace('en_cours'); sauver(); COURANT = null; return demarrerT(arbreIdDe(P, vers), '', num); }
    avancer();
  }
  /* les tableaux se citent entre eux par leur code (« DX-M2 ») : à l'écran, on dit le cas en mots */
  const enMots = x => String(x).replace(/DX-[A-Z]\d/g, id => { const t = S6.hypotheses.tableau(compl(), id); return t ? 'le cas « ' + String(t.entree).replace(/\.$/, '') + ' »' : id; });
  function ecranHypo() {
    const h = D.hypo || {}, t = h.id ? S6.hypotheses.tableau(compl(), h.id) : null;
    if (!t) {
      if (!h.liste) return fermerHypo();
      el.innerHTML = `<div class="s6 s6-hypo">${haut(titreAnimal())}<h2 class="s6-q">Que vois-tu ?</h2>
        <div class="s6-reps">${tableaux().filter(ciblesLa).map(x => `<button type="button" class="s6-rep" data-a="hypo_voir" data-c="${escS(x.id)}">${escS(x.entree)}</button>`).join('')}</div>
        <button type="button" class="s6-rep principal" data-a="hypo_passer">Suivre l'examen complet</button></div>`;
      return;
    }
    const appel = () => blocFormule(P) + boutonsAppel(ctx, false);
    const r = h.ex === undefined ? null : S6.hypotheses.lire(t, h.ex, h.q);
    const noms = {}; (t.hypotheses || []).forEach(x => { noms[x.rang] = x.nom; });
    const src = s => s ? `${escS(s.o)}${s.p ? ', p. ' + escS(s.p) : ''}` : 'source non trouvée';
    const an = D.animal || {}, connu = [];
    if (an.jours_lactation !== null && an.jours_lactation !== undefined) connu.push('vêlée depuis ' + an.jours_lactation + ' jours');
    if (an.lactation) connu.push('lactation n° ' + an.lactation);
    if (an.mammites_lactation !== null && an.mammites_lactation !== undefined) connu.push('mammites dans la lactation : ' + an.mammites_lactation);
    if (an.derniere_mammite) connu.push('dernière mammite : ' + an.derniere_mammite);
    if (an.quartier_alerte) connu.push('quartier en alerte : ' + (QUARTIERS[an.quartier_alerte] || an.quartier_alerte));
    /* la question ne propose que les réponses compatibles avec ce qui a été vu à l'examen */
    const boutons = (e, a, choisi) => `<div class="s6-reps">${(a === 'hypo_q' ? S6.hypotheses.reponses(e, h.ex) : (e.si || []).map((x, i) => ({x, i}))).map(({x, i}) => `<button type="button" class="s6-rep${choisi === i ? ' propose' : ''}" data-a="${a}" data-i="${i}">${escS(x.resultat || x.reponse || '')}</button>`).join('')}</div>`;
    let fin = '';
    if (r && r.question) fin = `<p class="s6-texte"><b>${escS(r.question.question)}</b></p>${r.question.pourquoi ? `<p class="s6-aide">${escS(r.question.pourquoi)}</p>` : ''}${boutons(r.question, 'hypo_q', h.q)}`;
    else if (r) {
      const q = t.question_en_plus;
      fin = (h.q !== undefined && h.q !== null && q ? `<p class="s6-texte"><b>${escS(q.question)}</b></p>${boutons(q, 'hypo_q', h.q)}` : '') +
        `<div class="s6-hypo-res">${r.tranche ? (r.rang ? 'Cause retenue : <b>' + escS(noms[r.rang] || '') + '</b>' : 'Aucune de ces causes.') : '<b>On ne peut pas trancher : appeler.</b>'}${r.note ? `<p>${escS(r.note)}</p>` : ''}</div>` +
        (r.appeler ? appel() : '') +
        (r.vers && caseDe(P, r.vers) ? '<button type="button" class="s6-rep principal" data-a="hypo_go">Continuer</button>' : '');
    }
    el.innerHTML = `<div class="s6 s6-hypo">${haut(titreAnimal())}${msgHtml()}
      <h2 class="s6-q">Les causes possibles</h2><p class="s6-aide">${escS(t.entree)}<br>Ordre : avis, non sourcé.</p>
      ${t.urgence_immediate ? `<div class="s6-hypo-urg"><b>⚠ APPELER d'abord.</b></div>${appel()}` : ''}
      <ol class="s6-hypos">${(t.hypotheses || []).map(x => `<li><b>${escS(x.nom)}</b><ul>${(x.signes || []).map(s => `<li>${escS(s)}</li>`).join('')}</ul>
        <details><summary>Pourquoi ?</summary>${(x.sources || []).map(s => `<p class="mut">${src(s)}</p>`).join('') || '<p class="mut">source non trouvée</p>'}</details></li>`).join('')}</ol>
      ${connu.length ? `<p class="s6-aide">Déjà connu (à confirmer sur la vache) : ${escS(connu.join(' · '))}.</p>` : ''}
      ${(t.appeler_si || []).length ? `<div class="s6-hypo-appel"><b>Appeler si :</b><ul>${t.appeler_si.map(x => `<li>${escS(enMots(x))}</li>`).join('')}</ul></div>` : ''}
      ${t.priorite === 'mammites' && t.id !== 'DX-M5' && caseDe(P, 'A-1.10/02') ? '<button type="button" class="s6-rep danger" data-a="hypo_gangrene">Quartier froid ou violacé → appeler</button>' : ''}
      ${t.prelevement ? `<p class="s6-hypo-prel">🧪 ${escS(t.prelevement)}</p>` : ''}
      <div class="s6-hypo-exam"><b>L'examen qui tranche :</b> ${escS((t.examen || {}).geste || '')}
        <p class="mut">${src((t.examen || {}).source && typeof t.examen.source === 'object' ? t.examen.source : null)}</p>${boutons(t.examen || {}, 'hypo_ex', h.ex)}</div>
      ${fin}${t.limite ? `<p class="s6-aide">${escS(t.limite)}</p>` : ''}
      <button type="button" class="s6-rep" data-a="hypo_autre">Je vois autre chose</button>
      <button type="button" class="s6-rep" data-a="hypo_passer">Suivre l'examen complet</button></div>`;
  }
  /* « D'où ça vient ? » sous la case : ouvrage et page réponse par réponse, ou « source non trouvée » */
  function sourcesHtml(c) {
    if (!S6.sources) return '';
    const s = S6.sources.pour(compl(), P, c);
    const corps = s.etat === 'pas_chargees' ? '<p class="mut">Sources pas encore chargées.</p>' : s.etat === 'autre_version' ? '<p class="mut">Sources d\'une autre version de l\'encyclopédie.</p>'
      : s.reponses.map(x => `<div class="s6-src-r">${x.r ? `<b>${escS(x.r)}</b>${x.heritee ? ' <small>(sources de la question)</small>' : ''} : ` : ''}${x.etat !== 'source' ? '<span>source non trouvée</span>'
        : `<ul>${x.liste.map(l => `<li>${escS(l.ouvrage)}${l.page ? ', p. ' + escS(l.page) : ''}${l.seconde ? ' (notes de lecture)' : ''}${l.partiel ? ' (en partie)' : ''}${l.extrait ? `<small>« ${escS(l.extrait)} »</small>` : ''}</li>`).join('')}</ul>`}</div>`).join('');
    return `<details class="s6-srcs"><summary>D'où ça vient ?</summary>${corps}</details>`;
  }
  /* prélèvement de lait : proposé seulement si l'écran des prélèvements (lot T) est là */
  function prelevementPropose(carte) {
    if (!D || D.mode !== 'A' || !D.numero || !S6.prelevement || !(window.ARVORIK && window.ARVORIK.modules && window.ARVORIK.modules.prelevements)) return null;
    const a = Object.assign({}, contexte().animal);
    const labo = (D.reponses || {})['animal.resultat_labo'] || (D.session ? S6.moteur.faits(P, D.session)['animal.resultat_labo'] : null);
    if (labo) a.resultat_labo = labo;
    return S6.prelevement.proposer(D.session, a, carte);
  }
  const prelevementHtml = carte => prelevementPropose(carte) ? '<button type="button" class="s6-rep s6-prel" data-a="prelever">🧪 Prélever le lait (2 pots)<small>avant de traire et avant tout traitement</small></button>' : '';
  function finAtteinte(f) {
    D.fin = f;
    if (f.type === 'renvoi_T') { D.ecran = 'renvoiT'; sauver(); trace('en_cours'); return dessiner(); }
    if (f.type === 'carte' && D.mode === 'A') {
      const cs = (f.cartes || []).filter(code => P.cartes[code]);
      D.cartes = cs; D.suite = !!f.suite;
      if (cs.length === 1) return ouvrirCarte(cs[0]);
      if (cs.length > 1) { D.ecran = 'cartes'; sauver(); return dessiner(); }
    }
    D.ecran = 'case'; sauver(); dessiner();
  }
  /* retour arrière : case précédente (la réponse est gardée) ; les pas faits tout seuls (src auto) sont repassés ;
     une question à laquelle le robot a répondu est montrée (le moteur ne la resaute pas) */
  function reculer(jusque) {
    if (!D.session || !etapesActives().length) return quitter();
    for (let i = 0; i < 60; i++) {
      const n0 = etapesActives().length;
      try { M.revenir(); } catch (e) { console.warn('Santé v6 : moteur.revenir', e); break; }
      if (etapesActives().length >= n0) break;
      if (jusque) { if (D.session.case === jusque || !etapesActives().length) break; continue; }
      const d = (D.session.dernieres || {})[D.session.case];
      if (!(d && (d.src === SRC().AUTO || d.src === (SRC().REGLE || 'regle'))) || !etapesActives().length) break;
    }
    /* revenu au tout début (la case d'entrée passe toute seule) : on quitte vers la liste, le diagnostic reste gardé */
    if (!jusque && D.mode === 'A' && !etapesActives().length) return quitter();
    D.ecran = 'case'; D.carte = null; D.fin = M.fin(); MSG = ''; sauver(); dessiner();
  }
  function quitter() {
    if (D && D.session && !etapesActives().length && D.mode === 'A') oublier(); else sauver();   // rien de fait : rien à reprendre
    const mode = D && D.mode;
    D = null; COURANT = null;                                       // une réponse en fond (fiche de l'animal) ne le rouvre pas
    if (mode === 'T') return ctx.aller(ctx.voit && ctx.voit('troupeau') ? 'troupeau' : 'sante', {});
    return ctx.aller(ctx.voit && !ctx.voit('vaches_voir') ? 'sante' : 'vaches_voir', {});
  }

  /* ---------- ouvrir un diagnostic, une fiche T, une carte, un soin ---------- */
  function nouveauD(o) {
    D = Object.assign({v: 1, mode: 'A', numero: '', cat: '', source: 'manuel', signaleId: '', fiche: '', alerte: '', animal: null, enCours: null, session: null,
      ecran: 'case', cartes: [], carte: null, choix: {}, quartiers: null, onglons: null, reponses: {}, ordre: [], etat: {}, lus: {}, appel: null, soin: null,
      suite: false, retourA: null, debut: isoLocal()}, o);
    return D;
  }
  function demarrerA(o) {
    const cat = catDe(o.cat || '');
    let an = null;
    try { an = o.extra && typeof o.extra === 'object' && Object.keys(o.extra).length ? S6.horizon.animal(o.extra, {genere: o.genere || null, maintenant: isoLocal(), categorie: cat || undefined, source: o.source,
      traite_recente_h: reg(ctx, 'sante.v6.traite_recente_h', defV6('sante.v6.traite_recente_h'))}) : null; } catch (e) { an = null; }
    an = Object.assign(animalVide(o.numero, cat, o.source), an || {}, {numero: String(o.numero)});
    if (!an.categorie && cat) an.categorie = cat;
    nouveauD({mode: 'A', numero: String(o.numero), cat: cat || catDe(an.categorie || ''), source: o.source || 'manuel', signaleId: o.signaleId || '', animal: an,
      temps0: o.temperatures && typeof o.temperatures === 'object' ? o.temperatures : null,
      attention: (o.extra && o.extra.attention) || null});   // v0.6.1 : T° déjà prises (vache qui s'aggrave), pré-remplies
    D.session = S6.moteur.demarrer(P, {arbre: S6.C.ARBRE_ENTREE, animal: an, mode: 'A', maintenant: isoLocal(), prerempli: reg(ctx, 'sante.v6.prerempli', defV6('sante.v6.prerempli') || 'confirmer'),
      utilisateur: {prenom: U.prenom}, reglages: reglagesV6(ctx)});   // règles selon la personne (entrées « usage: regle » du paquet)
    chercherAnimal();
    avancer();
  }
  function demarrerT(fiche, alerte, retourA) {
    if (!P.arbres[fiche]) { MSG = 'Fiche ' + fiche + ' absente de l\'encyclopédie reçue.'; return accueil(); }
    nouveauD({mode: 'T', fiche, alerte: alerte || '', numero: '', retourA: retourA || null});
    D.session = S6.moteur.demarrer(P, {arbre: fiche, mode: 'T', alerte: alerte || null, maintenant: isoLocal(), utilisateur: {prenom: U.prenom}, reglages: reglagesV6(ctx)});
    avancer();
  }
  function reprendre(o) {
    D = o.D; COURANT = D; MSG = ''; CONFIRMER = '';
    if (D.mode === 'A' && !Array.isArray(D.enCours)) chercherAnimal();
    if (['carte', 'question', 'blocage'].includes(D.ecran) && D.carte) { calculer(); return dessiner(); }
    if (D.ecran === 'case' && D.session) return avancer();      // passe l'entrée et les renvois à une seule suite, comme au départ
    dessiner();
  }
  /* « Tu t'es arrêté à la case 6 (Mammite). [Reprendre] [Recommencer] » ; « Recommencer » demande une 2e touche */
  function proposerReprise(o, recommencer) {
    const d = o.D, c = d.session ? caseDe(P, d.session.case) : null, a = c ? P.arbres[arbreIdDe(P, c.id)] : null;
    const ou = d.ecran === 'fiche' ? 'à la fiche de soin' : d.carte && ['carte', 'question', 'blocage'].includes(d.ecran) ? 'à la carte ' + d.carte : 'à la case ' + (c && c.n ? c.n : '?') + (a ? ' (' + a.titre + ')' : '');
    el.innerHTML = `<div class="s6 s6-reprise">${haut(d.mode === 'T' ? 'Fiche ' + d.fiche : d.numero, 'accueil')}
      <h2 class="s6-q">${escS(d.mode === 'T' ? 'Fiche ' + d.fiche : 'Diagnostic de ' + d.numero)}</h2>
      <p class="s6-texte">Tu t'es arrêté ${escS(ou)}, ${escS(quand(new Date(o.maj).toISOString()))}.</p>
      <button type="button" class="s6-rep principal" data-a="reprendre">Reprendre</button>
      ${CONFIRMER === 'recommencer' ? '<button type="button" class="s6-rep danger" data-a="recommencer_ok">Oui, tout recommencer<small>le diagnostic en cours est effacé</small></button>'
        : '<button type="button" class="s6-rep" data-a="recommencer">Recommencer</button>'}</div>`;
    el.dataset.ecran = 'reprise';
    ACTIONS.reprendre = () => reprendre(o);
    ACTIONS.recommencer = () => { CONFIRMER = 'recommencer'; proposerReprise(o, recommencer); };
    ACTIONS.recommencer_ok = () => { CONFIRMER = ''; D = d; trace('abandonne'); oublier(d); recommencer(); };
  }
  function ouvrir(p) {
    MSG = '';
    const diag = p.diag6 || (p.diag && p.diag.numero ? {numero: p.diag.numero, cat: p.diag.cat, source: p.diag.source || 'liste', signaleId: p.diag.signaleId || ''} : null)
      || (p.nouveau && p.numero ? {numero: p.numero, cat: p.cat || '', source: 'manuel'} : null);
    if (p.diag6 || p.diag || (p.nouveau && p.numero)) { delete p.diag6; delete p.diag; delete p.nouveau; delete p.numero; }   // consommés : rouvrir Santé reprend sans recommencer
    if (diag && diag.numero) {
      const o = sessionsEnCours(ctx).find(x => x.D.mode === 'A' && String(x.D.numero) === String(diag.numero));
      if (o && COURANT && COURANT.mode === 'A' && String(COURANT.numero) === String(diag.numero)) return reprendre(o);
      if (o) return proposerReprise(o, () => demarrerA(diag));
      return demarrerA(diag);
    }
    if (p.fiche) {
      const f = p.fiche, al = p.alerte || ''; delete p.fiche; delete p.alerte;
      const o = sessionsEnCours(ctx).find(x => x.D.mode === 'T' && x.D.fiche === f);
      if (o) return proposerReprise(o, () => demarrerT(f, al));
      return demarrerT(f, al);
    }
    if (p.carte) {
      const code = p.carte, n = p.numero || ''; delete p.carte; delete p.numero;
      if (!P.cartes[code]) { MSG = 'Carte ' + code + ' absente de l\'encyclopédie reçue.'; return accueil(); }
      /* carte ouverte sans animal (« Voir la carte » de la relecture de Kevin) : si toutes les lignes de la carte visent la même
         catégorie (ex. veau), on la prend, sinon une carte de veau s'afficherait vide pour une « vache » supposée */
      const catsCarte = [...new Set((P.cartes[code].lignes || []).map(l => l.categorie).filter(c => c && c !== 'tous'))];
      const catC = catDe(p.cat || '') || (catsCarte.length === 1 ? catDe(catsCarte[0]) : '');
      delete p.cat;
      nouveauD({mode: 'A', numero: String(n), cat: catC, source: 'carte', animal: animalVide(n, catC, 'carte')});
      chercherAnimal();
      return ouvrirCarte(code);
    }
    if (p.soin6) { const id = p.soin6; delete p.soin6; return ecranSoin(id); }
    if (p.nouveau) { delete p.nouveau; return nouveauDiag(); }
    if (COURANT && sessionsEnCours(ctx).some(x => x.D.mode === COURANT.mode && x.D.numero === COURANT.numero && x.D.fiche === COURANT.fiche)) { D = COURANT; if (D.carte && ['carte', 'question', 'blocage'].includes(D.ecran)) calculer(); return dessiner(); }
    return accueil();
  }

  /* ---------- haut de chaque écran : ‹ Retour · n° · ☎ Appeler ---------- */
  function haut(titre, retour) {
    return `<div class="s6-haut"><button type="button" class="s6-retour" data-a="${retour || 'retour'}">‹ Retour</button><b class="s6-num">${escS(titre || '')}</b>
      <button type="button" class="s6-appel" data-a="appeler" aria-expanded="false">☎ Appeler</button></div>
      ${D && D.mode === 'A' && D.session && D.cat !== 'veau' && D.cat !== 'genisse' && String(D.session.case).indexOf('A-0.2/') !== 0 && caseDe(P, 'A-0.2/01')
        ? '<button type="button" class="s6-couchee" data-a="couchee">Elle est couchée</button>' : ''}
      <div class="s6-appels" hidden>${blocFormule(P)}${boutonsAppel(ctx, false)}
        <button type="button" class="btn petit" data-a="message_urgent">Message urgent à Kevin et Xavier</button><div class="s6-appels-msg"></div></div>`;
  }
  const fil = c => { const a = P.arbres[arbreIdDe(P, c.id)]; return `<p class="s6-fil">${escS(a ? a.titre : '')}${c.n ? ' · case ' + escS(c.n) : ''}</p>`; };
  const photoPlace = c => c && c.photo ? `<div class="s6-photo">${(c.photos || []).length ? c.photos.map(ph => `<img alt="" src="${escS(ph.url || ph)}">`).join('') : '📷 Photos du signe : bientôt ici'}</div>` : '';
  const msgHtml = () => MSG ? `<div class="alert w s6-msg" role="alert">${escS(MSG)}</div>` : '';
  const titreAnimal = () => D.mode === 'T' ? 'Fiche ' + D.fiche : D.numero + (D.cat ? ' · ' + (CAT_AFF[D.cat] || D.cat) : '');

  /* ---------- dessiner l'écran du dossier ---------- */
  function dessiner() {
    const t0 = T0();
    if (!D) return accueil();
    try {
      if (D.ecran === 'cartes') ecranCartes();
      else if (D.ecran === 'question') ecranQuestion();
      else if (D.ecran === 'carte') ecranCarte();
      else if (D.ecran === 'blocage') ecranBlocage();
      else if (D.ecran === 'fiche') ecranFiche();
      else if (D.ecran === 'renvoiT') ecranRenvoiT();
      else if (D.ecran === 'hypo') ecranHypo();
      else ecranCase();
    } catch (e) {
      console.warn('Santé v6 : écran', e);
      el.innerHTML = `<div class="s6">${haut(titreAnimal())}<div class="alert b">Cet écran n'a pas pu s'afficher (${escS(e.message || e)}).</div>${blocFormule(P)}${boutonsAppel(ctx, false)}
        <button type="button" class="s6-rep" data-a="accueil">Revenir à l'accueil santé</button></div>`;
    }
    el.dataset.ms = String(Math.round(T0() - t0));
    el.dataset.ecran = D ? D.ecran : '';
    try { if (typeof scrollTo === 'function') scrollTo(0, 0); } catch (e) { /* rien */ }
  }

  /* une case de l'arbre, selon son type ; les boutons viennent des options du moteur */
  function ecranCase() {
    const k = M.courant(), c = k && k.case;
    if (!c) { el.innerHTML = `<div class="s6">${haut(titreAnimal())}<div class="alert b">Case introuvable dans l'encyclopédie reçue.</div>${blocFormule(P)}${boutonsAppel(ctx, false)}</div>`; return; }
    const f = D.fin || M.fin(), opts = optionsDe(k, c), pr = k.propose && k.propose.frais !== false ? k.propose : null;
    const ind = !pr && k.propose ? {dit: (k.propose.dit || k.propose.r) + ' (donnée de plus de 24 h)'} : !pr && k.indice ? k.indice : null;
    const der = k.derniere || (D.session.dernieres || {})[c.id] || null;
    const urg = c.t === 'urgence' || c.urgent || (f && f.type === 'appel' && c.t !== 'fin');
    const rep = opts.filter(o => o.genre === 'reponse'), ouv = opts.filter(o => o.action === 'ouvrir'), mob = opts.filter(o => o.genre !== 'reponse' && o.action !== 'ouvrir');
    let corps = '';
    if (c.t === 'question' || rep.length) {
      /* les réponses écrites dans la case (le moteur les donne aussi) */
      const libs = (c.sorties || []).length ? c.sorties.map(s => s.r) : rep.map(o => o.r), vus = new Set();
      corps = (pr ? `<div class="s6-robot">🤖 Le robot dit : ${escS(pr.dit || pr.r)}</div>` : ind ? `<div class="s6-robot indice">🤖 Le robot dit : ${escS(ind.dit || '')} <small>(à vérifier sur la vache)</small></div>` : '') +
        `<div class="s6-reps">${libs.filter(r => !vus.has(r) && vus.add(r)).map(r => `<button type="button" class="s6-rep${pr && pr.r === r ? ' propose' : ''}${der && der.r === r && !(pr && pr.r === r) ? ' deja' : ''}" data-a="rep" data-r="${escS(r)}">${escS(r || 'Continuer')}${pr && pr.r === r ? ' <small>✓ proposé par le robot</small>' : der && der.r === r ? ` <small>${der.src === SRC().ROBOT ? 'réponse du robot' : 'ta réponse'}</small>` : ''}</button>`).join('')}</div>`;
    } else if ((c.mesures || []).length) {
      const mes = Object.assign({}, D.temps0 || {}, D.session.mesures || {}, (der && der.v && typeof der.v === 'object') ? der.v : {});
      corps = `<div class="s6-mesures">${c.mesures.map(m => { const d = ((S6.C && S6.C.MESURES) || {})[m] || {titre: m, unite: ''}; const v = typeof mes[m] === 'number' ? frN(mes[m]) : '';
        return `<label class="s6-mes"><span>${escS(d.titre)}</span><input type="text" inputmode="decimal" autocomplete="off" data-mes="${escS(m)}" value="${escS(v)}" placeholder="${d.unite === '°C' ? 'ex. 38,9' : ''}"><em>${escS(d.unite || '')}</em></label>`; }).join('')}</div>
        <p class="s6-aide">${c.mesures.length > 1 ? 'Les ' + c.mesures.length + ' valeurs sont obligatoires.' : 'Valeur obligatoire.'}</p>
        <button type="button" class="s6-rep principal" data-a="mesures">Continuer</button>`;
    } else {
      if (f && f.type === 'carte' && (f.cartes || []).length) {
        const cs = f.cartes.filter(code => P.cartes[code]);
        corps += D.mode === 'A' ? `<div class="s6-reps">${cs.map(code => `<button type="button" class="s6-rep principal" data-a="carte" data-c="${escS(code)}">Voir la carte ${escS(code)}<small>${escS(P.cartes[code].nom || '')}</small></button>`).join('')}</div>`
          : `<div class="alert i">Pour soigner un animal : ouvre son diagnostic depuis « Bovins à consulter ». Carte : ${escS(cs.map(x => x + ' · ' + (P.cartes[x].nom || '')).join(', '))}.</div>`;
      }
      if (urg || c.appel) corps += (c.appel === 'direct' ? blocFormule(P, 'direct') : '') + boutonsAppel(ctx, c.appel === 'direct') +
        `<button type="button" class="s6-rep" data-a="message_urgent">Message urgent à Kevin et Xavier</button><div class="s6-appels-msg"></div>`;
      corps += ouv.map(o => `<button type="button" class="s6-rep" data-a="fiche_t" data-c="${escS(o.vers)}" data-t="${escS(o.arbre || o.vers)}">Suivre la fiche ${escS(o.arbre || o.vers)}<small>${escS(libelle(c, o))}</small></button>`).join('');
      corps += boutonsSuite(c, mob);
      if (!mob.length || urg) corps += prelevementHtml();
    }
    const oh = ouEnEstHypo();
    const liens = (oh.auto ? `<button type="button" class="s6-rep" data-a="hypo_voir" data-c="${escS(oh.auto)}">Les causes possibles</button>` : '') +
      (oh.liste ? '<button type="button" class="s6-lien" data-a="hypo_autre">Je vois autre chose</button>' : '');
    el.innerHTML = `<div class="s6 s6-case s6-t-${escS(c.t)}${urg ? ' s6-urgent' : ''}">${haut(titreAnimal())}${fil(c)}${msgHtml()}
      ${liens}<div class="s6-texte">${urg ? '<span class="s6-mot">⚠ URGENT</span>' : ''}${texteHtml(c.texte)}</div>${corps}${sourcesHtml(c)}${photoPlace(c)}</div>`;
    const i1 = el.querySelector('[data-mes]'); if (i1 && !i1.value) setTimeout(() => { try { i1.focus({preventScroll: true}); } catch (e) { /* rien */ } }, 0);
  }
  /* boutons de suite : une seule → « Continuer » ; plusieurs (renvois d'abord, ordre du moteur) → une par suite ; aucune → Terminer */
  function boutonsSuite(c, mob) {
    if (!mob.length) {
      const horizon = /horizon/i.test(c.texte || '');
      return (horizon ? '<div class="alert i s6-rappel">Note-le dans Horizon.</div>' : '') +
        `<button type="button" class="s6-rep principal" data-a="terminer">${D.mode === 'T' ? 'Fiche suivie : terminer' : 'Terminer'}</button>`;
    }
    if (mob.length === 1) {
      const o = mob[0], r = o.genre === 'reprise' ? '' : o.r;
      const lib = r && !/^puis$/i.test(r) ? r : c.t === 'action' ? "C'est fait" : 'Continuer';
      return `<button type="button" class="s6-rep principal" data-a="cible" data-c="${escS(o.vers)}">${escS(lib)}${o.genre === 'reprise' ? `<small>${escS(o.titre || '')}</small>` : ''}</button>`;
    }
    return `<div class="s6-reps">${mob.map((o, i) => `<button type="button" class="s6-rep${i === 0 && c.t !== 'renvoi' ? ' principal' : ''}" data-a="cible" data-c="${escS(o.vers)}">${escS(o.genre === 'reponse' ? o.r : libelle(c, o))}${o.titre && o.titre !== libelle(c, o) && o.genre === 'renvoi' ? `<small>${escS(o.titre)}</small>` : ''}</button>`).join('')}</div>`;
  }
  /* plusieurs cartes au bout de l'arbre : laquelle ? */
  function ecranCartes() {
    el.innerHTML = `<div class="s6">${haut(titreAnimal())}<h2 class="s6-q">Quelle carte de soin ?</h2>
      <div class="s6-reps">${D.cartes.map(code => `<button type="button" class="s6-rep" data-a="carte" data-c="${escS(code)}">${escS(code)} · ${escS(P.cartes[code].nom || '')}</button>`).join('')}</div></div>`;
  }
  /* renvoi vers une fiche du troupeau pendant le diagnostic d'un animal (« Et chaque animal malade : case 5 ») */
  function ecranRenvoiT() {
    const k = M.courant(), c = (k && k.case) || {texte: ''}, opts = c.id ? optionsDe(k, c) : [];
    const ouv = opts.filter(o => o.action === 'ouvrir'), mob = opts.filter(o => o.action !== 'ouvrir' && o.genre !== 'reponse');
    /* deux sortes de suites : la suite du diagnostic de l'animal (bouton principal, en premier) et le renvoi « si plusieurs
       animaux sont touchés » (bouton simple, avec son vrai titre) : jamais deux boutons au même texte */
    const cible = o => caseDe(P, o.cas || o.vers) || {};
    const suites = mob.filter(o => cible(o).t !== 'renvoi'), groupes = mob.filter(o => cible(o).t === 'renvoi');
    const titreDe = o => String(o.titre || cible(o).texte || '').split('\n')[0];
    el.innerHTML = `<div class="s6">${haut(titreAnimal())}${c.id ? fil(c) : ''}${suites.length ? '' : '<h2 class="s6-q">Problème de groupe : une fiche du troupeau</h2>'}
      <div class="s6-texte">${texteHtml(c.texte)}</div>
      <div class="s6-reps">${suites.map(o => `<button type="button" class="s6-rep principal" data-a="cible" data-c="${escS(o.vers)}">${escS(o.r && !/^puis$/i.test(o.r) ? majuscule(o.r) : 'Continuer le diagnostic de ' + D.numero)}<small>${escS(cible(o).n ? 'case ' + cible(o).n : o.titre || '')}</small></button>`).join('')}
      ${ouv.map(o => `<button type="button" class="s6-rep" data-a="fiche_t" data-c="${escS(o.vers)}" data-t="${escS(o.arbre || o.vers)}">Suivre la fiche ${escS(o.arbre || o.vers)}<small>${escS(libelle(c, o))}</small></button>`).join('')}
      ${groupes.map(o => `<button type="button" class="s6-rep${suites.length ? '' : ' principal'}" data-a="cible" data-c="${escS(o.vers)}">${escS(titreDe(o) || 'Plusieurs animaux touchés')}<small>problème de groupe : voir la fiche du troupeau</small></button>`).join('')}</div></div>`;
  }

  /* =================== la carte de soin =================== */
  function ouvrirCarte(code) {
    /* les réponses de sécurité valent pour CE soin (une nouvelle carte les redemande) ; le poids donné reste */
    const garde = {}; ['animal.poids_kg', 'animal.poids_source'].forEach(f => { if (D.reponses && D.reponses[f] !== undefined) garde[f] = D.reponses[f]; });
    D.passe = []; D.force = {}; D.peremption = null;
    (D.etatQ || []).forEach(k => { delete D.etat[k]; }); D.etatQ = [];   // réponses « état » d'une carte : redemandées à la suivante
    D.carte = code; D.choix = {}; D.lus = {}; D.ecran = 'carte'; D.reponses = Object.assign(garde, D.session && S6.moteur.faits ? S6.moteur.faits(P, D.session) : {}); D.voies = {}; D.exclues = []; D.ordre = Object.keys(garde).filter(f => f === 'animal.poids_kg'); D.appel = null; D.onglons = null;
    D.quartiers = null; D.quartiersRobot = false;
    const qa = D.animal && (D.animal.quartiers_alerte || (D.animal.quartier_alerte ? [D.animal.quartier_alerte] : []));
    if (qa && qa.length && qa.every(q => QUARTIERS[q])) { D.quartiers = qa.slice(); D.quartiersRobot = true; }
    calculer(); sauver(); dessiner();
    if (carteV7()) stockRelire(ctx).then(surStock);
  }
  /* carte « v7 » : elle a des besoins (un seul produit par besoin, choisi par le noyau) */
  const carteV7 = c => { const x = c || (D && P.cartes[D.carte]); return !!(x && S6.choix && Array.isArray(x.besoins) && x.besoins.length); };
  /* ce qui est proposé : pour savoir si le stock arrivé en fond a changé le produit */
  const signeChoix = () => PR && PR.choix_v7 ? PR.choix_v7.besoins.map(b => b.id + ':' + b.etat + ':' + (b.retenu || '')).join('|') + '|' + PR.choix_v7.lignes.join() : '';
  function surStock() {
    if (!actif() || !D || !D.carte || el.dataset.ecran === 'peremption' || !carteV7() || !['carte', 'question', 'blocage'].includes(D.ecran) || !el.querySelector('.s6')) return;
    const avant = signeChoix(), vu = D.ecran + '|' + QS.map(q => q.fait).join() + '|' + !!el.querySelector('.s6-stock');
    calculer();
    const change = signeChoix() !== avant;
    if (!change && vu === D.ecran + '|' + QS.map(q => q.fait).join() + '|' + !!stockHeure(ctx)) return;   // rien ne change : rien ne bouge
    if (change && avant) MSG = "Le stock vient d'être mis à jour : le produit a changé.";
    sauver(); dessiner();
  }
  /* prescription + questions de sécurité + verdict : tout sur le téléphone, instantané */
  let PR = null, VD = null, QS = [];
  function prescrire(lignes) {
    const opts = {choix: D.choix || {}, debut: isoLocal()};
    if (D.quartiers) opts.quartiers = D.quartiers;
    if (D.onglons) opts.onglons = D.onglons;
    if (carteV7()) {                                   // le noyau choisit ; « lignes » ne peut qu'en enlever
      Object.assign(opts, {stock: stockLire(ctx), passe: D.passe || [], force: D.force || {}, exclues: D.exclues || []});
      if (lignes) opts.lignes = lignes;
      return voiesChoisies(S6.doses.prescrire(P, D.carte, contexte(), opts));
    }
    let pr = S6.doses.prescrire(P, D.carte, contexte(), opts);
    /* lignes écartées à la main (« garder celle qui correspond ») : prescription refaite sur les lignes gardées */
    const ex = D.exclues || [];
    if (lignes || ex.length) {
      const garde = (lignes || (pr.lignes || []).filter(l => l.etat !== 'hors_condition').map(l => l.ligne)).filter(id => !ex.includes(id));
      if (garde.length) pr = S6.doses.prescrire(P, D.carte, contexte(), Object.assign({}, opts, {lignes: garde}));
    }
    return voiesChoisies(pr);
  }
  function voiesChoisies(pr) {
    /* voie choisie par le salarié (« IM ou SC ») : lue par S6.controles */
    (pr.lignes || []).forEach(l => { const v = D.voies && D.voies[l.ligne]; if (v && (U.direction || voiesDe(l).includes(v))) l.voie_choisie = v; });
    return pr;
  }
  /* plafond (S-10) : la dose ramenée est mise sur la ligne, puis les contrôles sont refaits (lot 3) */
  function ajuster(ctxS) {
    const aj = (VD && VD.ajuste) || [];
    if (!aj.length) return;
    aj.forEach(a => {
      const l = (PR.lignes || []).find(x => x.ligne === a.ligne); if (!l || numS(a.dose_ml) === null) return;
      l.dose_ml = a.dose_ml; l.dose_ml_max = null; l.quantite = a.dose_ml; l.dose_texte = frN(a.dose_ml) + ' mL'; l.ajuste = a.raison || '';
      if (S6.doses.points && l.points && l.points.max_ml) l.points = S6.doses.points(a.dose_ml, l.points.max_ml);
    });
    try { const v2 = S6.controles.evaluer(P, PR, ctxS); v2.ajuste_fait = aj; VD = v2; } catch (e) { /* garde le verdict */ }
  }
  function calculer() {
    const ctxS = contexte();
    PR = prescrire();
    QS = [];
    const deja = f => D.reponses && Object.prototype.hasOwnProperty.call(D.reponses, f) && D.reponses[f] !== null && D.reponses[f] !== undefined;
    const ajoute = q => { if (q && q.fait && !deja(q.fait) && !QS.some(x => x.fait === q.fait)) QS.push(q); };
    const retenues = (PR.lignes || []).filter(l => l.etat !== 'hors_condition');
    const poidsQ = q => q.fait === 'animal.poids_kg' ? Object.assign({}, q, {type: 'poids', question: 'Poids de ' + D.numero + ' ?'}) : q;
    ((PR.choix_v7 && PR.choix_v7.questions) || []).forEach(q => ajoute(poidsQ(q)));   // v7 : d'abord ce qui décide du produit
    if ((PR.manque || []).includes('poids')) ajoute({fait: 'animal.poids_kg', type: 'poids', question: 'Poids de ' + D.numero + ' ?'});
    if (retenues.some(l => l.par === 'quartier' && !ligneSource(l).quartiers_tous && (l.nb_unites === null || l.nb_unites === undefined)) && !D.quartiers) QS.push({fait: '_quartiers', type: 'quartiers', question: 'Quel quartier est atteint ?'});
    if (retenues.some(l => l.par === 'onglon' && (l.nb_unites === null || l.nb_unites === undefined)) && !D.onglons) QS.push({fait: '_onglons', type: 'nombre', unite: 'onglons', question: "Combien d'onglons à soigner ?"});
    let qn = [];
    try { qn = S6.controles.questions ? S6.controles.questions(P, PR, ctxS) || [] : []; } catch (e) { console.warn('Santé v6 : controles.questions', e); }
    qn.forEach(q => ajoute(q.fait === 'animal.poids_kg' ? Object.assign({}, q, {type: 'poids', question: 'Poids de ' + D.numero + ' ?'}) : Object.assign({}, questionDe(q.fait), q)));
    (PR.manque || []).filter(f => f !== 'poids').forEach(f => ajoute(questionDe(f)));
    VD = null;
    if (!QS.length) {
      try { VD = S6.controles.evaluer(P, PR, ctxS); ajuster(ctxS); } catch (e) { console.warn('Santé v6 : controles.evaluer', e); VD = {ok: false, bloquants: [{regle: '', message: "Les contrôles de sécurité n'ont pas pu se faire.", appel: 'formule'}], avertissements: [], rappels: [], ajuste: [], a_demander: []}; }
      (VD.a_demander || []).forEach(f => ajoute(questionDe(f)));
    }
    if (QS.length) D.ecran = 'question';
    else if (autres().length) D.ecran = 'blocage';
    else D.ecran = 'carte';
  }
  /* bloquants : un GESTE RÉSERVÉ sur une ligne (règle de type « reserve », ou « qui ») retire cette ligne au salarié et laisse
     le reste de la carte se faire ; les autres (interdits, associations, ordonnance, fenêtre…) bloquent la carte */
  const regleDe = b => (P.regles || []).find(r => r.id === (b.regle_id || b.regle)) || null;
  const estReserveB = b => !!b && !!b.ligne && (['QUI', 'A_COMPLETER'].includes(b.regle_id || b.regle) || (regleDe(b) || {}).type === 'reserve');
  const actifs = () => ((VD && VD.bloquants) || []).filter(b => !(b.levee === 'direction' && U.direction));
  const lignesRetenues = () => ((PR && PR.lignes) || []).filter(l => l.etat !== 'hors_condition');
  const reserveDe = ligne => actifs().find(b => estReserveB(b) && b.ligne === ligne) || null;
  const estReservee = l => (l.etat === 'reserve' && !U.direction) || !!reserveDe(l.ligne);
  const faisables = () => lignesRetenues().filter(l => !estReservee(l) && ['ok', 'texte', 'reserve', 'a_completer'].includes(l.etat) && !(l.etat === 'a_completer' && !U.direction));
  /* v7 : « appeler » (V7_APPEL) se montre sur la carte elle-même, besoin par besoin, pas sur l'écran rouge */
  const autres = () => actifs().filter(b => !estReserveB(b) && !(PR && PR.choix_v7 && (b.regle_id || b.regle) === 'V7_APPEL'));
  function questionDe(f) {
    const cq = S6.controles && S6.controles.QUESTIONS && S6.controles.QUESTIONS[f];
    const q = QUESTIONS_FAITS[f] || (cq ? {q: cq.question, type: cq.type, unite: cq.unite, options: cq.options} : null);
    if (q) return {fait: f, question: q.q, type: q.type, unite: q.unite, options: q.options};
    let type = 'oui_non';
    (((P.cartes[D.carte] || {}).lignes) || []).forEach(l => ((l.condition && l.condition.si) || []).forEach(c => { if (c.fait === f && typeof c.valeur === 'number') type = 'nombre'; }));
    const cond = (((P.cartes[D.carte] || {}).lignes) || []).map(l => l.condition).find(c => c && (c.si || []).some(x => x.fait === f));
    return {fait: f, question: cond && cond.texte ? '« ' + majuscule(cond.texte) + ' » : c\'est le cas ?' : 'Réponds pour continuer.', type};
  }

  /* une question de sécurité par écran */
  function ecranQuestion() {
    const q = QS[0];
    if (!q) { calculer(); if (D.ecran !== 'question') return dessiner(); return; }
    const carte = P.cartes[D.carte] || {};
    let corps = '';
    const pv = q.propose ? q.propose.v : undefined;
    const pr = q.propose && q.type !== 'poids' ? `<div class="s6-robot">🤖 ${escS(majuscule(q.propose.dit || ''))}${q.propose.dit ? '' : ''} <small>à confirmer</small></div>` : '';
    if (q.type === 'poids') {
      const ph = q.propose && numS(q.propose.v);
      corps = `${ph ? `<button type="button" class="s6-rep propose" data-a="poids_vite" data-v="${ph}">${escS(frN(ph))} kg<small>🤖 ${escS(q.propose.dit || '')}</small></button>` : ''}
        <label class="s6-mes"><span>Poids</span><input type="text" inputmode="decimal" autocomplete="off" data-q="poids" placeholder="ex. 650"><em>kg</em></label>
        <div class="s6-reps deux"><button type="button" class="s6-rep${ph ? '' : ' principal'}" data-a="poids" data-s="estime">Estimé</button><button type="button" class="s6-rep" data-a="poids" data-s="pese">Pesé</button></div>
        <p class="s6-aide">La dose se calcule au poids. Le poids et sa source sont notés sur la fiche de soin.</p>`;
    } else if (q.type === 'quartiers') {
      corps = `<div class="s6-quartiers">${['AVG', 'AVD', 'ARG', 'ARD'].map(x => `<button type="button" class="s6-rep" data-a="quartier" data-v="${x}" aria-pressed="false">${escS(majuscule(QUARTIERS[x]))}</button>`).join('')}</div>
        <button type="button" class="s6-rep principal" data-a="quartiers_ok">Continuer</button>`;
    } else if (q.type === 'nombre') {
      corps = `${pr}${pv !== undefined && numS(pv) !== null ? `<button type="button" class="s6-rep propose" data-a="q_vite" data-v="${escS(String(pv))}">${escS(frN(pv))} ${escS(q.unite || '')}<small>✓ proposé</small></button>` : ''}
        <label class="s6-mes"><span>${escS(majuscule(q.unite || 'nombre'))}</span><input type="text" inputmode="decimal" autocomplete="off" data-q="nombre"></label>
        <button type="button" class="s6-rep principal" data-a="q_nombre">Continuer</button>`;
    } else if (q.type === 'choix' && (q.options || []).length) {
      corps = `${pr}<div class="s6-reps">${q.options.map(o => { const v = typeof o === 'object' ? o.v : o, t = typeof o === 'object' ? o.texte || o.t || o.v : o; return `<button type="button" class="s6-rep${pv === v ? ' propose' : ''}" data-a="q_choix" data-v="${escS(JSON.stringify(v))}">${escS(t)}</button>`; }).join('')}</div>`;
    } else {
      corps = `${pr}<div class="s6-reps deux"><button type="button" class="s6-rep${pv === true ? ' propose' : ''}" data-a="q_oui">Oui${pv === true ? ' <small>✓ proposé</small>' : ''}</button><button type="button" class="s6-rep${pv === false ? ' propose' : ''}" data-a="q_non">Non${pv === false ? ' <small>✓ proposé</small>' : ''}</button></div>`;
    }
    el.innerHTML = `<div class="s6 s6-securite">${haut(titreAnimal())}<p class="s6-fil">Avant de traiter · ${escS(D.carte)} · ${escS(carte.nom || '')}</p>${msgHtml()}
      <h2 class="s6-q">${escS(q.question)}</h2>${corps}${q.regle && /^S-/.test(q.regle) ? `<p class="s6-aide">Contrôle de sécurité ${escS(q.regle)}</p>` : ''}</div>`;
    const i1 = el.querySelector('input[data-q]'); if (i1 && !(q.type === 'poids' && q.propose)) setTimeout(() => { try { i1.focus({preventScroll: true}); } catch (e) { /* rien */ } }, 0);
  }
  function repondreQuestion(fait, v) {
    if (fait === '_onglons') { D.onglons = v; D.ordre.push('_onglons'); }
    else { D.reponses[fait] = v; D.ordre.push(fait); if (fait.startsWith('etat.')) { D.etat[fait.slice(5)] = v; D.etatQ = (D.etatQ || []).concat(fait.slice(5)); } }
    MSG = ''; calculer(); sauver(); dessiner();
  }
  /* retour arrière dans la partie « carte » : la dernière réponse de sécurité, sinon l'arbre */
  function reculerCarte() {
    MSG = '';
    if (el.dataset.ecran === 'peremption') { D.peremption = null; sauver(); return dessiner(); }   // de l'écran « date » à la carte
    if (D.ordre && D.ordre.length) {
      const f = D.ordre.pop();
      if (f === '_passe') (D.passe || []).pop();                              // « Pas trouvé » défait
      else if (String(f).startsWith('_force:')) { const [, b, avant] = f.split(':'); if (avant) D.force[b] = avant.replace(/~/g, ':'); else delete D.force[b]; }
      else if (f === '_quartiers') { D.quartiers = null; D.quartiersRobot = false; }
      else if (f === '_onglons') D.onglons = null;
      else { delete D.reponses[f]; if (f.startsWith('etat.')) delete D.etat[f.slice(5)]; if (f === 'animal.poids_kg') delete D.reponses['animal.poids_source']; }
      calculer(); sauver(); return dessiner();
    }
    D.carte = null; D.choix = {}; D.lus = {}; D.quartiers = null; D.quartiersRobot = false; D.onglons = null;
    if (D.source === 'carte' || !D.session) return quitter();
    return reculer();
  }

  /* ---------- la carte elle-même ---------- */
  const ajusteDe = ligne => { const l = ((PR && PR.lignes) || []).find(x => x.ligne === ligne); return l && l.ajuste ? {dose_ml: l.dose_ml, raison: l.ajuste} : null; };
  /* carte incomplète : jamais « aucun délai » ni « pas de lait jeté », la ligne à compléter peut en avoir un */
  const delaiInconnu = (f, carte) => (!f || (!U.direction && f.type === 'a_completer' && !f.au_moins) || (f.type !== 'interdit' && f.type !== 'a_completer' && (!f.prevue && !f.au_moins && !f.h))) && carteIncomplete(carte)
    ? 'Délai : carte incomplète, demande ' + (U.direction ? 'au vétérinaire' : 'à Xavier') + '.' : '';
  function finTexte(f, sorte) {
    if (f && f.attend === 'velage') return `<b>la date sera calculée au vrai vêlage.</b><small>${escS(sansChiffres(P.cartes[D.carte], f.texte))}</small>`;
    const inconnu = delaiInconnu(f, P.cartes[D.carte]);
    if (inconnu) return `<b class="s6-acomp">${inconnu}</b>`;
    if (!f) return `<b>${sorte === 'lait' ? 'pas de lait jeté' : 'aucun délai'}</b>`;
    if (f.type === 'interdit') return `<b class="s6-jamais">jamais (${sorte === 'lait' ? 'lait interdit' : 'interdit'})</b>`;
    if (f.type === 'a_completer') return `<b class="s6-acomp">[À COMPLÉTER]</b><small>${escS(f.texte || '')}</small>`;
    return `<b>${escS(f.texte || quand(f.prevue, false))}</b>${f.cite && sansChiffres(P.cartes[D.carte], f.cite) ? `<small>${escS(sansChiffres(P.cartes[D.carte], f.cite))}</small>` : ''}`;
  }
  /* carte incomplète → la phrase à montrer à la place de son texte brut (dose, rythme, délais) ; '' si elle est complète */
  /* carte v7 : jugée sur les lignes retenues (défaut A5) */
  const idsDe = c => { if (!carteV7(c)) return undefined; const pr = PR && PR.carte === c.code ? PR : ((soinsLocaux().find(s => D && s.id === D.soin) || {}).prescription); return (pr && pr.choix_v7 && pr.choix_v7.lignes) || []; };
  const carteIncomplete = c => S6.paquet.incomplete(c, U.direction, idsDe(c));
  const sansChiffres = (c, t) => carteIncomplete(c) ? S6.paquet.sansChiffres(t) : String(t || '');
  const ligneSource = l => (((P.cartes[D.carte] || {}).lignes) || []).find(x => x.id === l.ligne) || {};
  /* voies d'une ligne : « IM ou SC ». Salarié : celles que S6.doses lui permet, jamais la veine, quel que soit le paquet
     (décision de Kevin) ; aucune autre voie → liste vide : S6.doses a mis la ligne en « réservé », pas de choix à l'écran */
  function voiesDe(l) {
    const src = ligneSource(l), toutes = Array.isArray(src.voies) && src.voies.length ? src.voies : [l.voie];
    return (U.direction ? toutes : l.voies_permises || toutes).filter(v => v && v !== 'autre' && (U.direction || !voieFermee(v)));
  }
  /* texte de la carte qui cite la veine, montré à un salarié : le texte reste celui de la carte, l'interdit est écrit dessous */
  const noteVeine = t => !U.direction && estVeine(t) ? `<div class="s6-pts s6-acomp">${PAS_VEINE}.</div>` : '';
  function texteReserve(l) {
    const b = reserveDe(l.ligne), vs = (l.voies || []).length ? l.voies : [l.voie], qui = l.qui || [];
    if (!U.direction && qui.includes('salarie_forme') && vs.some(estVeine) && !voiesDe(l).length) return PAS_VEINE + '.';
    if (!U.direction && qui.includes('salarie_forme') && vs.some(v => v && v !== 'autre' && voieFermee(v)) && !voiesDe(l).length) return VOIE_INCONNUE;
    if (vs.length === 1 && vs[0] === 'IV' && qui.includes('veterinaire') && !qui.includes('direction')) return 'En veine : seulement le vétérinaire.';
    if (b && b.message) return b.message;
    return majuscule(String(l.raison || l.dose_texte || 'réservé à Kevin ou Xavier').replace(/^réservé/i, 'Réservé')) + (/[.!]$/.test(l.raison || '') ? '' : '.');
  }
  /* ligne « à compléter » : une seule mention (« À compléter : … » dans la dose), donc pas de « [À COMPLÉTER] » répété dans le titre */
  const nomAffiche = l => l.etat === 'a_completer' ? (String(l.produit_nom || '').replace(/^\s*\[À COMPLÉTER\]\s*/i, '') || 'Traitement') : (l.produit_nom || '');
  /* ligne « à compléter » de la vache pleine : l'interdit de la carte (lu dans le texte « interdits ») en une ligne rouge, sans déplier */
  function interditPleine(l) {
    if (l.etat !== 'a_completer') return '';
    const src = ligneSource(l), pleine = ((src.condition && src.condition.si) || []).some(c => c.fait === 'animal.gestante' && c.valeur === true);
    if (!pleine) return '';
    const seg = String(S6.paquet.phrases(P.cartes[D.carte], U.direction, idsDe(P.cartes[D.carte])).interdits || '').split(/\s*;\s*/).find(x => /interdit/i.test(x) && /(pleine|gestante)/i.test(x));
    if (!seg || S6.paquet.chiffree(seg.replace(/\s*[:(].*$/, ''))) return '';
    return `<div class="s6-interdit-court">⛔ ${escS(seg.replace(/\s*[:(].*$/, '').replace(/\s+$/, ''))}.</div>`;
  }
  function blocLigne(l, i) {
    const aj = ajusteDe(l.ligne), reserve = estReservee(l), src = ligneSource(l), sansVoie = !U.direction && l.etat === 'a_completer';   // salarié, ligne incomplète : ni voie, ni condition
    let dose = '';
    if (l.etat === 'a_completer') dose = `<div class="s6-dose s6-acomp">À compléter : ${escS(formule(P))}.</div>${U.direction ? '<div class="s6-pts">Dose pas encore écrite dans l\'appli : note la quantité donnée.</div>' : ''}`;
    else if (reserve) dose = `<div class="s6-dose s6-reserve">${escS(texteReserve(l))}</div><div class="s6-pts">${escS(majuscule(formule(P)))}.</div>`;
    else if (l.etat === 'texte') dose = `<div class="s6-dose-texte">${escS(l.dose_texte || l.texte_source)}</div><div class="s6-pts">Dose écrite dans la carte (pas de calcul).</div>${noteVeine(l.dose_texte || l.texte_source)}`;
    else dose = `<div class="s6-dose${doseAffichee(l, aj ? aj.dose_ml : undefined).length > 22 ? ' long' : ''}">${escS(doseAffichee(l, aj ? aj.dose_ml : undefined))}${l.etat === 'reserve' ? ' <small>geste réservé : toi</small>' : ''}</div>
      ${aj ? `<div class="s6-pts s6-ajuste">${escS(aj.raison || '')}</div>` : ''}${l.par === 'quartier' && D.quartiers && !src.quartiers_tous ? `<div class="s6-pts">Quartier : ${escS(D.quartiers.map(q => QUARTIERS[q] || q).join(', '))}${D.quartiersRobot ? ' (robot)' : ''} <button type="button" class="s6-lien" data-a="changer_quartier">changer</button></div>` : ''}${l.points && l.points.texte ? `<div class="s6-pts">${escS(l.points.texte)}${l.points_max && l.points_max.texte && l.points_max.texte !== l.points.texte ? ' · au plus haut : ' + escS(l.points_max.texte) : ''}</div>` : ''}`;
    const adm = l.administrations || [], suivantes = adm.slice(1).filter(a => a.prevu).slice(0, 3).map(a => quand(a.prevu));
    return `<div class="s6-l s6-l-${escS(l.etat)}${reserve ? ' s6-l-reservee' : ''}" data-ligne="${escS(l.ligne)}">
      <div class="s6-l-h"><b>${RONDS[i] || (i + 1) + '.'} ${escS(nomAffiche(l))}</b><span class="s6-voie">${escS(sansVoie ? '' : voiesDe(l).map(voieTxt).join(' ou '))}</span></div>
      ${dose}${!reserve && !sansVoie && voiesDe(l).length > 1 ? `<div class="s6-voies">${voiesDe(l).map(v => `<button type="button" class="s6-chip" data-a="voie" data-l="${escS(l.ligne)}" data-v="${escS(v)}" aria-pressed="${(D.voies || {})[l.ligne] === v}">${escS(v)}</button>`).join('')}</div>` : ''}
      ${interditPleine(l)}
      ${reserve || l.etat === 'a_completer' ? '' : `<div class="s6-quand">${escS(l.rythme_texte || '')}${suivantes.length ? ' · puis ' + escS(suivantes.join(', ')) : ''}${l.choix === 2 ? ' · 2e choix' : ''}</div>`}
      ${l.condition && !sansVoie ? `<div class="s6-cond">si : ${escS(l.condition)}</div>` : ''}
      ${U.direction && src.source_dose ? `<div class="s6-src">dose prise dans la ${escS(src.source_dose)}${(src.pages_pdf || []).length ? ' (p. ' + escS(src.pages_pdf.join(', ')) + ')' : ''}</div>` : ''}</div>`;
  }
  /* ce que le robot a répondu à la place du salarié (G1) : une touche pour y revenir */
  function robotHtml() {
    const l = typeof S6.moteur.robot === 'function' ? S6.moteur.robot(D.session) : etapesActives().filter(e => e.src === SRC().ROBOT);
    if (!D.session || !l.length) return '';
    return `<details class="s6-robot-rep"><summary>🤖 Le robot a répondu à ${l.length} question${l.length > 1 ? 's' : ''}</summary>${l.map(e => { const c = caseDe(P, e.case);
      return `<div class="s6-robot-l"><span>${escS(String((c && c.texte) || '').split('\n')[0])} → <b>${escS(e.r)}</b>${e.dit ? `<small>${escS(e.dit)}</small>` : ''}</span><button type="button" class="btn petit" data-a="revoir_robot" data-c="${escS(e.case)}">Revoir</button></div>`; }).join('')}</details>`;
  }
  const avertsCarte = () => [].concat(((VD && VD.avertissements) || []).map(a => ({id: 'a:' + (a.regle || '') + ':' + (a.ligne || '') + ':' + a.message, t: a.message})),
    ((PR.avertissements || []).filter(a => a.type === 'poids' || a.type === 'plafond' || /^lignes_/.test(a.type || ''))).map(a => ({id: 'p:' + a.texte, t: majuscule(a.texte), lignes: /^lignes_/.test(a.type || '') ? a.lignes || [] : null})));
  const avertHtml = (a, ls) => (a.lignes || []).length > 1 ? `<div class="s6-avert col"><span>⚠ ${escS(a.t)}</span>${a.lignes.map(id => { const x = ls.find(y => y.ligne === id) || {}; return `<button type="button" class="btn petit" data-a="garder" data-c="${escS(a.lignes.join('|'))}" data-g="${escS(id)}">Garder : ${escS(x.condition || (x.produit_nom || id) + (x.etat === 'a_completer' && !U.direction ? ' (ligne incomplète)' : ''))}</button>`; }).join('')}</div>`
    : `<div class="s6-avert${D.lus[a.id] ? ' lu' : ''}"><span>⚠ ${escS(a.t)}</span>${D.lus[a.id] ? '<small>lu</small>' : `<button type="button" class="btn petit" data-a="lu" data-c="${escS(a.id)}">J'ai lu</button>`}</div>`;

  /* ---------- la carte v7 : UN produit par besoin, avec la raison ; tout vient du Resultat du noyau ---------- */
  const choixDe = id => { for (const b of ((P.cartes[D.carte] || {}).besoins) || []) { const c = (b.choix || []).find(x => x.id === id); if (c) return c; } return null; };
  const texteDe = v => !v ? '' : typeof v === 'string' ? v : v === true ? '' : v.texte || Object.keys(v).map(k => v[k]).filter(x => typeof x === 'string').join(' · ');
  /* pourquoi un produit n'est pas proposé, en mots simples */
  function raisonEcart(e) {
    if (e.code === 'zero') return 'à zéro';
    if (e.code === 'perime') { const x = (((stockLire(ctx) || {}).produits || {})[e.produit] || {}).perime_le; return 'périmé' + (x && x < aujourdhuiJour() ? ' le ' + jourFr(x) : ''); }
    const court = {pas_trouve: 'pas trouvé dans l\'armoire', introuvable: 'noté introuvable', ouvert_vieux: 'flacon ouvert depuis trop longtemps', incomplet: 'pas de dose écrite', sans_dose: 'pas de dose écrite : appeler'}[e.code];
    if (court) return court;
    return sansChiffres(P.cartes[D.carte], e.raison) || 'ne convient pas';
  }
  function ecartesHtml(b) {
    const vus = new Set([b.produit_nom]), l = (b.ecartes || []).filter(e => e.produit_nom && !vus.has(e.produit_nom) && vus.add(e.produit_nom));
    return l.length ? `<details class="s6-ecartes"><summary>Pourquoi pas un autre ?</summary>${l.map(e => `<p><b>${escS(e.produit_nom)}</b> : ${escS(raisonEcart(e))}</p>`).join('')}</details>` : '';
  }
  const appelBox = (titre, texte, cite, extra) => `<div class="s6-appeler"><b class="s6-appeler-t">${escS(titre)}</b><p>${escS(texte || majuscule(formule(P)) + '.')}</p>${(cite || []).map(x => `<p class="s6-cite">${escS(x)}</p>`).join('')}${boutonsAppel(ctx, false)}${extra || ''}</div>`;
  /* lignes montrées d'un besoin (ou hors besoin), numérotées à la suite */
  function lignesHtml(ls, ids, num) { return ls.filter(l => ids.includes(l.ligne)).map(l => blocLigne(l, num.n++)).join(''); }
  function blocBesoin(b, ls, num) {
    const titre = b.titre ? `<h3 class="s6-besoin-t">${escS(b.titre)}</h3>` : '';
    let corps = '';
    if (b.etat === 'retenu') {
      const ch = choixDe(b.retenu) || {};
      const notes = U.direction ? [ch.decision_kevin, ch.note_direction].concat(...b.lignes.map(id => { const x = ligneSource({ligne: id}); return [x.mention, x.note_dose, x.exception_s03]; })).map(texteDe).filter(Boolean) : [];
      corps = lignesHtml(ls, b.lignes, num) +
        (b.pourquoi ? `<p class="s6-pourquoi-p">${escS(sansChiffres(P.cartes[D.carte], b.pourquoi))}</p>` : '') +
        (b.alertes || []).map(a => `<div class="${a.niveau === 'orange' ? 's6-avert' : 's6-info'}" data-alerte="${escS(a.code)}"><span>${a.niveau === 'orange' ? '⚠ ' : ''}${escS(a.texte)}</span></div>`).join('') +
        [...new Set(notes)].map(t => `<div class="s6-src">${escS(t)}</div>`).join('') +
        `<button type="button" class="s6-rep s6-manque" data-a="pas_trouve" data-p="${escS(b.produit)}">Pas trouvé dans l'armoire</button>` +
        ((b.autres || []).length ? `<details class="s6-autres"><summary>Choisir un autre</summary>${b.autres.map(x => `<button type="button" class="s6-rep" data-a="forcer" data-b="${escS(b.id)}" data-c="${escS(x.choix)}">${escS(x.produit_nom)}<small>${escS(sansChiffres(P.cartes[D.carte], x.texte))}</small></button>`).join('')}</details>` : '');
    } else if (b.etat === 'appeler') {
      corps = appelBox('APPELER', b.appel && b.appel.texte, b.appel && b.appel.cite);
    } else if (b.etat === 'appeler_avant') {
      corps = appelBox("D'abord, appeler", b.appel && b.appel.texte, [], '<button type="button" class="s6-rep" data-a="pas_disponibles">Ils ne sont pas disponibles</button>');
    } else if (b.etat === 'sans') {
      if (!b.pourquoi) return '';
      corps = `<p class="s6-info">${escS(sansChiffres(P.cartes[D.carte], b.pourquoi))}</p>`;
    } else if (b.etat === 'attente') {
      corps = '<p class="s6-info">Après l\'antibiotique.</p>';
    } else corps = '<p class="s6-info">Réponds d\'abord à la question.</p>';
    return `<section class="s6-besoin" data-besoin="${escS(b.id)}" data-etat="${escS(b.etat)}">${titre}${corps}${ecartesHtml(b)}</section>`;
  }
  function ecranCarte7() {
    const carte = P.cartes[D.carte] || {}, R = PR.choix_v7 || {besoins: [], lignes: [], sans_dose: []}, ls = lignesRetenues(), fs = faisables(), res = ls.filter(estReservee);
    const appelSeul = carte.statut === 'appel_seul';
    const avert = avertsCarte(), nonLus = avert.filter(a => !D.lus[a.id]);
    const peutValider = !autres().length && (appelSeul || fs.length) && !nonLus.length;
    const incomplete = carteIncomplete(carte), {consignes, interdits, retirees} = S6.paquet.phrases(carte, U.direction, idsDe(carte));
    const poids = PR.poids_kg ? frN(PR.poids_kg) + ' kg (' + ({horizon: 'Horizon', pese: 'pesé', estime: 'estimé'}[PR.poids_source] || 'source inconnue') + ')' : '';
    /* le texte commun de la carte porte les signes « appeler tout de suite » : visible, sans la phrase « Voir la ligne… » */
    const dc = String((carte.texte || {}).dose_et_consigne || '');
    const signes = /voir la ligne du produit choisi/i.test(dc) ? sansChiffres(carte, dc.replace(/[^.!?\n]*voir la ligne du produit choisi[^.!?\n]*[.!?]?/i, '').trim()) : '';
    const num = {n: 0}, horsIds = R.lignes.filter(id => !R.besoins.some(b => b.lignes.includes(id)));
    const hors = lignesHtml(ls, horsIds, num);
    const bloque = R.bloque && !U.direction;
    const ordre = bloque ? R.besoins.filter(b => b.id === R.bloque.besoin).concat(R.besoins.filter(b => b.id !== R.bloque.besoin)) : R.besoins;
    const besoins = ordre.map(b => blocBesoin(b, ls, num)).join('');
    const heure = stockHeure(ctx), sansDose = (R.sans_dose || []).map(x => x.produit_nom).filter(Boolean);
    el.innerHTML = `<div class="s6 s6-carte s6-v7">${haut(titreAnimal())}${msgHtml()}
      <h2 class="s6-carte-t">${escS(D.carte)} · ${escS(carte.nom || '')}</h2>
      <p class="s6-anim">${escS(D.numero)}${poids ? ' · ' + escS(poids) : ''}${PR.poids_kg ? ' <button type="button" class="s6-lien" data-a="changer_poids">changer</button>' : ''}${escS(gestationTexte())}</p>
      ${signes ? `<div class="s6-signes">${texteHtml(signes)}${noteVeine(signes)}</div>` : ''}
      ${heure ? `<p class="s6-stock">${escS(heure)}</p>` : ''}
      ${incomplete && !U.direction ? `<div class="s6-l"><b class="s6-acomp">${escS(incomplete)}</b></div>` : ''}
      ${hors}${besoins}
      ${sansDose.length ? `<p class="s6-info">Aussi sur la carte, sans dose écrite : ${escS(sansDose.join(', '))}. Demande à Xavier.</p>` : ''}
      ${appelSeul ? `<div class="s6-l"><b>Aucun médicament</b><ul class="s6-consignes">${consignes.map(x => `<li>${escS(x)}</li>`).join('')}</ul></div>` : ''}
      ${ls.length ? `<div class="s6-delais"><div><span>Lait jeté jusqu'à</span>${finTexte(PR.fin && PR.fin.lait, 'lait')}</div><div><span>Viande jusqu'à</span>${finTexte(PR.fin && PR.fin.viande, 'viande')}</div></div>` : ''}
      ${ls.length ? `<p class="s6-qui">Qui : ${escS(quiTexte(carte, fs, res))}</p>` : ''}
      ${!appelSeul && consignes.length ? `<ul class="s6-consignes">${consignes.map(x => `<li>${escS(x)}</li>`).join('')}</ul>` : ''}
      ${avert.map(a => avertHtml(a, ls)).join('')}
      ${retirees ? `<div class="s6-avert"><span>⚠ Des consignes de cette carte ne sont pas montrées. Demande ${U.direction ? 'au vétérinaire' : 'à Xavier'} avant de traiter.</span></div>` : ''}
      ${interdits ? `<details class="s6-interdits"><summary>⚠ Interdits de la carte</summary><p>${escS(interdits)}</p></details>` : ''}
      ${res.length ? `<div class="s6-reserve-bloc"><b>${fs.length ? 'Pas pour toi' : 'Geste réservé'} :</b> ${escS(res.map(nomAffiche).join(', '))}.${blocFormule(P)}${boutonsAppel(ctx, false)}<button type="button" class="s6-rep" data-a="preparer">Préparer et prévenir Kevin et Xavier</button></div>` : ''}
      ${carte.appareil === 'mamelle' ? prelevementHtml(D.carte) : ''}
      <div class="s6-actions">
        ${peutValider ? `<button type="button" class="s6-rep principal valider" data-a="valider">${appelSeul ? "J'ai fait les consignes" : bloque || fs.length < ls.length ? 'Je valide ce que je fais' : 'Je valide ce soin'}</button>`
          : nonLus.length && (appelSeul || fs.length) ? '<p class="s6-aide">Lis les points en orange (« J\'ai lu ») pour valider.</p>' : ''}
        ${D.suite && D.session ? '<button type="button" class="s6-rep" data-a="suite">Continuer le diagnostic sans ce soin</button>' : ''}
      </div>
      ${robotHtml()}
      ${U.direction ? (carte.bandeaux || []).filter(b => b.statut !== 'remplace').map(b => `<div class="s6-qk">Règle en vigueur${b.id ? ' (' + escS(b.id) + ')' : ''} : ${escS(b.texte || '')}</div>`).join('') : ''}
      <details class="s6-source"><summary>Voir le texte de la carte${carte.page_pdf ? ' (encyclopédie p. ' + escS(carte.page_pdf) + ')' : ''}</summary>${incomplete ? `<p class="s6-acomp"><b>${escS(incomplete)}</b></p>` : ['dose_et_consigne', 'rythme_duree', 'delai_lait', 'delai_viande'].map(k => carte.texte && carte.texte[k] ? `<p><b>${escS({dose_et_consigne: 'Dose', rythme_duree: 'Rythme', delai_lait: 'Lait', delai_viande: 'Viande'}[k])} :</b> ${escS(carte.texte[k])}</p>` : '').join('')}
        ${incomplete ? '' : noteVeine(Object.values(carte.texte || {}).join(' '))}
        ${incomplete ? '' : ls.filter(l => l.detail && !estReservee(l)).map(l => `<p class="mut">${escS(l.produit_nom)} : ${escS(l.detail)}</p>`).join('')}</details></div>`;
  }

  /* ---------- date de péremption, à la première utilisation ---------- */
  function produitADater(pr) {
    const st = stockLire(ctx); if (!st) return null;                       // serveur pas à jour ou stock jamais reçu : rien à demander
    const dites = datesDites();
    for (const l of (pr.lignes || [])) {
      const p = l.produit; if (!p || !['ok', 'texte', 'reserve', 'a_completer'].includes(l.etat) || (l.etat === 'reserve' && !U.direction)) continue;
      const c = S6.choix.choixDeLigne(P, l.ligne); if (c && c.choix.suivi_stock === false) continue;
      const e = (st.produits || {})[p], ps = (((P.produits || {})[p]) || {}).stock || {}, d = dites[p];
      if (!(e && e.base_id) && !ps.base_id) continue;
      if (e && e.perime_le) continue;
      if (d && Date.now() - d.t < (d.perime_le ? 3 * 864e5 : 864e5)) continue;
      return {produit: p, nom: l.produit_nom || ((P.produits || {})[p] || {}).nom || ''};
    }
    return null;
  }
  function ecranPeremption() {
    const x = D.peremption, an = new Date().getFullYear();
    el.innerHTML = `<div class="s6 s6-peremption">${haut(titreAnimal())}${msgHtml()}<h2 class="s6-q">Regarde la date sur ${escS(x.nom)}</h2>
      <label class="s6-mes s6-date"><span>Mois</span><select data-q="mois"><option value="">—</option>${MOIS.map((m, i) => `<option value="${i + 1}">${escS(p2(i + 1) + ' · ' + m)}</option>`).join('')}</select></label>
      <label class="s6-mes s6-date"><span>Année</span><select data-q="annee"><option value="">—</option>${[0, 1, 2, 3, 4, 5, 6, 7].map(k => `<option value="${an + k}">${an + k}</option>`).join('')}</select></label>
      <button type="button" class="s6-rep principal" data-a="date_ok">Continuer</button>
      <button type="button" class="s6-rep" data-a="date_illisible">Je ne peux pas lire</button></div>`;
    el.dataset.ecran = 'peremption';
    try { if (typeof scrollTo === 'function') scrollTo(0, 0); } catch (e) { /* rien */ }
  }
  /* le mois et l'année lus → dernier jour du mois, ou null */
  function dateLue() {
    const m = Number((el.querySelector('[data-q=mois]') || {}).value), a = Number((el.querySelector('[data-q=annee]') || {}).value);
    return m && a ? a + '-' + p2(m) + '-' + p2(new Date(a, m, 0).getDate()) : null;
  }
  const dire = o => direProduit(ctx, Object.assign({animal: D.numero, carte: D.carte}, o));
  /* le produit qu'on a n'est pas bon (pas trouvé, périmé) : le noyau donne le suivant */
  function passer(produit, raison) {
    D.passe = (D.passe || []).concat({produit, raison}); D.ordre.push('_passe'); D.lus = {}; calculer();
  }
  const suivantTrouve = () => !!(PR.choix_v7 && PR.choix_v7.besoins.every(b => b.etat !== 'appeler'));

  function ecranCarte() {
    if (carteV7()) return ecranCarte7();
    const carte = P.cartes[D.carte] || {}, ls = lignesRetenues(), appelSeul = carte.statut === 'appel_seul' || (!ls.length && !(carte.lignes || []).length && (U.direction || !carteIncomplete(carte)));
    const fs = faisables(), res = ls.filter(estReservee);
    const avert = avertsCarte();
    const nonLus = avert.filter(a => !D.lus[a.id]);
    const poids = PR.poids_kg ? frN(PR.poids_kg) + ' kg (' + ({horizon: 'Horizon', pese: 'pesé', estime: 'estimé'}[PR.poids_source] || 'source inconnue') + ')' : '';
    const deux = (carte.lignes || []).some(l => Number(l.choix) === 2) && !Object.keys(D.choix || {}).length;
    const peutValider = !autres().length && (appelSeul || fs.length) && !nonLus.length;
    const incomplete = carteIncomplete(carte), {consignes, interdits, retirees} = S6.paquet.phrases(carte, U.direction);
    el.innerHTML = `<div class="s6 s6-carte">${haut(titreAnimal())}${msgHtml()}
      <h2 class="s6-carte-t">${escS(D.carte)} · ${escS(carte.nom || '')}</h2>
      <p class="s6-anim">${escS(D.numero)}${poids ? ' · ' + escS(poids) : ''}${PR.poids_kg ? ' <button type="button" class="s6-lien" data-a="changer_poids">changer</button>' : ''}${escS(gestationTexte())}</p>
      ${incomplete && !U.direction ? `<div class="s6-l"><b class="s6-acomp">${escS(incomplete)}</b></div>` : ''}
      ${ls.map(blocLigne).join('')}
      ${appelSeul ? `<div class="s6-l"><b>Aucun médicament</b><ul class="s6-consignes">${consignes.map(x => `<li>${escS(x)}</li>`).join('')}</ul></div>` : ''}
      ${!appelSeul ? `<div class="s6-delais"><div><span>Lait jeté jusqu'à</span>${finTexte(PR.fin && PR.fin.lait, 'lait')}</div><div><span>Viande jusqu'à</span>${finTexte(PR.fin && PR.fin.viande, 'viande')}</div></div>` : ''}
      <p class="s6-qui">Qui : ${escS(quiTexte(carte, fs, res))}</p>
      ${!appelSeul && consignes.length ? `<ul class="s6-consignes">${consignes.map(x => `<li>${escS(x)}</li>`).join('')}</ul>` : ''}
      ${avert.map(a => avertHtml(a, ls)).join('')}
      ${retirees ? `<div class="s6-avert"><span>⚠ Des consignes de cette carte ne sont pas montrées. Demande ${U.direction ? 'au vétérinaire' : 'à Xavier'} avant de traiter.</span></div>` : ''}
      ${interdits ? `<details class="s6-interdits"><summary>⚠ Interdits de la carte</summary><p>${escS(interdits)}</p></details>` : ''}
      ${res.length ? `<div class="s6-reserve-bloc"><b>${fs.length ? 'Pas pour toi' : 'Geste réservé'} :</b> ${escS(res.map(nomAffiche).join(', '))}.${blocFormule(P)}${boutonsAppel(ctx, false)}<button type="button" class="s6-rep" data-a="preparer">Préparer et prévenir Kevin et Xavier</button></div>` : ''}
      ${carte.appareil === 'mamelle' ? prelevementHtml(D.carte) : ''}
      <div class="s6-actions">
        ${peutValider ? `<button type="button" class="s6-rep principal valider" data-a="valider">${appelSeul ? "J'ai fait les consignes" : fs.length < ls.length ? 'Je valide ce que je fais' : 'Je valide ce soin'}</button>`
          : nonLus.length && (appelSeul || fs.length) ? '<p class="s6-aide">Lis les points en orange (« J\'ai lu ») pour valider.</p>' : ''}
        ${deux ? '<button type="button" class="s6-rep" data-a="deuxieme">1er choix impossible → 2e choix</button>' : ''}
        ${D.suite && D.session ? '<button type="button" class="s6-rep" data-a="suite">Continuer le diagnostic sans ce soin</button>' : ''}
      </div>
      ${robotHtml()}
      ${U.direction ? (carte.bandeaux || []).map(b => `<div class="s6-qk">Règle en vigueur${b.id ? ' (' + escS(b.id) + ')' : ''} : ${escS(b.texte || '')}</div>`).join('') : ''}
      <details class="s6-source"><summary>Voir le texte de la carte${carte.page_pdf ? ' (encyclopédie p. ' + escS(carte.page_pdf) + ')' : ''}</summary>${incomplete ? `<p class="s6-acomp"><b>${escS(incomplete)}</b></p>` : ['dose_et_consigne', 'rythme_duree', 'delai_lait', 'delai_viande'].map(k => carte.texte && carte.texte[k] ? `<p><b>${escS({dose_et_consigne: 'Dose', rythme_duree: 'Rythme', delai_lait: 'Lait', delai_viande: 'Viande'}[k])} :</b> ${escS(carte.texte[k])}</p>` : '').join('')}
        ${incomplete ? '' : noteVeine(Object.values(carte.texte || {}).join(' '))}
        ${incomplete ? '' : ls.filter(l => l.detail && !estReservee(l)).map(l => `<p class="mut">${escS(l.produit_nom)} : ${escS(l.detail)}</p>`).join('')}</details></div>`;
  }
  /* gestation dans le résumé de l'animal : réponse donnée à l'écran d'abord, puis Horizon ; « inséminée » = gestante possible */
  function gestationTexte() {
    const a = D.animal || {}, r = D.reponses || {};
    const g = r['animal.gestante'] !== undefined && r['animal.gestante'] !== null ? r['animal.gestante'] : a.gestante;
    const j = numS(r['animal.gestation_j'] !== undefined && r['animal.gestation_j'] !== null ? r['animal.gestation_j'] : a.gestation_j);
    if (g === true) return ' · pleine' + (j ? ' (' + frN(j) + ' j)' : '');
    if (a.inseminee === true) return ' · inséminée (gestante possible)';
    if (g === false) return ' · pas pleine';
    return '';
  }
  function quiTexte(carte, fs, res) {
    if (!fs.length && res.length) return res.every(l => (l.qui || []).includes('veterinaire') && !(l.qui || []).includes('direction') && !(l.qui || []).includes('salarie_forme')) ? 'le vétérinaire' : 'Kevin ou Xavier (geste réservé)';
    const t = (fs[0] && fs[0].qui_texte) || carte.qui_texte || '';
    return 'toi' + (t ? ' (' + t + ')' : U.direction ? '' : ' (salarié formé)');
  }
  /* blocage : écran rouge, pourquoi + la consigne d'appel exacte ; pas de bouton « valider » ; « J'ai eu Kevin / Xavier » est noté */
  function ecranBlocage() {
    const bl = autres(), carte = P.cartes[D.carte] || {}, direct = bl.some(b => b.appel === 'direct');
    const deuxL = carteV7(carte) ? [] : (carte.lignes || []).filter(l => Number(l.choix) === 2 && !Object.keys(D.choix || {}).length);
    /* 2e choix « sur avis du vétérinaire » (lu dans la condition de la ligne) : pas de bouton à une touche, la consigne d'appel à la place */
    const surAvis = l => /v[ée]t[ée]rinaire/i.test(String((l.condition && l.condition.texte) || l.condition || ''));
    /* salarié : un 2e choix incomplet n'a ni dose ni condition à lire → pas de bouton, « Carte incomplète… Appelle… » à la place */
    const incL = l => !U.direction && S6.C.ligneIncomplete(l, carte);
    const deux = deuxL.some(l => !surAvis(l) && !incL(l)), deuxInc = !deux && deuxL.some(incL), avisSeul = !deuxInc && deuxL.length > 0 && !deux;
    el.innerHTML = `<div class="s6 s6-bloque">${haut(titreAnimal())}<div class="s6-bloc">
      <h2>⛔ Pas ce traitement</h2><p class="s6-fil">${escS(D.carte)} · ${escS(carte.nom || '')}</p>
      ${bl.map(b => `<div class="s6-pourquoi"><b>Pourquoi :</b> ${escS(b.message || b.texte_regle || '')}${b.texte_regle && b.texte_regle !== b.message ? `<small>${/^S-/.test(b.regle || '') ? escS(b.regle) + ' : ' : ''}${escS(b.texte_regle)}</small>` : ''}</div>`).join('')}
      ${direct ? blocFormule(P, 'direct') : ''}${blocFormule(P)}${boutonsAppel(ctx, direct)}
      ${D.appel ? `<div class="alert o">Noté : tu as eu ${escS(D.appel.a_repondu)} (${escS(quand(D.appel.quand))}). Seuls Kevin ou Xavier peuvent valider ce soin, depuis leur téléphone.</div>`
        : `<div class="s6-reps deux"><button type="button" class="s6-rep" data-a="eu" data-v="Kevin">J'ai eu Kevin</button><button type="button" class="s6-rep" data-a="eu" data-v="Xavier">J'ai eu Xavier</button></div>`}
      ${deux ? '<button type="button" class="s6-rep" data-a="deuxieme">Essayer le 2e choix</button>' : ''}
      ${deuxInc ? `<p class="s6-formule s6-avis"><b>2e choix : ${escS(S6.paquet.incomplete(carte, false))}</b></p>` : ''}
      ${avisSeul ? `<p class="s6-formule s6-avis"><b>2e choix : seulement si le vétérinaire le dit.</b> ${escS(majuscule(formule(P)))}.</p>` : ''}
      <button type="button" class="s6-rep" data-a="retour">Revenir au diagnostic</button></div></div>`;
  }

  const appliquees = pr => (pr.lignes || []).filter(l => ['ok', 'texte', 'reserve', 'a_completer'].includes(l.etat));
  /* ---------- valider : la fiche de soin part (ou attend dans la file), le téléphone la garde ---------- */
  async function valider(btn) {
    if (btn) btn.disabled = true;
    const vu = signeChoix();
    calculer();
    if (D.ecran === 'carte' && carteV7() && signeChoix() !== vu) { MSG = 'Le produit a changé : vérifie avant de valider.'; sauver(); return dessiner(); }
    if (D.ecran !== 'carte') { MSG = 'Les réponses ont changé : vérifie encore.'; sauver(); return dessiner(); }
    const carte = P.cartes[D.carte] || {}, ls = lignesRetenues(), fs = faisables(), resL = ls.filter(estReservee);
    /* lignes réservées : le salarié valide ce qu'il fait ; la prescription envoyée ne garde que ses lignes (recontrôlée) */
    let pr = PR, vd = VD;
    if (fs.length && resL.length) {
      pr = prescrire(fs.map(l => l.ligne));
      try { vd = S6.controles.evaluer(P, pr, contexte()); } catch (e) { vd = VD; }
      const reste = ((vd && vd.bloquants) || []).filter(b => !(b.levee === 'direction' && U.direction));
      if (reste.length || ((vd && vd.a_demander) || []).length) { MSG = 'Les contrôles de sécurité ne passent pas pour la partie à faire : ' + reste.map(b => b.message).join(' '); calculer(); sauver(); return dessiner(); }
    }
    if (carteV7(carte)) {
      if (!appliquees(pr).length && carte.statut !== 'appel_seul') { MSG = "Rien à valider sans l'antibiotique. " + majuscule(formule(P)) + '.'; calculer(); sauver(); return dessiner(); }
      const interdits = S6.choix.verifier(P, D.carte, pr, contexte(), stockLire(ctx));
      if (interdits.length) { MSG = [...new Set(interdits.map(x => x.message))].join(' '); calculer(); sauver(); return dessiner(); }
      const aDater = produitADater(pr);
      if (aDater) { D.peremption = aDater; MSG = ''; sauver(); return ecranPeremption(); }
      D.peremption = null;
      /* tarissement : toujours les 4 quartiers */
      const parQ = appliquees(pr).filter(l => l.par === 'quartier');
      if (parQ.length && parQ.every(l => ((carte.lignes || []).find(x => x.id === l.ligne) || {}).quartiers_tous)) D.quartiers = Object.keys(QUARTIERS);
    }
    const aj = {}; ((vd && vd.ajuste) || []).forEach(a => { aj[a.ligne] = a.dose_ml; });
    const id = uid('s'), maintenant = isoLocal(), d = new Date();
    const fiche = {id, diagnostic: D.session ? D.session.id : null, animal: contexte().animal, carte: D.carte, paquet: P.version, prescription: pr, verdict: vd,
      reponses_securite: Object.assign({}, D.reponses), valide_le: maintenant, valide_par: U.prenom, appel: D.appel || null,
      hors_reseau: typeof navigator !== 'undefined' && navigator.onLine === false, fuseau_min: -d.getTimezoneOffset()};
    if (carteV7(carte)) { fiche.etat = contexte().etat; fiche.options = pr.options; }
    if (D.quartiers) fiche.quartiers = D.quartiers;
    if (D.onglons) fiche.onglons = D.onglons;
    const reservees = resL.map(l => l.ligne);
    const soin = {id, numero: D.numero, categorie: D.cat, carte: D.carte, carte_nom: carte.nom || '', prescription: pr, ajuste: aj, reservees, reservees_noms: resL.map(l => l.produit_nom), quartiers: D.quartiers || null,
      au_robot: D.cat === 'veau' ? false : (D.animal && D.animal.au_robot === false ? false : true), cree_le: maintenant, prenom: U.prenom, faits: [], fin: pr.fin,
      controles: (carte.controles || []).map(c => ({j: c.j, texte: c.texte})), rappels: (vd && vd.rappels) || [], appel_seul: carte.statut === 'appel_seul' || !(carte.lignes || []).length,
      diagnostic: fiche.diagnostic, poids_kg: pr.poids_kg, poids_source: pr.poids_source};
    const l = soinsLocaux(); l.unshift(soin); soinsEcrire(l);
    let r = null;
    try { r = await ctx.api(ACT('VALIDER'), Object.assign({_ecriture: true, _id: id}, fiche)); }
    catch (e) {
      soinsEcrire(soinsLocaux().filter(x => x.id !== id));
      if (actionAbsente(ctx, e)) { MSG = 'La validation attend la mise à jour du serveur. ' + majuscule(formule(P)) + '.'; if (btn) btn.disabled = false; sauver(); return dessiner(); }
      const dn = (e && e.reponse && e.reponse.donnees) || (e && e.donnees) || {};
      VD = {ok: false, bloquants: (dn.bloquants || []).length ? dn.bloquants.map(b => Object.assign({}, b, {ligne: null})) : [{regle: 'serveur', message: e.message || String(e), appel: 'formule'}], avertissements: [], rappels: [], ajuste: [], a_demander: []};
      D.ecran = 'blocage'; sauver(); return dessiner();
    }
    soinMaj(id, s => {
      if (r && r.enAttente) s.attente = true;
      if (r && r.fin && (r.fin.lait !== undefined || r.fin.viande !== undefined)) s.fin = r.fin;
      if (r && Array.isArray(r.controles)) s.controles_dates = r.controles;
      if (r && Array.isArray(r.ecarts) && r.ecarts.length) s.ecarts = r.ecarts;
    });
    if (reservees.length) prevenirDirection(ctx, D.numero + ' : carte ' + D.carte + ' (' + (carte.nom || '') + ') validée par ' + U.prenom + '. Reste pour toi : ' + resL.map(x => x.produit_nom).join(', ') + '.', 'sante?carte=' + encodeURIComponent(D.carte) + '&numero=' + encodeURIComponent(D.numero), false).catch(() => {});
    D.soin = id; D.ecran = 'fiche'; D.coches = {};
    if (D.session) trace(D.suite ? 'en_cours' : 'fini');
    sauver(); dessiner();
  }

  /* ---------- fiche de soin : Horizon d'abord (S-11), traite, marque ; « C'est fait » = 1re administration notée ---------- */
  function ecranFiche() {
    const s = soinsLocaux().find(x => x.id === D.soin);
    if (!s) { el.innerHTML = `<div class="s6">${haut(titreAnimal(), 'accueil')}<div class="alert w">Soin introuvable sur ce téléphone.</div><button type="button" class="s6-rep" data-a="accueil">Accueil santé</button></div>`; return; }
    const ls = lignesDuSoin(s);
    /* une ligne qui commence un autre jour n'est ni cochée ni notée aujourd'hui : elle est dans « Prochains gestes » */
    const lsJ = ls.filter(l => ligneFaite(s, l.ligne, 1) || commenceAujourdhui(l)), plusTard = ls.filter(l => !lsJ.includes(l)).map(l => l.ligne), rien = ls.length > 0 && !lsJ.length;
    const fait1 = lsJ.length > 0 && lsJ.every(l => ligneFaite(s, l.ligne, 1)), C = D.coches || {};
    const robot = s.au_robot !== false, prochains = prevuesDuSoin(s).filter(x => Number(x.n) !== 1 || plusTard.includes(x.ligne)).sort((a, b) => new Date(a.prevu) - new Date(b.prevu)).slice(0, 4);
    const doseDe = l => doseAffichee(l, (s.ajuste || {})[l.ligne]);
    const inconnu = k => s.appel_seul ? '' : delaiInconnu(s.fin && s.fin[k], P.cartes[s.carte]);
    const voieDuSoin = l => { const v = l.voie_choisie || l.voie; return v && v !== 'autre' ? v : ''; };   // la voie touchée, pas une autre
    const recap = [new Date().toLocaleDateString('fr-FR'), 'n° ' + s.numero, s.carte_nom || s.carte].concat(ls.map(l => (l.produit_nom || '') + ' ' + doseDe(l) + (voieDuSoin(l) ? ' ' + voieDuSoin(l) : '')))
      .concat(s.fin && s.fin.lait && s.fin.lait.texte && s.fin.lait.attend !== 'velage' && !inconnu('lait') ? ['fin du lait : ' + s.fin.lait.texte] : []);
    const ctl = (s.controles_dates || []).length ? s.controles_dates.map(c => 'J' + c.j + (c.date ? ' (' + String(c.date).slice(0, 10).split('-').reverse().join('/') + ')' : '')).join(', ')
      : (s.controles || []).map(c => 'J' + c.j + (c.texte ? ' : ' + c.texte : '')).join(' ; ');
    const coche = (k, n, titre, sous, off) => `<label class="s6-coche${C[k] || fait1 ? ' ok' : ''}"><input type="checkbox" data-a="coche" data-c="${k}" ${C[k] || fait1 ? 'checked' : ''} ${off || fait1 ? 'disabled' : ''}><span><b>${n}. ${escS(titre)}</b>${sous ? `<small>${escS(sous)}</small>` : ''}</span></label>`;
    const qtes = lsJ.filter(l => l.etat === 'a_completer' || l.etat === 'texte' || (numS(l.dose_ml_max) !== null && !(s.ajuste || {})[l.ligne]));
    el.innerHTML = `<div class="s6 s6-fiche">${haut(titreAnimal(), 'accueil')}${msgHtml()}
      <h2>Fiche de soin · ${escS(s.numero)}</h2><p class="s6-fil">${escS(s.carte)} · ${escS(s.carte_nom || '')}${s.attente ? " · pas de réseau : c'est gardé dans le téléphone, envoyé plus tard" : ''}</p>
      ${(s.ecarts || []).length ? `<div class="alert w">Le serveur a recalculé : ${escS(s.ecarts.map(x => x.texte || x.message || '').filter(Boolean).join(' ; '))}</div>` : ''}
      ${s.appel_seul || !ls.length ? '' : `${coche('horizon', 1, 'Saisis le traitement dans Horizon', robot ? 'AVANT de traiter : le robot sépare le lait.' : "Si l'animal est dans Horizon.", false)}
      <div class="s6-recap"><b>À recopier dans Horizon :</b> ${escS(recap.join(' · '))}</div>
      ${rien ? '' : `${coche('traite', 2, 'Traite', lsJ.map(l => (l.produit_nom || '') + ' : ' + doseDe(l) + (l.points && l.points.texte ? ', ' + l.points.texte : '')).join(' · '), robot && !C.horizon)}
      ${coche('marque', 3, "Marque l'animal", 'Animal traité : marque de la ferme.', !C.traite)}`}
      ${qtes.length && !fait1 ? qtes.map(l => `<label class="s6-mes"><span>${escS(l.produit_nom)} : quantité donnée${l.etat === 'texte' ? ' (facultatif)' : numS(l.dose_ml_max) !== null ? ' (de ' + escS(frN(l.dose_ml)) + ' à ' + escS(frN(l.dose_ml_max)) + ')' : ''}</span><input type="text" inputmode="decimal" autocomplete="off" data-qte="${escS(l.ligne)}"><em>${escS(l.unite || '')}</em></label>`).join('') : ''}`}
      ${(s.reservees || []).length ? `<div class="s6-reserve-bloc">Pour Kevin ou Xavier : ${escS((s.reservees_noms || []).join(', '))}. Ils sont prévenus.</div>` : ''}
      <div class="s6-suite">
        ${prochains.length ? `<div><span>Prochains gestes</span><b>${escS(prochains.map(x => quand(x.prevu) + ' : ' + (x.produit_nom || '')).join(' · '))}</b></div>` : ''}
        ${ctl ? `<div><span>Contrôles</span><b>${escS(ctl)}</b></div>` : ''}
        ${inconnu('lait') ? `<div><span>Fin du lait jeté</span><b>${inconnu('lait')}</b></div>` : s.fin && s.fin.lait && s.fin.lait.attend === 'velage' ? `<div><span>Fin du lait jeté</span><b>Lait : la date sera calculée au vrai vêlage.</b><small>${escS(s.fin.lait.texte || '')}</small></div>` : s.fin && s.fin.lait ? `<div><span>Fin du lait jeté</span><b>${escS(s.fin.lait.type === 'interdit' ? 'jamais' : s.fin.lait.texte || quand(s.fin.lait.prevue, false))}</b></div>` : ''}
        ${inconnu('viande') ? `<div><span>Viande</span><b>${inconnu('viande')}</b></div>` : s.fin && s.fin.viande ? `<div><span>Viande</span><b>${escS(s.fin.viande.type === 'interdit' ? 'jamais' : s.fin.viande.texte || quand(s.fin.viande.prevue, false))}</b></div>` : ''}
      </div>
      ${(s.rappels || []).filter(r => r.message && !/horizon/i.test(r.message) && !/v[ée]t[ée]rinaire par t[ée]l[ée]phone/i.test(r.message)).map(r => `<div class="s6-avert"><span>${escS(r.message)}</span></div>`).join('')}
      ${manqueHtml(s, ls)}
      <div class="s6-actions">
        ${s.appel_seul || !ls.length || fait1 || rien ? `<div class="alert o">${s.appel_seul || !ls.length ? 'Consignes notées.' : rien ? "Rien à donner aujourd'hui : regarde « Prochains gestes »." : "C'est noté : 1re administration faite."}</div>${D.suite && D.session ? '<button type="button" class="s6-rep principal" data-a="suite">Continuer le diagnostic</button>' : ''}<button type="button" class="s6-rep${D.suite && D.session ? '' : ' principal'}" data-a="fin_soin">Terminé</button>`
          : `<button type="button" class="s6-rep principal" data-a="c_est_fait" ${(robot && !C.horizon) || !C.traite ? 'disabled' : ''}>C'est fait</button><p class="s6-aide">Coche dans l'ordre : Horizon, traite, marque.</p>`}
      </div></div>`;
  }
  /* il s'en aperçoit après avoir validé (rien encore noté fait) : le soin s'arrête, la carte se rouvre sur le produit suivant */
  function manqueHtml(s, ls) {
    if (!(s.prescription && s.prescription.choix_v7) || (s.faits || []).length || s.statut === 'arrêté') return '';
    if (!D.manque) return '<button type="button" class="s6-lien s6-manque-lien" data-a="fiche_manque">Périmé ou pas trouvé</button>';
    return `<div class="s6-l">${ls.filter(l => l.produit).map(l => `<p><b>${escS(l.produit_nom)}</b></p><div class="s6-reps deux"><button type="button" class="s6-rep" data-a="fiche_changer" data-p="${escS(l.produit)}" data-r="pas_trouve">Pas trouvé</button><button type="button" class="s6-rep" data-a="fiche_changer" data-p="${escS(l.produit)}" data-r="perime">Périmé</button></div>`).join('')}</div>`;
  }
  async function changerSoin(produit, raison) {
    const s = soinsLocaux().find(x => x.id === D.soin); if (!s || (s.faits || []).length) return dessiner();
    const motif = raison === 'perime' ? 'Périmé' : "Pas trouvé dans l'armoire", d = D;
    let r = null;
    try { r = await ctx.api(ACT('ARRETER'), {_ecriture: true, _id: uid('x'), soin: s.id, raison: motif}); }
    catch (e) { MSG = (e.message || String(e)) + ' Appelle Kevin ou Xavier.'; return dessiner(); }
    if (D !== d) return;
    soinMaj(s.id, x => { x.statut = 'arrêté'; x.fini = true; if (r && r.enAttente) x.attente = true; });
    const horizon = (D.coches || {}).horizon;
    D.soin = null; D.coches = {}; D.manque = false; D.peremption = null; D.ecran = 'carte';
    passer(produit, raison);
    MSG = (raison === 'perime' ? 'Mets-le de côté. ' : '') + 'Xavier est prévenu.' + (suivantTrouve() ? ' Voici le suivant.' : '') + (horizon ? ' Efface aussi le premier traitement dans Horizon.' : '');
    sauver(); dessiner();
  }
  async function cestFait(btn) {
    const s = soinsLocaux().find(x => x.id === D.soin); if (!s) return;
    const C = D.coches || {};
    const qte = {}; el.querySelectorAll('[data-qte]').forEach(i => { const x = numS(i.value); if (x !== null && x > 0) qte[i.dataset.qte] = x; });
    const ls = lignesDuSoin(s).filter(l => !ligneFaite(s, l.ligne, 1) && commenceAujourdhui(l));
    const manque = ls.find(l => (l.etat === 'a_completer' || (numS(l.dose_ml_max) !== null && !(s.ajuste || {})[l.ligne])) && qte[l.ligne] === undefined);
    if (manque) { MSG = 'Note la quantité donnée de ' + (manque.produit_nom || 'ce produit') + '.'; return dessiner(); }
    btn.disabled = true; MSG = '';
    try {
      for (const l of ls) {
        const it = {soin: s.id, ligne: l.ligne, n: 1, quantite: qte[l.ligne] !== undefined ? qte[l.ligne] : (s.ajuste || {})[l.ligne] || l.quantite, unite: l.unite, quartiers: l.par === 'quartier' ? s.quartiers : null, au_robot: s.au_robot};
        if (l.voie_choisie) it.voie = l.voie_choisie;
        const r = await faireAdministration(ctx, it, {saisi_horizon: !!C.horizon, marque: !!C.marque});
        if (r && r.attente) MSG = "Pas de réseau : c'est gardé dans le téléphone, envoyé plus tard.";
      }
    } catch (e) { MSG = e.message || String(e); }
    dessiner();
  }

  /* ---------- un soin à continuer (administrations prévues : une touche « Fait » chacune) ---------- */
  function ecranSoin(id) {
    D = null;
    let ec = enCoursGarde(ctx), note = 0, manque = false, velage = null;   // velage : null | 'choix' | {fin, confirme}
    const dessinerSoin = () => {
      const loc = soinsLocaux().find(x => x.id === id), items = ec.a_faire.filter(x => x.soin === id), s = loc || {}, num = s.numero || (items[0] && items[0].animal) || '';
      const lait = ec.lait_jete.find(x => x.soin === id) || (loc && loc.fin && loc.fin.lait && loc.fin.lait.prevue ? {fin: loc.fin.lait.prevue, fin_texte: loc.fin.lait.texte} : null);
      const att = (ec.attend_velage || []).find(x => x.soin === id), num2 = num || (att && att.animal) || '', v7 = paquetV7(P);
      el.innerHTML = `<div class="s6 s6-soin">${haut(num2, 'accueil')}${msgHtml()}<h2>Soin à continuer · ${escS(num2)}</h2>
        <p class="s6-fil">${escS(s.carte || (items[0] && items[0].carte) || (att && att.carte) || '')} · ${escS(s.carte_nom || (items[0] && items[0].carte_nom) || (att && att.produit_nom) || '')}</p>
        ${manque ? appelBox("Pas trouvé : Xavier est prévenu", "Appelle Kevin ou Xavier : on ne change pas de produit en cours de traitement.") : ''}
        ${velageHtml(att, velage)}
        ${items.length ? items.map((x, i) => `<div class="s6-l${new Date(x.prevu) < new Date() ? ' du' : ''}"><div class="s6-l-h"><b>${escS(x.produit_nom || '')}</b><span class="s6-voie">${escS(voieTxt(x.voie))}</span></div>
          <div class="s6-dose">${escS(x.dose_texte || '')}</div>${x.points_texte ? `<div class="s6-pts">${escS(x.points_texte)}</div>` : ''}${x.quartiers ? `<div class="s6-pts">Quartier : ${escS([].concat(x.quartiers).map(q => QUARTIERS[q] || q).join(', '))}</div>` : ''}
          <div class="s6-quand">${escS(x.n + (x.nb ? 'e sur ' + x.nb : 'e'))} · prévu ${escS(quand(x.prevu))}${x.en_retard ? ' · en retard' : ''}</div>
          ${!U.direction && voieFermee(x.voie) ? `<div class="s6-dose s6-reserve">${estVeine(x.voie) ? PAS_VEINE + '.' : VOIE_INCONNUE}</div><div class="s6-pts">${escS(majuscule(formule(P)))}.</div>`
            : tropTot(x) ? `<div class="s6-pts s6-tot">${escS(tropTot(x).texte)}</div>`
            : `<button type="button" class="s6-rep principal" data-a="fait" data-i="${i}">Fait</button>`}${v7 && x.produit ? `<button type="button" class="s6-rep s6-manque" data-a="soin_manque" data-p="${escS(x.produit)}">Pas trouvé dans l'armoire</button>` : ''}</div>`).join('') : att || velage ? '' : '<div class="alert o">Plus rien à faire pour ce soin.</div>'}
        ${lait && !att ? `<div class="s6-delais"><div><span>Lait jeté jusqu'à</span><b>${escS(lait.fin_texte || quand(lait.fin, false))}</b></div></div>` : ''}
        ${U.direction && items.length ? '<button type="button" class="s6-rep" data-a="arreter">Arrêter ce traitement</button>' : ''}
        <button type="button" class="s6-rep" data-a="accueil">Retour</button></div>`;
      el.dataset.ecran = 'soin';
      const encore = Math.max(0, ...items.map(x => (tropTot(x) || {}).encore || 0));   // double toucher arrêté : le bouton revient tout seul
      if (encore) setTimeout(() => { if (!D && actif() && el.querySelector('.s6-soin')) dessinerSoin(); }, encore + 500);
      ACTIONS.soin_manque = b => {
        if (!manque) direProduit(ctx, {type: 'pas_trouve', produit: b.dataset.p, soin: id, animal: num, carte: s.carte || (items[0] && items[0].carte) || ''});
        manque = true; dessinerSoin(); try { scrollTo(0, 0); } catch (e) { /* rien */ }
      };
      ACTIONS.velee = () => { velage = 'choix'; MSG = ''; dessinerSoin(); };
      ACTIONS.velage_jour = b => noterVelage(aujourdhuiJour(Number(b.dataset.d)));
      ACTIONS.velage_autre = () => { const v = (el.querySelector('[data-q=velage]') || {}).value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) { MSG = 'Choisis la date du vêlage.'; return dessinerSoin(); } return noterVelage(v); };
      const noterVelage = async jour => {
        const loc2 = soinsLocaux().find(x => x.id === id), traite = String((loc2 && loc2.cree_le) || ((ec.attend_velage || []).find(x => x.soin === id) || {}).traite_le || '').slice(0, 10);
        if (jour > aujourdhuiJour() || (traite && jour < traite)) { MSG = 'Date impossible : après le traitement, et pas dans le futur.'; return dessinerSoin(); }
        MSG = '';
        let r;
        try { r = await ctx.api(ACT('VELAGE'), {_ecriture: true, _id: uid('v'), soin: id, date: jour}); }
        catch (e) { MSG = e.message || String(e); return dessinerSoin(); }
        const calc = loc2 ? finAuVelage(loc2, jour) : null, fin = r && r.fin && r.fin.lait ? r.fin : calc;
        velage = {fin: fin && fin.lait, confirme: !(r && r.enAttente)};
        soinMaj(id, x => { x.velage = jour; if (fin) x.fin = fin; if (x.prescription) x.prescription.velage = velageIso(jour); if (r && r.enAttente) x.attente = true; });
        try { const c = LS.lire(CLE_ENCOURS); if (c && c.r && c.r.attend_velage) { c.r.attend_velage = c.r.attend_velage.filter(x => x.soin !== id); LS.ecrire(CLE_ENCOURS, c); } } catch (e) { /* rien */ }
        ec = enCoursGarde(ctx); dessinerSoin();
      };
      ACTIONS.fait = async b => {
        const x = items[+b.dataset.i]; if (!x || Date.now() - note < 1000) return;   // 2e toucher du même geste : le bouton d'une autre ligne a pris la place
        b.disabled = true; MSG = '';
        try { const r = await faireAdministration(ctx, x, {}); note = Date.now(); MSG = (r.attente ? "Pas de réseau : c'est gardé dans le téléphone, envoyé plus tard." : 'Noté à ' + new Date().getHours() + ' h ' + p2(new Date().getMinutes()) + '.') + (r.reste === 0 ? ' Traitement fini : la fin du lait est recalculée.' : ''); }
        catch (e) { MSG = e.message || String(e); }
        ec = enCoursGarde(ctx); dessinerSoin();
        enCours(ctx).then(r => { ec = r; if (!D && el.querySelector('.s6-soin')) dessinerSoin(); }).catch(() => {});
      };
      /* « Arrêter ce traitement » (Kevin ou Xavier) : un écran de l'appli, jamais une boîte du navigateur ;
         une touche par raison courante, ou « Autre » avec quelques mots écrits ou dictés */
      ACTIONS.arreter = () => {
        const dicter = typeof ctx.dicteePossible === 'function' && ctx.dicteePossible();
        el.innerHTML = `<div class="s6 s6-arret">${haut(num, 'retour_soin')}<h2 class="s6-q">Pourquoi arrêter ce traitement ?</h2>${msgHtml()}
          <div class="s6-reps">${RAISONS_ARRET.map(r => `<button type="button" class="s6-rep" data-a="arret_ok" data-v="${escS(r)}">${escS(r)}</button>`).join('')}
            <button type="button" class="s6-rep" data-a="arret_autre">Autre raison</button></div>
          <div class="s6-arret-autre" hidden><label class="s6-mes s6-texte-libre"><span>Autre raison</span><textarea rows="3" maxlength="300" data-q="raison"></textarea></label>
            ${dicter ? '<button type="button" class="s6-rep" data-a="arret_dicter">🎤 Dire au lieu d\'écrire</button>' : ''}
            <button type="button" class="s6-rep principal" data-a="arret_texte">Arrêter le traitement</button></div>
          <p class="s6-aide">Les administrations prévues sont annulées ; les fins du lait et de la viande sont recalculées.</p></div>`;
        el.dataset.ecran = 'arret';
      };
      ACTIONS.retour_soin = () => { MSG = ''; dessinerSoin(); };
      ACTIONS.arret_autre = () => { const z = el.querySelector('.s6-arret-autre'); if (z) { z.hidden = false; const t = z.querySelector('textarea'); try { t.focus({preventScroll: true}); } catch (e) { /* rien */ } } };
      ACTIONS.arret_dicter = async b => {
        b.disabled = true; const t0 = b.textContent; b.textContent = 'Je t\'écoute…';
        try { const t = await ctx.dicter({}); const z = el.querySelector('[data-q=raison]'); if (t && z) z.value = (z.value ? z.value + ' ' : '') + t; } catch (e) { MSG = e.message || String(e); }
        b.disabled = false; b.textContent = t0;
      };
      const arreter = async raison => {
        MSG = '';
        try { await ctx.api(ACT('ARRETER'), {_ecriture: true, _id: uid('x'), soin: id, raison}); soinMaj(id, x => { x.statut = 'arrêté'; x.fini = true; }); MSG = 'Traitement arrêté (' + raison + ').'; }
        catch (e) { MSG = e.message || String(e); }
        ec = enCoursGarde(ctx); dessinerSoin();
        enCours(ctx).then(r => { ec = r; if (!D && el.querySelector('.s6-soin')) dessinerSoin(); }).catch(() => {});
      };
      ACTIONS.arret_ok = b => arreter(b.dataset.v);
      ACTIONS.arret_texte = () => {
        const t = String((el.querySelector('[data-q=raison]') || {}).value || '').trim();
        if (!t) { MSG = 'Écris ou dis la raison en quelques mots.'; const m = el.querySelector('.s6-aide'); if (m) m.textContent = MSG; MSG = ''; return; }
        return arreter('Autre : ' + t);
      };
    };
    dessinerSoin();
    enCours(ctx).then(r => { ec = r; if (!D && el.querySelector('.s6-soin')) dessinerSoin(); }).catch(() => {});
  }

  /* ---------- vêlage (tarissement : la fin du lait attend la vraie date) ---------- */
  const velageIso = jour => isoLocal(new Date(jour + 'T23:59:00'));       // sans heure : la fin de journée, la plus prudente
  function finAuVelage(s, jour) {
    try { return S6.doses.delais(Object.assign({}, s.prescription, {velage: velageIso(jour)}), (s.faits || []).map(f => ({ligne: f.ligne, n: f.n, fait_le: f.fait_le})), isoLocal()); }
    catch (e) { console.warn('Santé v7 : délai au vêlage', e); return null; }
  }
  function velageHtml(att, velage) {
    if (velage && typeof velage === 'object') {
      const f = velage.fin, t = f ? (f.type === 'interdit' ? 'jamais' : f.texte || quand(f.prevue || f.au_moins, false)) : '';
      return `<div class="s6-velage-fin">${t ? `<span>Lait jeté jusqu'au</span><b>${escS(t)}</b>${velage.confirme ? '' : '<small>à confirmer : pas encore envoyé</small>'}` : '<span>Vêlage noté.</span><small>La date de fin du lait sera calculée quand le réseau reviendra. En attendant, jette le lait.</small>'}</div>`;
    }
    if (!att) return '';
    return `<div class="s6-l s6-velage"><b>Lait : la date sera calculée au vrai vêlage.</b><p>${escS(att.texte || '')}</p>
      ${velage === 'choix' ? `<div class="s6-reps deux"><button type="button" class="s6-rep" data-a="velage_jour" data-d="0">Aujourd'hui</button><button type="button" class="s6-rep" data-a="velage_jour" data-d="-1">Hier</button></div>
        <label class="s6-mes s6-date"><span>Autre date</span><input type="date" data-q="velage" max="${aujourdhuiJour()}"></label><button type="button" class="s6-rep" data-a="velage_autre">Noter cette date</button>`
        : '<button type="button" class="s6-rep principal" data-a="velee">Elle a vêlé</button>'}</div>`;
  }
  /* listes de Xavier (recompter, commander) et ordonnances à photographier (Kevin, Xavier) */
  function listesHtml() {
    let h = '';
    const l = (stockGarde(ctx) || {}).listes;
    const cartesDe = p => Object.keys(P.cartes || {}).filter(c => (P.cartes[c].besoins || []).some(b => (b.choix || []).some(x => x.produit === p)));
    if (l) {
      const ligne = (onglet, x, sous) => `<button type="button" class="s6-li" data-a="pharmacie" data-c="${onglet}"><span><b>${escS(x.nom || x.produit)}</b><small>${escS(sous.filter(Boolean).join(' · '))}</small></span><i aria-hidden="true">›</i></button>`;
      const rec = l.recompter || [], cmd = l.commander || [];
      h += `<details class="s6-listes"><summary>Pharmacie : à recompter (${rec.length}), à commander (${cmd.length})</summary>
        <h3>À recompter (${rec.length})</h3>${rec.map(x => { const c = cartesDe(x.produit); return ligne('inventaire', x, [(x.raisons || []).join(', '), c.length ? 'cartes ' + c.join(', ') : '']); }).join('')}
        <h3>À commander (${cmd.length})</h3>${cmd.map(x => ligne('commande', x, [x.stock === null || x.stock === undefined ? 'jamais compté' : 'reste ' + frN(x.stock) + ' ' + (x.unite || ''), (x.cartes || []).length ? 'cartes ' + x.cartes.join(', ') : '', x.commandee_le ? 'commandé le ' + jourFr(x.commandee_le) : ''])).join('')}</details>`;
    }
    const v = U.direction && P.direction && P.direction.v7;
    if (v) {
      const ex = v.exceptions_s03 || [], ord = v.ordonnances_a_photographier || [];
      const bloc = (x, quoi) => `<div class="s6-li"><span><b>${escS(x.produit_nom || x.produit || '')}</b><small>${escS([(x.cartes || []).length ? 'cartes ' + x.cartes.join(', ') : '', quoi].filter(Boolean).join(' · '))}</small></span></div>`;
      if (ex.length || ord.length) h += `<details class="s6-listes"><summary>Ordonnances à photographier (${ex.length + ord.length})</summary>${ex.map(x => bloc(x, [x.applique, x.decision].filter(Boolean).join(' · '))).join('')}${ord.map(x => bloc(x, x.objet || '')).join('')}</details>`;
    }
    return h;
  }

  /* ---------- accueil « Diagnostic et soins » : reprises, à continuer, lait jeté, nouveau diagnostic ---------- */
  function accueil() {
    D = null;
    const ses = sessionsEnCours(ctx);
    let ec = enCoursGarde(ctx);
    const m = A.modules.sante, valideur = m && m._moteur && typeof m._moteur.estValideur === 'function' ? !!m._moteur.estValideur(ctx, ctx.utilisateur || {}) : U.direction;
    const dess = () => {
      const auj = duAujourdhui(ec.a_faire);
      el.innerHTML = `<div class="s6 s6-accueil"><h2>Diagnostic et soins</h2>${msgHtml()}
        ${ses.map(o => { const d = o.D, c = d.session ? caseDe(P, d.session.case) : null, a = c ? P.arbres[arbreIdDe(P, c.id)] : null;
          return `<div class="s6-li s6-li-bleu"><span><b>${escS(d.mode === 'T' ? 'Fiche ' + d.fiche : d.numero)}</b> · en cours<small>${escS(d.carte ? 'carte ' + d.carte : (a ? a.titre : '') + (c && c.n ? ' · case ' + c.n : ''))} · ${escS(quand(new Date(o.maj).toISOString()))}</small></span>
            <button type="button" class="btn p" data-a="reprise" data-c="${escS(o.cle)}">Reprendre</button></div>`; }).join('')}
        <button type="button" class="s6-rep principal" data-a="nouveau">+ Nouveau diagnostic</button>
        ${auj.length ? `<h3>À continuer aujourd'hui</h3>${auj.map(x => `<button type="button" class="s6-li s6-li-${new Date(x.prevu) < new Date() ? 'orange' : 'jaune'}" data-a="soin" data-c="${escS(x.soin)}"><span><b>${escS(x.animal)}</b> · ${escS(x.produit_nom || '')} · ${escS(x.n + (x.nb ? '/' + x.nb : ''))}<small>${escS(quand(x.prevu))}${x.dose_texte ? ' · ' + escS(x.dose_texte) : ''}</small></span><i aria-hidden="true">›</i></button>`).join('')}` : ''}
        ${(ec.attend_velage || []).length ? `<details class="s6-listes s6-taries"><summary>Taries : lait à calculer au vêlage (${ec.attend_velage.length})</summary>${ec.attend_velage.map(x => `<button type="button" class="s6-li" data-a="soin" data-c="${escS(x.soin)}"><span><b>${escS(x.animal)}</b> · ${escS(x.produit_nom || '')}<small>traitée ${escS(quand(x.traite_le))}</small></span><i aria-hidden="true">›</i></button>`).join('')}</details>` : ''}
        ${listesHtml()}
        ${ec.lait_jete.length ? `<h3>Lait jeté</h3>${ec.lait_jete.map(x => `<div class="s6-li"><span><b>${escS(x.animal)}</b> jusqu'à ${escS(x.fin_texte || quand(x.fin, false))}</span></div>`).join('')}` : ''}
        <div class="s6-liens">
          <button type="button" class="btn" data-a="aller" data-c="vaches_voir">Bovins à consulter</button>
          <button type="button" class="btn" data-a="v05" data-c="revoir">Contrôles à revoir</button>
          <button type="button" class="btn" data-a="v05" data-c="photos">Photos</button>
          ${valideur ? '<button type="button" class="btn" data-a="v05" data-c="valider">À valider</button><button type="button" class="btn" data-a="v05" data-c="horizon">Horizon</button><button type="button" class="btn" data-a="v05" data-c="efficacite">Efficacité</button>' : ''}
        </div></div>`;
      el.dataset.ecran = 'accueil';
    };
    dess();
    enCours(ctx).then(r => { ec = r; if (!D && el.querySelector('.s6-accueil')) dess(); }).catch(() => {});
    if (paquetV7(P)) stockRelire(ctx).then(o => { if (o && o.listes && !D && el.querySelector('.s6-accueil')) dess(); });
  }
  /* nouveau diagnostic : numéro + quel animal */
  function nouveauDiag() {
    D = null;
    el.innerHTML = `<div class="s6 s6-nouveau">${haut('Nouveau', 'accueil')}<h2 class="s6-q">Quel animal ?</h2>
      <label class="s6-mes"><span>Numéro</span><input type="text" inputmode="numeric" autocomplete="off" data-q="numero" placeholder="ex. 3550"></label>
      <div class="s6-reps">${['vache', 'genisse', 'veau'].map(c => `<button type="button" class="s6-rep" data-a="nouveau_go" data-c="${c}">${escS(majuscule(CAT_AFF[c]))}</button>`).join('')}</div>
      <p class="s6-aide">Le diagnostic commence toujours par l'urgence.</p></div>`;
    el.dataset.ecran = 'nouveau';
    setTimeout(() => { const i = el.querySelector('[data-q=numero]'); try { if (i) i.focus({preventScroll: true}); } catch (e) { /* rien */ } }, 0);
  }

  /* ---------- sans paquet (1re ouverture sans réseau) ---------- */
  function sansPaquet() {
    el.innerHTML = `<div class="s6 s6-sans"><h2>Santé</h2><div class="alert w"><b>Il faut du réseau une première fois</b> pour recevoir l'encyclopédie santé sur ce téléphone. Ensuite, tout marche sans réseau.</div>
      ${blocFormule(null)}${boutonsAppel(ctx, false)}<button type="button" class="s6-rep" data-a="recharger">Réessayer</button></div>`;
    el.dataset.ecran = 'sans_paquet';
    ACTIONS.recharger = () => { relirePaquet(ctx, {frais: true}).then(p => { if (p) { P = p; ouvrir(ctx.params || {}); } else sansPaquet(); }).catch(() => sansPaquet()); };
  }

  /* =================== les touches =================== */
  const ACTIONS = {
    retour: () => {
      if (!D) return accueil();
      if (D.ecran === 'question' || D.ecran === 'carte' || D.ecran === 'blocage') return reculerCarte();
      if (D.ecran === 'fiche') return accueil();
      if (D.ecran === 'hypo') return fermerHypo();
      return reculer();
    },
    accueil: () => { if (D) sauver(); accueil(); },
    couchee: () => {
      if (!D || !D.session) return;
      const ancien = D.session;
      let n;
      try { n = S6.moteur.couchee(P, ancien, {animal: contexte().animal, utilisateur: {prenom: U.prenom}, reglages: reglagesV6(ctx), maintenant: isoLocal()}); }
      catch (e) { MSG = e.message || String(e); return dessiner(); }
      trace('abandonne');                                            // l'ancien diagnostic reste dans la trace
      D.session = n; D.carte = null; D.fin = null; D.reponses = {}; D.hypo = {fait: true}; D.ecran = 'case'; MSG = '';
      avancer();
    },
    hypo_voir: b => { D.hypo = {id: b.dataset.c}; D.ecran = 'hypo'; sauver(); dessiner(); },
    hypo_autre: () => { D.hypo = {liste: true}; D.ecran = 'hypo'; sauver(); dessiner(); },
    hypo_passer: () => fermerHypo(),
    hypo_ex: b => { D.hypo.ex = Number(b.dataset.i); D.hypo.q = null; sauver(); dessiner(); },
    hypo_q: b => { D.hypo.q = Number(b.dataset.i); sauver(); dessiner(); },
    hypo_go: () => {
      const t = S6.hypotheses.tableau(compl(), D.hypo.id), r = t && S6.hypotheses.lire(t, D.hypo.ex, D.hypo.q);
      if (r && r.vers) allerHypo(r.vers, 'hypothèse ' + t.id + ' : ' + r.resultat);
    },
    hypo_gangrene: () => allerHypo('A-1.10/02', 'quartier froid ou violacé'),
    prelever: () => {
      const p = prelevementPropose(D.carte);
      if (!p) return;
      sauver();
      ctx.aller('prelevements', {animal: D.numero, quartier: (D.quartiers && D.quartiers[0]) || p.quartier, motif: p.motif});
    },
    appeler: b => { const z = el.querySelector('.s6-appels'); if (!z) return; z.hidden = !z.hidden; b.setAttribute('aria-expanded', String(!z.hidden)); },
    message_urgent: async b => {
      b.disabled = true;
      const quoi = D ? (D.mode === 'T' ? 'fiche ' + D.fiche : D.numero + (D.carte ? ' (carte ' + D.carte + ')' : '')) : 'santé';
      const n = await prevenirDirection(ctx, 'URGENT santé : ' + quoi + '. ' + U.prenom + ' a besoin de toi. Rappelle-le.', 'sante', true);
      const z = b.parentNode.querySelector('.s6-appels-msg') || el.querySelector('.s6-appels-msg');
      if (z) z.innerHTML = `<div class="alert o">${n ? 'Message envoyé à ' + escS(directionPrenoms(ctx).filter(p => normS(p) !== normS(U.prenom)).join(' et ')) + '.' : 'Message pas envoyé : appelle.'}</div>`;
    },
    rep: b => {
      const k = M.courant(), c = k && k.case; if (!c) return;
      const r = b.dataset.r, pr = k.propose && k.propose.frais !== false ? k.propose : null, S = SRC();
      const src = pr ? (pr.r === r ? S.HORIZON_CONFIRME : S.HORIZON_CORRIGE) : S.SALARIE;
      MSG = '';
      try { M.repondre(r, src); } catch (e) { MSG = e.message || String(e); return dessiner(); }
      avancer();
    },
    mesures: () => {
      const k = M.courant(), c = k && k.case; if (!c) return;
      const v = {}, bornes = (S6.C && S6.C.MESURES) || {};
      for (const i of el.querySelectorAll('[data-mes]')) {
        const key = i.dataset.mes, x = numS(i.value), b = bornes[key] || {};
        if (x === null) { MSG = 'Écris : ' + (b.titre || key).toLowerCase() + '.'; return dessiner(); }
        if ((b.min !== undefined && x < b.min) || (b.max !== undefined && x > b.max)) { MSG = (b.titre || key) + ' : entre ' + frN(b.min) + ' et ' + frN(b.max) + ' ' + (b.unite || '') + '.'; return dessiner(); }
        v[key] = x;
      }
      Object.keys(v).forEach(key => { D.etat[key] = v[key]; });
      MSG = '';
      try { M.repondre('', SRC().MESURE, v); } catch (e) { MSG = e.message || String(e); return dessiner(); }
      avancer();
    },
    cible: b => { MSG = ''; D.fin = null; try { M.choisir(b.dataset.c); } catch (e) { MSG = e.message || String(e); return dessiner(); } avancer(); },
    carte: b => ouvrirCarte(b.dataset.c),
    terminer: () => {
      if (D.mode === 'T') {
        trace('fini');
        const f = D.fin || M.fin() || {}, d = D;
        Promise.resolve().then(() => ctx.api(ACT('TROUPEAU_SUIVI'), {_ecriture: true, _id: uid('f'), alerte: d.alerte || '', fiche: d.fiche, session: d.session, fin: {type: f.type || 'fin', case: f.case || d.session.case}})).catch(() => {});
        oublier(d);
        const tr = ctx.voit && ctx.voit('troupeau');
        el.innerHTML = `<div class="s6">${haut('Fiche ' + d.fiche, 'accueil')}<div class="alert o">Fiche ${escS(d.fiche)} suivie : c'est noté.</div>
          ${d.retourA ? `<button type="button" class="s6-rep principal" data-a="retour_a" data-c="${escS(d.retourA)}">Revenir au diagnostic de ${escS(d.retourA)}</button>` : ''}
          <button type="button" class="s6-rep" data-a="aller" data-c="${tr ? 'troupeau' : 'vaches_voir'}">${tr ? 'Santé du troupeau' : 'Bovins à consulter'}</button></div>`;
        el.dataset.ecran = 'fiche_T_finie';
        D = null; return;
      }
      trace('fini'); oublier(); D = null; COURANT = null;
      ctx.aller(ctx.voit && !ctx.voit('vaches_voir') ? 'sante' : 'vaches_voir', {});
    },
    /* une fiche du troupeau depuis le diagnostic d'un animal : notée dans la trace, ouverte à part ; on revient à l'animal après */
    fiche_t: b => {
      const num = D.numero;
      try { M.choisir(b.dataset.c); } catch (e) { /* trace seulement */ }
      trace('en_cours'); sauver(); COURANT = null;
      demarrerT(b.dataset.t || b.dataset.c, '', num);
    },
    retour_a: b => { const o = sessionsEnCours(ctx).find(x => x.D.mode === 'A' && String(x.D.numero) === b.dataset.c); if (o) reprendre(o); else accueil(); },
    /* questions de sécurité */
    q_oui: () => repondreQuestion(QS[0].fait, true),
    q_non: () => repondreQuestion(QS[0].fait, false),
    q_choix: b => { let v; try { v = JSON.parse(b.dataset.v); } catch (e) { v = b.dataset.v; } if (QS[0].fait === 'animal.categorie') D.cat = catDe(v); repondreQuestion(QS[0].fait, v); },
    q_vite: b => repondreQuestion(QS[0].fait, numS(b.dataset.v)),
    q_nombre: () => { const x = numS((el.querySelector('[data-q=nombre]') || {}).value); if (x === null || x < 0) { MSG = 'Écris un nombre.'; return dessiner(); } repondreQuestion(QS[0].fait, x); },
    poids: b => {
      const x = numS((el.querySelector('[data-q=poids]') || {}).value), bo = ((S6.C && S6.C.MESURES) || {}).poids_kg || {min: 20, max: 1200};
      if (x === null || x < bo.min || x > bo.max) { MSG = 'Poids entre ' + bo.min + ' et ' + bo.max + ' kg.'; return dessiner(); }
      if (b.dataset.s === 'pese') D.reponses['animal.poids_source'] = 'pese'; else delete D.reponses['animal.poids_source'];
      repondreQuestion('animal.poids_kg', x);
    },
    poids_vite: b => { delete D.reponses['animal.poids_source']; repondreQuestion('animal.poids_kg', numS(b.dataset.v)); },
    changer_poids: () => { if (D.animal) D.animal = Object.assign({}, D.animal, {poids_kg: null, poids_source: null}); delete D.reponses['animal.poids_kg']; delete D.reponses['animal.poids_source']; D.ordre = (D.ordre || []).filter(f => f !== 'animal.poids_kg'); calculer(); sauver(); dessiner(); },
    quartier: b => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('propose', on); },
    quartiers_ok: () => {
      const l = [...el.querySelectorAll('[data-a=quartier][aria-pressed=true]')].map(x => x.dataset.v);
      if (!l.length) { MSG = 'Touche le ou les quartiers atteints.'; return dessiner(); }
      D.quartiers = l; D.quartiersRobot = false; D.ordre.push('_quartiers'); MSG = ''; calculer(); sauver(); dessiner();
    },
    changer_quartier: () => { D.quartiers = null; D.quartiersRobot = false; D.ordre = (D.ordre || []).filter(f => f !== '_quartiers'); calculer(); sauver(); dessiner(); },
    lu: b => { D.lus[b.dataset.c] = true; sauver(); dessiner(); },
    voie: b => { D.voies = D.voies || {}; D.voies[b.dataset.l] = D.voies[b.dataset.l] === b.dataset.v ? undefined : b.dataset.v; calculer(); sauver(); dessiner(); },
    /* « plusieurs lignes pour le même produit : garder celle qui correspond » (S6.doses) */
    garder: b => { const l = String(b.dataset.c || '').split('|'), garde = b.dataset.g; D.exclues = (D.exclues || []).concat(l.filter(x => x !== garde)); D.lus = {}; calculer(); sauver(); dessiner(); },
    revoir_robot: b => { D.carte = null; D.choix = {}; D.lus = {}; D.quartiers = null; D.quartiersRobot = false; D.ordre = []; D.reponses = {}; reculer(b.dataset.c); },
    deuxieme: () => {
      const l1 = lignesRetenues().filter(l => l.choix === 1);
      const carte = P.cartes[D.carte] || {}, groupes = (carte.lignes || []).filter(l => Number(l.choix) === 2 && l.groupe).map(l => l.groupe);
      if (groupes.length) groupes.forEach(g => { D.choix[g] = 2; });
      else if (l1.length <= 1) { if (l1[0] && l1[0].produit) D.choix[l1[0].produit] = 2; else D.choix._2 = 2; }
      else return choisirImpossible(l1);
      D.lus = {}; calculer(); sauver(); dessiner();
    },
    impossible: b => { D.choix[b.dataset.c] = 2; D.lus = {}; calculer(); sauver(); dessiner(); },
    eu: async b => {
      D.appel = {a_repondu: b.dataset.v, quand: isoLocal()}; sauver(); dessiner();
      await prevenirDirection(ctx, D.numero + ' : carte ' + D.carte + ' bloquée pour ' + U.prenom + ' (' + autres().map(x => x.regle).filter(Boolean).join(', ') + '). ' + U.prenom + ' t\'a appelé. À valider par toi.', 'sante?carte=' + encodeURIComponent(D.carte) + '&numero=' + encodeURIComponent(D.numero), false);
      trace('en_cours');
    },
    preparer: async b => {
      b.disabled = true;
      const n = await prevenirDirection(ctx, D.numero + ' : carte ' + D.carte + ' (' + ((P.cartes[D.carte] || {}).nom || '') + '). Geste réservé à faire par toi. Préparé par ' + U.prenom + '.', 'sante?carte=' + encodeURIComponent(D.carte) + '&numero=' + encodeURIComponent(D.numero), false);
      MSG = n ? 'Kevin et Xavier sont prévenus. Prépare le matériel.' : 'Message pas envoyé : appelle.'; trace('en_cours'); sauver(); dessiner();
    },
    valider: b => valider(b),
    /* v7 */
    pas_trouve: b => {
      if (Date.now() - (D.touche || 0) < 1000) return;                         // deux touches rapides : une seule (le bouton suivant a pris la place)
      D.touche = Date.now();
      const p = b.dataset.p;
      dire({type: 'pas_trouve', produit: p});
      passer(p, 'pas_trouve'); MSG = 'Xavier est prévenu.' + (suivantTrouve() ? ' Voici le suivant.' : ''); sauver(); dessiner();
    },
    forcer: b => { const k = b.dataset.b; D.ordre.push('_force:' + k + ':' + String(D.force[k] || '').replace(/:/g, '~')); D.force[k] = b.dataset.c; D.lus = {}; MSG = ''; calculer(); sauver(); dessiner(); },
    pas_disponibles: () => repondreQuestion('etat.direction_absente', true),
    date_ok: () => {
      const x = D.peremption, j = dateLue(); if (!x) return dessiner();
      if (!j) { MSG = 'Choisis le mois et l\'année.'; return ecranPeremption(); }
      MSG = ''; D.peremption = null;
      const bonne = j >= aujourdhuiJour();
      dire(Object.assign({type: 'peremption', produit: x.produit, date: j}, x.fiche ? {soin: D.soin} : {}));
      if (bonne) retenirDate(ctx, P, x.produit, j);
      if (x.fiche) {                                                          // depuis la fiche de soin
        if (!bonne) return changerSoin(x.produit, 'perime');
        D.manque = false; MSG = 'Cette date est encore bonne : le soin continue.'; return dessiner();
      }
      D.ecran = 'carte';
      if (bonne) return valider(null);
      passer(x.produit, 'perime'); MSG = 'Mets-le de côté. Xavier est prévenu.'; sauver(); dessiner();
    },
    date_illisible: () => {
      const x = D.peremption; if (!x) return dessiner();
      dire(Object.assign({type: 'illisible', produit: x.produit}, x.fiche ? {soin: D.soin} : {}));
      retenirDate(ctx, P, x.produit, null); D.peremption = null; MSG = '';
      return x.fiche ? dessiner() : valider(null);
    },
    fiche_manque: () => { D.manque = true; dessiner(); },
    fiche_changer: b => {
      const p = b.dataset.p;
      if (b.dataset.r !== 'perime') { b.disabled = true; dire({type: 'pas_trouve', produit: p, soin: D.soin}); return changerSoin(p, 'pas_trouve'); }
      /* périmé : on lit la date, envoyée telle qu'elle est écrite sur le produit */
      D.peremption = {produit: p, nom: ((P.produits || {})[p] || {}).nom || 'le produit', fiche: true}; MSG = ''; ecranPeremption();
    },
    pharmacie: b => ctx.aller('pharmacie', {onglet: b.dataset.c}),
    coche: b => { D.coches = D.coches || {}; D.coches[b.dataset.c] = b.checked;
      if (b.dataset.c === 'horizon') soinMaj(D.soin, x => { if (!(x.faits || []).length) x.saisi_horizon = b.checked; });
      if (!b.checked) { if (b.dataset.c === 'horizon') { D.coches.traite = false; D.coches.marque = false; } if (b.dataset.c === 'traite') D.coches.marque = false; } sauver(); dessiner(); },
    c_est_fait: b => cestFait(b),
    suite: () => {
      /* protocole avec une suite : on continue l'arbre après la carte */
      const k = M.courant(), c = k && k.case;
      D.carte = null; D.soin = null; D.fin = null; D.quartiers = null; D.ordre = []; D.reponses = {}; MSG = '';
      const mob = c ? optionsDe(k, c).filter(o => o.action !== 'ouvrir' && o.genre !== 'reponse') : [];
      if (mob.length === 1) { try { M.choisir(mob[0].vers, SRC().AUTO); } catch (e) { MSG = e.message || String(e); } return avancer(); }
      D.ecran = 'case'; D.fin = M.fin(); sauver(); dessiner();
    },
    fin_soin: () => { if (D) { trace('fini'); oublier(); } D = null; COURANT = null; ctx.aller(ctx.voit && !ctx.voit('vaches_voir') ? 'sante' : 'vaches_voir', {}); },
    reprise: b => { const o = sessionsEnCours(ctx).find(x => x.cle === b.dataset.c); if (o) reprendre(o); else accueil(); },
    nouveau: () => nouveauDiag(),
    nouveau_go: b => { const n = String((el.querySelector('[data-q=numero]') || {}).value || '').trim(); if (!n) { const z = el.querySelector('.s6-aide'); if (z) z.textContent = 'Écris le numéro.'; return; } const o = sessionsEnCours(ctx).find(x => x.D.mode === 'A' && String(x.D.numero) === n); const go = () => demarrerA({numero: n, cat: b.dataset.c, source: 'manuel'}); if (o) proposerReprise(o, go); else go(); },
    soin: b => ecranSoin(b.dataset.c),
    aller: b => ctx.aller(b.dataset.c, {}),
    v05: b => ctx.aller('sante', {onglet: b.dataset.c})
  };
  function choisirImpossible(l1) {
    el.innerHTML = `<div class="s6">${haut(titreAnimal())}<h2 class="s6-q">Quel produit est impossible ?</h2>
      <div class="s6-reps">${l1.map(l => `<button type="button" class="s6-rep" data-a="impossible" data-c="${escS(l.produit || l.ligne)}">${escS(l.produit_nom || l.produit)}</button>`).join('')}</div>
      <button type="button" class="s6-rep" data-a="retour_carte">Retour à la carte</button></div>`;
    ACTIONS.retour_carte = () => dessiner();
  }
  el.addEventListener('click', e => {
    if (!actif()) return;
    const b = e.target.closest('[data-a]'); if (!b || !el.contains(b)) return;
    if (b.tagName === 'INPUT') return;   // les cases à cocher passent par « change »
    const f = ACTIONS[b.dataset.a]; if (!f) return;
    e.preventDefault();
    try { const r = f(b); if (r && typeof r.catch === 'function') r.catch(x => { MSG = x.message || String(x); dessiner(); }); }
    catch (x) { console.warn('Santé v6 :', x); MSG = x.message || String(x); dessiner(); }
  });
  el.addEventListener('change', e => { if (!actif()) return; const b = e.target.closest('input[type=checkbox][data-a]'); if (b && ACTIONS[b.dataset.a]) ACTIONS[b.dataset.a](b); });
  el.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !actif()) return;
    const i = e.target.closest('input'); if (!i) return;
    const l = [...el.querySelectorAll('[data-mes]')], k = l.indexOf(i);
    if (k >= 0 && l[k + 1] && !l[k + 1].value.trim()) { e.preventDefault(); l[k + 1].focus(); return; }
    const b = el.querySelector('[data-a=mesures],[data-a=q_nombre],[data-a=poids]');
    if (b) { e.preventDefault(); b.click(); }
  });
  return {ouvrir, complementsArrives: () => { if (actif() && D && D.ecran === 'case') dessiner(); }, sansPaquet, accueil};
}

/* =====================================================================
   DÉMO : actions sante.v6_* (ajoutées à ARVORIK.modules.sante.demo). Paquet INVENTÉ (S6.DEMO_PAQUET, sante6/demo.js),
   animaux de la liste de démo d'integres.js. Rien n'est envoyé ; l'état vit le temps de l'onglet.
   ===================================================================== */
const DEMO_MEM = {soins: [], traces: [], registre: [], seme: false, stock: null, dites: []};
/* « &v7=1 » dans l'adresse : paquet et stock v7 inventés ; sans lui, la démo d'aujourd'hui, inchangée */
const demoV7 = () => { let q = ''; try { q = new URLSearchParams(location.search).get('v7') || ''; } catch (e) { q = ''; } return q === '1' && !!S6.DEMO_PAQUET_7; };
const demoBrut = () => demoV7() ? S6.DEMO_PAQUET_7 : S6.DEMO_PAQUET;
function demoStock() { if (!DEMO_MEM.stock) DEMO_MEM.stock = JSON.parse(JSON.stringify(S6.DEMO_STOCK || null)); return DEMO_MEM.stock; }
function demoUtil(ctx) {
  const u = (ctx && ctx.utilisateur) || {};
  return {prenom: u.prenom || 'démo', role: u.role || 'salarie', direction: !!(S6.C && S6.C.direction && S6.C.direction(reg(ctx, 'sante.v6.direction', ''), u.prenom, u.role))};
}
function demoLigneListe(numero) {
  try { const j = A.demoLegacy && A.demoLegacy.jour ? A.demoLegacy.jour({}, {prenom: 'démo', role: 'kevin'}) : null; const s = (j && j.sante) || {}; const v = [].concat(s.vaches || [], s.suivi || []).find(x => String(x.numero) === String(numero)) || null; return v ? Object.assign({genere: s.genere}, v) : null; } catch (e) { return null; }
}
function demoPaquetPrepare() { try { return S6.paquet.preparer(S6.DEMO_PAQUET, {}); } catch (e) { return S6.DEMO_PAQUET; } }
/* un soin de démo déjà commencé hier (inventé), pour voir « À continuer aujourd'hui » et « Lait jeté » dès l'ouverture */
function demoSemer() {
  if (DEMO_MEM.seme || !S6.DEMO_PAQUET || !S6.doses || demoV7()) return;
  DEMO_MEM.seme = true;
  try {
    const P = demoPaquetPrepare(), code = Object.keys(P.cartes || {}).find(c => (P.cartes[c].lignes || []).some(l => Number(l.nb) > 1 && l.verifie_pdf && !l.a_completer && (l.qui || []).includes('salarie_forme')));
    if (!code) return;
    const hier = new Date(); hier.setDate(hier.getDate() - 1); hier.setHours(8, 0, 0, 0);
    const an = Object.assign(animalVide('3550', 'vache', 'horizon'), {poids_kg: 650, poids_source: 'horizon', gestante: false, au_robot: true});
    const ctxS = {animal: an, etat: {}, en_cours: [], maintenant: isoLocal(hier), utilisateur: {prenom: 'Alexis', role: 'salarie', direction: false, forme: {injection: true, intramammaire: true, voie_orale: true}}, reglages: {}, reponses_securite: {}};
    const pr = S6.doses.prescrire(P, code, ctxS, {debut: isoLocal(hier), quartiers: ['ARD']});
    const admins = [];
    (pr.lignes || []).filter(l => l.etat === 'ok').forEach(l => { const a = (l.administrations || [])[0]; if (a) admins.push({ligne: l.ligne, n: 1, fait_le: a.prevu || isoLocal(hier)}); });
    DEMO_MEM.soins.push({id: 's_demo3550', numero: '3550', categorie: 'vache', carte: code, carte_nom: P.cartes[code].nom, prenom: 'Alexis', cree_le: isoLocal(hier), prescription: pr,
      quartiers: ['ARD'], au_robot: true, faits: admins, statut: 'en cours', fin: S6.doses.delais(pr, admins, isoLocal()), controles: []});
  } catch (e) { console.warn('Santé v6 démo :', e); }
}
function demoPrevues(s) {
  const l = [], pr = s.prescription || {};
  if (s.statut !== 'en cours') return l;
  (pr.lignes || []).filter(x => ['ok', 'texte', 'reserve', 'a_completer'].includes(x.etat) && !(s.reservees || []).includes(x.ligne)).forEach(x => {
    const adm = (x.administrations || []).length ? x.administrations : [{n: 1, prevu: s.cree_le}];
    adm.forEach(a => {
      if ((s.faits || []).some(f => f.ligne === x.ligne && Number(f.n) === Number(a.n))) return;
      const prevu = a.prevu || s.cree_le;
      l.push({soin: s.id, animal: s.numero, categorie: s.categorie, carte: s.carte, carte_nom: s.carte_nom, ligne: x.ligne, produit: x.produit, produit_nom: x.produit_nom,
        n: a.n, nb: adm.length, prevu, dose_texte: doseAffichee(x), quantite: x.quantite, unite: x.unite, voie: x.voie,
        points_texte: x.points ? x.points.texte : '', quartiers: x.par === 'quartier' ? s.quartiers || null : null, au_robot: s.au_robot, en_retard: new Date(prevu).getTime() < Date.now() - 2 * 3600e3});
    });
  });
  return l;
}
S6.demo = {
  v6_paquet: (d, ctx) => {
    if (!S6.DEMO_PAQUET) throw new Error('Mode démo : encyclopédie santé de démo absente (sante6/demo.js).');
    const u = demoUtil(ctx), role = u.direction ? 'direction' : 'salarie', v = String(demoBrut().version || 'demo') + '-' + role;
    if (d && d.version === v) return {inchange: true, version: v, paquet_version: v, role};
    const R = {'sante.v6.dose_reservee_visible': reg(ctx, 'sante.v6.dose_reservee_visible', false)};
    return {paquet: role === 'direction' ? JSON.parse(JSON.stringify(demoBrut())) : S6.paquet.filtrer(demoBrut(), 'salarie', R), version: v, paquet_version: v, role};
  },
  v6_animal: d => {
    demoSemer();
    const l = demoLigneListe((d || {}).numero), an = l ? S6.horizon.animal(l, {genere: l.genere, maintenant: isoLocal()}) : null;
    const en = [];
    DEMO_MEM.soins.filter(s => String(s.numero) === String((d || {}).numero)).forEach(s => (s.faits || []).forEach(f => {
      const lp = ((s.prescription || {}).lignes || []).find(x => x.ligne === f.ligne); if (!lp) return;
      const prod = ((S6.DEMO_PAQUET || {}).produits || {})[lp.produit] || {};
      en.push({produit: lp.produit, classes: prod.classes || [], quantite: lp.quantite, unite: lp.unite, quand: f.fait_le, soin: s.id, source: 'appli'});
    }));
    return {trouve: !!an, animal: an, en_cours: en, soins: DEMO_MEM.soins.filter(s => String(s.numero) === String((d || {}).numero)).map(s => ({id: s.id, carte: s.carte, cree_le: s.cree_le, statut: s.statut}))};
  },
  v6_trace: d => { DEMO_MEM.traces.unshift(d.session); DEMO_MEM.traces.length = Math.min(DEMO_MEM.traces.length, 30); return {enregistre: true}; },
  v6_valider: (d, ctx) => {
    demoSemer();
    if (DEMO_MEM.soins.some(s => s.id === d.id)) return {enregistre: true, id: d.id, doublon: true, bloquants: [], ecarts: [], controles: [], fin: (DEMO_MEM.soins.find(s => s.id === d.id) || {}).fin};
    const P = demoBrut(), carte = (P.cartes || {})[d.carte] || {};
    const pr = d.prescription || {}, u = demoUtil(ctx);
    const jours = (carte.controles || []).length ? carte.controles.map(c => c.j) : listeS(reg(ctx, 'sante.suivi.jours_defaut', '1 ; 3')).map(Number).filter(n => n > 0);
    const controles = jours.map(j => { const x = new Date(); x.setDate(x.getDate() + j); return {j, date: x.toISOString().slice(0, 10)}; });
    const s = {id: d.id, numero: (d.animal || {}).numero, categorie: (d.animal || {}).categorie, carte: d.carte, carte_nom: carte.nom || '', prenom: u.prenom, cree_le: d.valide_le, prescription: pr,
      quartiers: d.quartiers || null, au_robot: (d.animal || {}).au_robot !== false && (d.animal || {}).categorie !== 'veau', faits: [], statut: carte.statut === 'appel_seul' || !(carte.lignes || []).length ? 'fini' : 'en cours', fin: pr.fin, controles, reservees: []};
    DEMO_MEM.soins.unshift(s);
    /* comme le serveur : le soin v6 est aussi écrit pour « À revoir » (contrôles Mieux / Pareil / Pire) */
    try { const m = A.modules.sante, f = m && m.demo && m.demo.soin; if (typeof f === 'function') f({id: d.id, date: String(d.valide_le).slice(0, 10), animal: s.numero, categorie: s.categorie, probleme_nom: s.carte_nom, fiche: d.carte, fiche_titre: s.carte_nom, produit_donne: (pr.lignes || []).filter(l => l.etat !== 'hors_condition').map(l => l.produit_nom).join(' + '), dose: (pr.lignes || []).filter(l => l.etat === 'ok').map(l => doseAffichee(l)).join(' + '), delai_lait: pr.fin && pr.fin.lait ? pr.fin.lait.texte : '', controles}, ctx); } catch (e) { /* démo v0.5 absente */ }
    return {enregistre: true, id: d.id, bloquants: [], ecarts: [], controles, fin: pr.fin || {lait: null, viande: null}};
  },
  v6_administration: (d, ctx) => {
    demoSemer();
    const s = DEMO_MEM.soins.find(x => x.id === d.soin);
    if (!s) return {enregistre: true, fin: null, reste: 0};
    if (Number(d.n) === 1 && s.au_robot && !d.saisi_horizon) throw new Error("D'abord : saisis le traitement dans Horizon (le robot sépare le lait).");
    const tot = S6.doses.tropTot(((s.prescription || {}).lignes || []).find(l => l.ligne === d.ligne) || {}, d.n, s.faits, d.fait_le);
    if (tot) throw new Error(tot.texte + " Rien n'est noté.");
    if (!(s.faits || []).some(f => f.ligne === d.ligne && Number(f.n) === Number(d.n))) s.faits.push({ligne: d.ligne, n: Number(d.n), fait_le: d.fait_le});
    const lp = ((s.prescription || {}).lignes || []).find(l => l.ligne === d.ligne) || {};
    DEMO_MEM.registre.unshift({date: String(d.fait_le).slice(0, 10), heure: String(d.fait_le).slice(11, 16), animal: s.numero, carte: s.carte, produit: lp.produit_nom || '', quantite: d.quantite, unite: d.unite, fait_par: demoUtil(ctx).prenom, saisi_horizon: !!d.saisi_horizon, soin: s.id, n: d.n});
    const reste = demoPrevues(s).length;
    s.fin = S6.doses.delais(s.prescription, s.faits, isoLocal());
    if (!reste) s.statut = 'fini';
    return {enregistre: true, fin: s.fin, reste, stock: null};
  },
  v6_arreter: (d, ctx) => {
    const s = DEMO_MEM.soins.find(x => x.id === d.soin);
    if (!demoUtil(ctx).direction && !(s && s.prenom === demoUtil(ctx).prenom)) throw new Error('Réservé à Kevin ou Xavier.');   // comme le serveur
    if (s) { s.statut = 'arrêté'; s.prescription = Object.assign({}, s.prescription, {arrete: true}); s.fin = S6.doses.delais(s.prescription, s.faits, isoLocal()); }
    return {enregistre: true};
  },
  v6_en_cours: () => {
    demoSemer();
    const aFaire = [].concat(...DEMO_MEM.soins.map(demoPrevues)).sort((a, b) => new Date(a.prevu) - new Date(b.prevu));
    const finQ = f => f && (f.prevue || f.au_moins);
    const lait = DEMO_MEM.soins.filter(s => s.statut !== 'arrêté' && s.fin && finQ(s.fin.lait) && new Date(finQ(s.fin.lait)) > new Date()).map(s => ({animal: s.numero, fin: finQ(s.fin.lait), fin_texte: s.fin.lait.texte, soin: s.id, carte: s.carte}));
    const viande = DEMO_MEM.soins.filter(s => s.fin && s.fin.viande && s.fin.viande.prevue && new Date(s.fin.viande.prevue) > new Date()).map(s => ({animal: s.numero, fin: s.fin.viande.prevue, fin_texte: s.fin.viande.texte, soin: s.id, carte: s.carte}));
    const attend = DEMO_MEM.soins.filter(s => s.statut !== 'arrêté' && s.fin && s.fin.lait && s.fin.lait.attend === 'velage').map(s => ({animal: s.numero, soin: s.id, carte: s.carte, produit_nom: ((s.prescription || {}).lignes || []).filter(l => l.etat !== 'hors_condition').map(l => l.produit_nom).join(', '), traite_le: s.cree_le, texte: s.fin.lait.texte || ''}));
    return {a_faire: aFaire, lait_jete: lait, viande, attend_velage: attend, recents: DEMO_MEM.soins.slice(0, 10).map(s => ({id: s.id, soin: s.id, animal: s.numero, carte: s.carte, carte_nom: s.carte_nom, statut: s.statut, cree_le: s.cree_le}))};
  },
  v6_stock: (d, ctx) => {
    if (!demoV7()) return {stock: null, listes: null};
    const st = JSON.parse(JSON.stringify(demoStock())), nom = p => ((st.produits || {})[p] || {}).nom || p;
    const zero = Object.keys(st.produits || {}).filter(p => st.produits[p].stock === 0);
    return {stock: st, listes: demoUtil(ctx).direction ? {recompter: DEMO_MEM.dites.filter(x => x.type === 'pas_trouve').map(x => ({produit: x.produit, base_id: '', nom: nom(x.produit), raisons: ['pas trouvé (démo)']})),
      commander: zero.map(p => ({produit: p, base_id: st.produits[p].base_id, nom: nom(p), stock: 0, unite: st.produits[p].unite, cartes: [], commandee_le: ''}))} : null};
  },
  v6_date_produit: d => {
    DEMO_MEM.dites.push({produit: d.produit, type: d.type, date: d.date || '', soin: d.soin || '', carte: d.carte || ''});
    const e = (demoStock().produits || {})[d.produit], perime = d.type === 'peremption' && d.date < isoLocal().slice(0, 10);
    if (e && d.type === 'peremption' && !perime) e.perime_le = d.date;
    return {enregistre: true, perime, previens: d.type === 'peremption' && !perime ? [] : ['Xavier'], produit: e || null};
  },
  v6_velage: d => {
    const s = DEMO_MEM.soins.find(x => x.id === d.soin);
    if (!s) return {enregistre: true, fin: {lait: null, viande: null}};
    s.prescription = Object.assign({}, s.prescription, {velage: isoLocal(new Date(d.date + 'T23:59:00'))});
    s.fin = S6.doses.delais(s.prescription, s.faits, isoLocal());
    return {enregistre: true, fin: s.fin};
  },
  v6_registre: (d, ctx) => { if (!demoUtil(ctx).direction) throw new Error('Réservé à Kevin ou Xavier.'); return {lignes: DEMO_MEM.registre.filter(x => !d || !d.animal || String(x.animal) === String(d.animal))}; },
  v6_alertes: () => {
    demoSemer();
    const auj = new Date();
    return {alertes: DEMO_MEM.soins.filter(s => s.fin && s.fin.lait && s.fin.lait.prevue && memeJour(new Date(s.fin.lait.prevue), auj))
      .map(s => ({id: 's6_lait_' + s.id, module: 'sante', niveau: 'jaune', titre: s.numero + ' : fin du lait jeté aujourd\'hui à ' + new Date(s.fin.lait.prevue).getHours() + ' h', lien: 'sante?soin6=' + s.id}))};
  }
};

/* réglages de la santé v6 montrés à Kevin (Administration › Réglages), ajoutés au module sante s'il ne les déclare pas déjà */
const REGLAGES_V6 = {
  'sante.v6.ouvert_pour': {defaut: 'Kevin ; Xavier', titre: 'Santé v6 : pour qui (prénoms séparés par ; ; « tous » ; « non » = ancien écran pour tout le monde)'},
  'sante.v6.direction': {defaut: 'Xavier', titre: 'Santé v6 : qui voit tout et fait les gestes réservés, en plus de Kevin'},
  'sante.v6.formes': {defaut: '', defautTexte: 'vide = tous ceux qui ont l\'écran Santé (décision de Kevin du 20/12)', titre: 'Santé v6 : salariés formés par geste (JSON {"injection": [..], "intramammaire": [..], "voie_orale": [..]})'},
  'sante.v6.dose_reservee_visible': {defaut: false, titre: 'Santé v6 : montrer aux salariés la dose des gestes réservés à Kevin ou Xavier'},
  'sante.v6.arrondi_ml': {defaut: 0.5, titre: 'Santé v6 : arrondi des doses de 5 mL et plus (mL)'},
  'sante.v6.poids_age_max_j': {defaut: 60, titre: 'Santé v6 : un poids Horizon plus vieux que ces jours est redemandé'},
  'sante.v6.poids_defaut': {defaut: '', defautTexte: 'vide = aucun poids proposé', titre: 'Santé v6 : poids proposés à l\'écran « poids » (JSON {"vache": n, "genisse": n, "veau": n})'},
  'sante.v6.reprise_h': {defaut: 24, titre: 'Santé v6 : un diagnostic interrompu se reprend pendant ces heures'},
  'sante.v6.prerempli': {defaut: 'sauter', titre: 'Santé v6 : questions de l\'arbre que le robot connaît (donnée de moins de 24 h) : « sauter », « confirmer » (une touche) ou « calendrier » (seulement jours de lait, lactation, gestation, âge)'},
  'sante.v6.securite_robot': {defaut: 'confirmer', titre: 'Santé v6 : questions de sécurité : « confirmer » (le robot ne débloque jamais seul, il peut bloquer) ou « sauter » (la donnée du robot compte dans les deux sens)'},
  'sante.v6.mastigram_pour': {defaut: 'Xavier', titre: 'Santé v6 : plus utilisée depuis le 25/12 (test à la ferme retiré)'},
  'sante.v6.traite_recente_h': {defaut: 12, titre: 'Santé v6 : traite au robot depuis moins de … heures = « est-elle couchée ? » déjà répondue'}
};
function declarerReglages() {
  const m = A.modules.sante; if (!m) return;
  m.reglages = m.reglages || {};
  Object.keys(REGLAGES_V6).forEach(k => { if (!(k in m.reglages)) m.reglages[k] = Object.assign({}, REGLAGES_V6[k], {defaut: defV6(k) !== undefined && defV6(k) !== '' ? defV6(k) : REGLAGES_V6[k].defaut}); });
}
declarerReglages();
brancherDemo();
})();
