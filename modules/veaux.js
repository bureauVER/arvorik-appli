/* Module « Veaux » de l'appli Arvorik (v0.5).
   NICHES (v0.5), copie de l'onglet « Niches » de l'Excel « Veaux & cuve » (lu une fois par l'import Apps Script, jamais modifié) :
   - l'allée d'OUEST en EST (niche 1, 2, 3… un veau par niche ; repères silo, fumière ; cases box / appentis à plusieurs veaux) ;
   - par veau : n° de niche, n° du veau, date de naissance, jours de vie (calculés), sexe, race, couleur de robe, écornage + remarque,
     Rispoval, Bovigrip + rappel, Baycox, sevrage ; 1re buvée (initiales, Brix, litres, vacciné ou pas) ;
   - lait du jour calculé selon le PLAN LACTÉ (réglé par Kevin en haut de l'écran ; valeurs de départ = demande du 06/12/2026),
     avec la distinction PLE + additifs / lait entier + PLE / lait appentis, et les totaux du « taxi à lait » matin et soir ;
   - « Veau malade » : santé v6 ouverte et encyclopédie reçue → le même diagnostic que les vaches (TRAITER, ATTENDRE, APPELER) ;
     sinon, et derrière « Noter seulement » : signes, photo possible (jamais obligatoire), fiche santé, traitement, réhydratant,
     suivi mieux / pareil / pire, historique complet ; « + Un autre veau » : un veau qui n'est pas dans la liste ;
   - liste pas à jour : bandeau rouge, litres et alertes du calendrier cachés (Kevin peut les afficher quand même) ;
   - consignes de soins écrites dans l'Excel : « à valider par le vétérinaire », jamais affichées comme consignes avant (Kevin enregistre la validation) ;
   - alertes(ctx) pour « Ma journée » : veau malade à revoir, vaccin, écornage, sevrage ou Baycox dû.
   v0.4 gardé : naissance, buvée matin / soir, lait des veaux lu dans Horizon (tank 2 + M4Use = veaux, égout = jeté).
   Actions API (apps-script/Veaux.gs) : veaux.niches, veau, veau_ecrire, soin, malade, malade_note, suivi, traitement_fin, rehydratant,
   plan_ecrire, consigne_valider, allee_ecrire ; veaux.liste, naissance, buvee, lait. Aucun prix. */
(function () {
'use strict';
const G = typeof globalThis !== 'undefined' ? globalThis : window;
G.ARVORIK = G.ARVORIK || {};
G.ARVORIK.modules = G.ARVORIK.modules || {};

/* INTERRUPTEUR (SD-4, 25/12/2026) : true = « Fiche suivie » n'affiche que le nom de la fiche : aucune dose, aucun produit, aucun rythme,
   aucun délai de l'ancienne base santé (jamais validée ; ces chiffres viennent seulement des cartes de la santé v6). false = comme avant.
   (Même interrupteur dans modules/sante.js.) */
const MASQUER_ANCIENNES_DOSES = true;
const CONSIGNE_TRAITEMENT = 'Pour le traitement : passe par Diagnostic (cartes validées) ou appelle Xavier.';

const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const numF = s => { if (typeof s === 'number') return isFinite(s) ? s : null; const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
const deux = n => String(n).padStart(2, '0');
const maintenant = () => { const d = new Date(); return {date: `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`, heure: `${deux(d.getHours())}:${deux(d.getMinutes())}`}; };
const jjmm = s => s ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) : '';
const r1 = x => Math.round((Number(x) || 0) * 10) / 10;
const frL = x => String(r1(x)).replace('.', ',');
const datesFr = s => String(s ?? '').replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2');
const normPrenom = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/h/g, '').replace(/(.)\1+/g, '$1').trim();

/* ====================================================================
   CALCULS (fonctions pures, testées par tests/veaux_niches_test.js)
   ==================================================================== */
/* dates « AAAA-MM-JJ » → numéro de jour (UTC, sans souci d'heure d'été) */
function jourNum(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? Math.round(t / 864e5) : null;
}
const isoDe = n => new Date(n * 864e5).toISOString().slice(0, 10);
function plusJours(iso, n) { const x = jourNum(iso); return x === null ? '' : isoDe(x + n); }
function ecartJours(a, b) { const x = jourNum(a), y = jourNum(b); return x === null || y === null ? null : y - x; }
/* jours de vie comme l'Excel : (aujourd'hui − naissance) + 1 ; le jour de la naissance = J1 ; pas né ou pas de date = 0 / null */
function joursDeVie(naissance, auj) { const e = ecartJours(naissance, auj); return e === null ? null : (e < 0 ? 0 : e + 1); }

const TYPES = {
  colostrum: {titre: 'Colostrum', court: 'de colostrum', taxi: false},
  ple: {titre: 'PLE + additifs', court: 'PLE + additifs', taxi: true},
  entier: {titre: 'Lait entier + PLE', court: 'lait entier + PLE', taxi: true},
  appentis: {titre: 'Lait appentis', court: 'lait appentis', taxi: true},
  sevre: {titre: 'Sevré', court: '', taxi: false}
};
const MOMENTS = {matin_soir: 'matin et soir', matin: 'le matin seulement', soir: 'le soir seulement', jour: 'dans la journée (pas au taxi)', aucun: '—'};
/* Plan lacté de départ = demande de Kevin du 06/12/2026. Litres PAR BUVÉE (matin et soir = 2 fois). La 1re ligne qui contient
   le jour compte : J3 = colostrum (ligne J3) avant « J3 à J20 3 L ». Supprimer la ligne J3 colostrum = plan actuel de l'Excel. */
const PLAN_DEFAUT = {
  paliers: [
    {de: 1, a: 1, type: 'colostrum', litres: 4, moment: 'jour', texte: 'Brix > 22'},
    {de: 2, a: 2, type: 'colostrum', litres: 3, moment: 'jour', texte: 'de 1re ou 2e traite'},
    {de: 3, a: 3, type: 'colostrum', litres: 3, moment: 'jour', texte: 'Brix > 15, au seau à tétine'},
    {de: 3, a: 20, type: 'ple', litres: 3, moment: 'matin_soir', texte: ''},
    {de: 21, a: 27, type: 'ple', litres: 3.5, moment: 'matin_soir', texte: ''},
    {de: 28, a: 35, type: 'entier', litres: 4, moment: 'matin_soir', texte: ''},
    {de: 36, a: 50, type: 'entier', litres: 5, moment: 'matin_soir', texte: ''},
    {de: 51, a: 65, type: 'appentis', litres: 6, moment: 'matin', texte: 'Le matin uniquement'},
    {de: 66, a: 75, type: 'appentis', litres: 4, moment: 'matin', texte: 'Appentis + 4 L le matin'},
    {de: 76, a: 99, type: 'appentis', litres: 2, moment: 'matin', texte: 'Appentis + 2 L le matin'},
    {de: 100, a: null, type: 'sevre', litres: 0, moment: 'aucun', texte: 'Sevrée'}
  ],
  /* calendrier repris des repères écrits dans l'Excel « Niches » (à confirmer par le vétérinaire) ; jours de vie, réglables par Kevin */
  calendrier: {
    rispoval: {titre: 'Rispoval', de: 1, a: 3, texte: 'Dès la naissance'},
    ecornage: {titre: 'Écornage', de: 10, a: 20, texte: 'Entre 10 et 20 jours'},
    bovigrip: {titre: 'Bovigrip', de: 15, a: 30, texte: 'Dès 15 jours, 30 jours au plus'},
    rappel: {titre: 'Rappel Bovigrip', jours: 30, avant: 3, marge: 3, texte: '1 mois après le premier Bovigrip'},
    sevrage: {titre: 'Sevrage', de: null, marge: 3, texte: 'Début de la ligne « sevré » du plan'},
    baycox: {titre: 'Baycox', jours: 2, avant: 0, marge: 2, texte: '2 jours après le sevrage'}
  },
  additifs_g_par_litre: null
};
const copie = o => JSON.parse(JSON.stringify(o));

function normaliserPlan(p) {
  let src = p;
  if (typeof src === 'string') { try { src = JSON.parse(src); } catch (e) { src = null; } }
  src = src && typeof src === 'object' ? src : {};
  const brut = Array.isArray(src.paliers) && src.paliers.length ? src.paliers : PLAN_DEFAUT.paliers;
  const paliers = brut.map(x => {
    const de = Math.max(1, Math.round(numF(x.de) ?? 1)), a0 = x.a === null || x.a === undefined || x.a === '' ? null : Math.round(numF(x.a));
    return {de, a: a0 === null || isNaN(a0) ? null : a0, type: TYPES[x.type] ? x.type : 'ple', litres: Math.max(0, numF(x.litres) ?? 0),
      moment: MOMENTS[x.moment] ? x.moment : 'matin_soir', texte: String(x.texte ?? '').slice(0, 120)};
  });
  const calendrier = {};
  Object.keys(PLAN_DEFAUT.calendrier).forEach(k => { calendrier[k] = Object.assign({}, PLAN_DEFAUT.calendrier[k], ((src.calendrier || {})[k]) || {}); });
  const g = numF(src.additifs_g_par_litre);
  return {paliers, calendrier, additifs_g_par_litre: g && g > 0 ? g : null, modifie_par: src.modifie_par || '', modifie_le: src.modifie_le || ''};
}
/* contrôle du plan avant enregistrement : erreurs (bloquent) et avertissements (trous, recouvrements) */
function verifierPlan(plan) {
  const erreurs = [], avert = [], P = plan.paliers || [];
  if (!P.length) erreurs.push('Le plan est vide.');
  P.forEach((x, i) => {
    if (x.a !== null && x.a < x.de) erreurs.push(`Ligne ${i + 1} : J${x.a} avant J${x.de}.`);
    if (x.litres > 15) erreurs.push(`Ligne ${i + 1} : ${frL(x.litres)} L par buvée, c'est trop (15 au plus).`);
    if (x.type !== 'sevre' && x.moment !== 'aucun' && !(x.litres > 0)) avert.push(`Ligne ${i + 1} : 0 L.`);
  });
  const fin = Math.min(400, Math.max(1, ...P.map(x => x.a === null ? x.de : x.a)));
  let trou = null;
  const trous = [];
  for (let j = 1; j <= fin; j++) {
    const n = P.filter(x => j >= x.de && (x.a === null || j <= x.a));
    if (!n.length) { if (trou === null) trou = j; } else if (trou !== null) { trous.push([trou, j - 1]); trou = null; }
    if (n.length > 1) avert.push(`J${j} est dans ${n.length} lignes : la 1re compte (${TYPES[n[0].type].titre}, ${frL(n[0].litres)} L).`);
  }
  if (trou !== null) trous.push([trou, fin]);
  trous.forEach(t => avert.push(`J${t[0]}${t[1] > t[0] ? ' à J' + t[1] : ''} : pas dans le plan (pas de lait calculé).`));
  if (!P.some(x => x.type === 'sevre')) avert.push('Pas de ligne « sevré » : le sevrage ne sera pas rappelé.');
  return {erreurs, avertissements: avert};
}
function palierDu(plan, j) { return (plan.paliers || []).find(x => j >= x.de && (x.a === null || j <= x.a)) || null; }
function jourSevrage(plan) { const c = (plan.calendrier || {}).sevrage || {}; if (numF(c.de)) return numF(c.de); const p = (plan.paliers || []).find(x => x.type === 'sevre'); return p ? p.de : null; }
function texteLait(p) {
  if (!p) return '';
  if (p.type === 'sevre') return 'sevré';
  const t = TYPES[p.type];
  if (p.type === 'colostrum') return `${frL(p.litres)} L de colostrum${p.texte ? ' ' + (/^(de|du|à|au)\b/.test(p.texte) ? p.texte : '(' + p.texte + ')') : ''}`;
  return `${frL(p.litres)} L ${t.court} ${MOMENTS[p.moment]}`;
}
const fait = (v, k) => String((v || {})[k] ?? '').trim() !== '';
function rehydActif(v, auj) { return !!v.rehydDebut && v.rehydDebut <= auj && (!v.rehydFin || v.rehydFin >= auj); }
function rehydJour(v, auj) { const e = ecartJours(v.rehydDebut, auj); return e === null ? null : e + 1; }
function traitementEnCours(v, auj) { return !!v.traitDebut && v.traitDebut <= auj && (!v.traitFin || v.traitFin >= auj); }
const present = v => v && v.statut !== 'sorti' && v.statut !== 'sevré';

/* lait du jour d'un veau. opts.rehydSansLait : consigne « réhydratant = pas de lait » VALIDÉE par le vétérinaire (sinon le lait compte) */
function laitDuVeau(v, plan, auj, opts) {
  opts = opts || {};
  const j = joursDeVie(v.naissance, auj);
  const r = {j, jPlan: null, palier: null, type: '', matin: 0, soir: 0, jour: 0, texte: '', rehydratant: rehydActif(v, auj), sansLait: false};
  if (!j) { r.texte = v.naissance ? 'pas encore né' : 'date de naissance manquante'; return r; }
  if (!present(v) || fait(v, 'sevrage')) { r.type = 'sevre'; r.texte = 'sevré'; return r; }
  const jp = j + (Math.round(numF(v.decalage) || 0)); r.jPlan = jp;
  const p = palierDu(plan, jp); r.palier = p;
  if (!p) { r.texte = `J${jp} : pas dans le plan lacté`; return r; }
  r.type = p.type; r.texte = texteLait(p);
  if (r.rehydratant && opts.rehydSansLait && TYPES[p.type].taxi) { r.sansLait = true; r.texte = 'réhydratant : pas de lait (consigne validée)'; return r; }
  if (p.type === 'colostrum' || p.moment === 'jour') r.jour = p.litres;
  else if (p.type !== 'sevre') {
    if (p.moment === 'matin_soir' || p.moment === 'matin') r.matin = p.litres;
    if (p.moment === 'matin_soir' || p.moment === 'soir') r.soir = p.litres;
  }
  return r;
}
/* totaux du taxi à lait (comme l'Excel) : matin = PLE + additifs + lait entier + PLE + lait appentis ; soir = PLE + lait entier.
   Le colostrum est donné à part (biberon, seau) : compté à part, pas au taxi. */
function totauxTaxi(veaux, plan, auj, opts) {
  const vide = () => ({ple: 0, entier: 0, appentis: 0, total: 0});
  const t = {matin: vide(), soir: vide(), colostrum: {veaux: 0, litres: 0}, nourris: 0, sansLait: [], horsPlan: [], sansDate: [], parPlace: {}, additifs: null};
  (veaux || []).filter(present).forEach(v => {
    const l = laitDuVeau(v, plan, auj, opts);
    if (!l.j) { t.sansDate.push(v.numero); return; }
    if (l.type === 'sevre') return;
    if (l.sansLait) { t.sansLait.push(v.numero); return; }
    if (!l.palier) { t.horsPlan.push(v.numero); return; }
    if (l.type === 'colostrum') { t.colostrum.veaux++; t.colostrum.litres += l.jour; return; }
    if (!TYPES[l.type].taxi) return;
    t.nourris++;
    t.matin[l.type] += l.matin; t.soir[l.type] += l.soir;
    const k = v.emplacement || '';
    t.parPlace[k] = t.parPlace[k] || {matin: 0, soir: 0, veaux: 0};
    t.parPlace[k].matin += l.matin; t.parPlace[k].soir += l.soir; t.parPlace[k].veaux++;
  });
  ['matin', 'soir'].forEach(m => { ['ple', 'entier', 'appentis'].forEach(k => { t[m][k] = r1(t[m][k]); }); t[m].total = r1(t[m].ple + t[m].entier + t[m].appentis); });
  t.colostrum.litres = r1(t.colostrum.litres);
  Object.keys(t.parPlace).forEach(k => { t.parPlace[k].matin = r1(t.parPlace[k].matin); t.parPlace[k].soir = r1(t.parPlace[k].soir); });
  const g = numF(plan.additifs_g_par_litre);
  if (g > 0) t.additifs = {matin: Math.round(t.matin.ple * g), soir: Math.round(t.soir.ple * g), parLitre: g};
  return t;
}
/* vaccins, écornage, sevrage, Baycox dus pour un veau (calendrier du plan, jours de vie réels) */
function echeances(v, plan, auj) {
  const out = [], cal = plan.calendrier || {}, j = joursDeVie(v.naissance, auj);
  if (!j || v.statut === 'sorti') return out;
  const fenetre = k => {
    const c = cal[k]; if (!c || fait(v, k)) return;
    if (k === 'ecornage' && /corne/i.test(v.ecornageRmq || '')) return;            // « sans corne »
    const de = numF(c.de), a = numF(c.a);
    if (de === null || j < de) return;
    out.push({cle: k, titre: c.titre, etat: a !== null && j > a ? 'retard' : 'a_faire', texte: `${c.titre} ${a !== null && j > a ? 'en retard' : 'à faire'} (J${j} ; ${c.texte || 'J' + de + (a ? ' à J' + a : '')})`});
  };
  const apres = (k, base) => {
    const c = cal[k]; if (!c || fait(v, k) || jourNum(v[base]) === null) return;
    const du = plusJours(v[base], Math.round(numF(c.jours) || 0)), e = ecartJours(du, auj), m = Math.round(numF(c.marge) || 0), av = Math.round(numF(c.avant) || 0);
    if (e === null || e < -av || e > 30) return;                                   // montré « avant » jours avant la date, en retard après la marge
    out.push({cle: k, titre: c.titre, etat: e > m ? 'retard' : 'a_faire', du, texte: `${c.titre} ${e > m ? 'en retard' : 'à faire'} (prévu le ${jjmm(du)} ; ${c.texte || ''})`});
  };
  if (present(v)) { fenetre('rispoval'); fenetre('ecornage'); fenetre('bovigrip'); }
  apres('rappel', 'bovigrip');
  const js = jourSevrage(plan), ms = Math.round(numF((cal.sevrage || {}).marge) || 0);
  if (js && present(v) && !fait(v, 'sevrage') && j + (Math.round(numF(v.decalage) || 0)) >= js) {
    const retard = j + (Math.round(numF(v.decalage) || 0)) > js + ms;
    out.push({cle: 'sevrage', titre: 'Sevrage', etat: retard ? 'retard' : 'a_faire', texte: `Sevrage ${retard ? 'en retard' : 'à faire'} (J${j} ; sevré à J${js})`});
  }
  apres('baycox', 'sevrage');
  return out;
}
/* couleur du bord (style A) : rouge urgent, orange en retard, jaune à faire, bleu en cours ; + petites étiquettes */
function etatVeau(v, plan, auj, opts) {
  const tags = [], ech = echeances(v, plan, auj);
  let c = '';
  const monte = x => { const o = ['', 'bleu', 'jaune', 'orange', 'rouge']; if (o.indexOf(x) > o.indexOf(c)) c = x; };
  if (v.maladeDepuis) {
    const pire = /^pire/i.test(v.dernierSuivi || '');
    tags.push({t: pire ? 'pire' : 'malade', c: pire ? 'rouge' : 'bleu'}); monte(pire ? 'rouge' : 'bleu');
    if (v.revoirLe && v.revoirLe < auj) { tags.push({t: 'à revoir depuis le ' + jjmm(v.revoirLe), c: 'orange'}); monte('orange'); }
    else if (v.revoirLe && v.revoirLe === auj) { tags.push({t: "à revoir aujourd'hui", c: 'jaune'}); monte('jaune'); }
    if (traitementEnCours(v, auj)) tags.push({t: 'traitement' + (v.traitFin ? ' → ' + jjmm(v.traitFin) : ''), c: 'bleu'});
  }
  if (rehydActif(v, auj)) { tags.push({t: `réhydratant ${rehydJour(v, auj)}/3`, c: 'bleu'}); monte('bleu'); }
  if (/surveill/i.test(v.attention || '')) { tags.push({t: 'à surveiller', c: 'jaune'}); monte('jaune'); }
  if (/boire/i.test(v.attention || '')) { tags.push({t: 'apprend à boire', c: 'violet'}); monte('jaune'); }
  ech.forEach(e => { tags.push({t: e.titre + (e.etat === 'retard' ? ' en retard' : ' à faire'), c: e.etat === 'retard' ? 'orange' : 'jaune'}); monte(e.etat === 'retard' ? 'orange' : 'jaune'); });
  return {couleur: c, tags, echeances: ech, lait: laitDuVeau(v, plan, auj, opts)};
}
/* SD-11 : fiches pas à jour : jour de la dernière fiche modifiée (serveur : majLe, qui compte aussi les veaux sortis ; sinon le plus récent
   « modifié le » reçu). Plus de FICHES_VIEILLES_JOURS jours → ce jour ; sinon, ou si on ne sait pas, ''. Aucun chiffre n'est changé. */
const FICHES_VIEILLES_JOURS = 3;
/* listeLe (serveur) = dernière modification de la LISTE (niche, naissance, sortie, soin) ; une note de maladie ne la rajeunit pas */
function fichesVieilles(D, auj) {
  const l = [D && D.majLe].concat(((D && D.veaux) || []).map(v => v.listeLe || v.modifieLe)).map(x => String(x ?? '').slice(0, 10)).filter(x => jourNum(x) !== null).sort();
  const der = l[l.length - 1];
  return der && ecartJours(der, auj) > FICHES_VIEILLES_JOURS ? der : '';
}
/* SD-12 : une buvée (matin ou soir) du jour : qui, quand, et TOUS les n° notés « n'a pas bu » à ce moment-là (s'il y a deux saisies,
   un « oui, tous » n'efface pas les n° de l'autre). Une buvée d'un autre jour (réponse gardée de la veille) ne compte pas. null = pas faite. */
function etatBuvee(buvees, moment, auj) {
  const tout = (buvees || []).filter(b => b.moment === moment && (!b.date || b.date === auj));
  const l = tout.filter(b => b.tous !== 'a_bu');
  if (!l.length) return null;
  const non = l.filter(b => b.tous === 'non'), b = non[non.length - 1] || l[0];
  const notes = [...new Set(non.map(x => String(x.pasBu ?? '').split(/\s*[,;]\s*/)).flat().map(x => x.trim()).filter(Boolean))];
  const ontBu = new Set(tout.filter(x => x.tous === 'a_bu').map(x => String(x.aBu ?? '').trim()));   // « Il a bu », veau par veau
  const nums = notes.filter(n => !ontBu.has(n));
  return {par: b.par || '', heure: b.heure || '', tousBu: !non.length || (notes.length > 0 && !nums.length), pasBu: nums, attente: tout.some(x => x.attente)};
}
/* les veaux notés « n'a pas bu » restent en tête jusqu'à la buvée suivante (celle d'hier soir : jusqu'à la buvée de ce matin).
   deux = il n'avait déjà pas bu à la buvée d'avant. null = rien à montrer. */
function pasBuEnTete(buvees, auj) {
  const hier = plusJours(auj, -1), l = buvees || [];
  const cases = [[auj, 'soir', 'ce soir'], [auj, 'matin', 'ce matin'], [hier, 'soir', 'hier soir'], [hier, 'matin', 'hier matin']]
    .map(([date, moment, quand]) => ({date, moment, quand, e: etatBuvee(date === auj ? l : l.filter(b => b.date === date), moment, date)}));
  const i = cases.findIndex(c => c.e);
  if (i < 0 || i > 2 || cases[i].e.tousBu) return null;
  const avant = cases.slice(i + 1).find(c => c.e), deja = new Set(avant && !avant.e.tousBu ? avant.e.pasBu : []);
  return Object.assign({}, cases[i], {deux: cases[i].e.pasBu.filter(n => deja.has(n))});
}
/* ---------- le diagnostic d'un veau ---------- */
/* ce que le veau reçoit déjà, lu dans sa fiche (jamais de dose ni de voie inventée) */
function donnesVeau(v, auj) {
  const d = (produit, debut, fin) => ({produit, date: debut, heure: '', dose: '', voie: '', n: ecartJours(debut, auj) + 1, nb: fin ? ecartJours(debut, fin) + 1 : null, source: 'appli'});
  const out = [];
  if (v && traitementEnCours(v, auj)) out.push(d(v.ficheSoin || 'Traitement en cours', v.traitDebut, v.traitFin));
  if (v && rehydActif(v, auj)) out.push(d('Réhydratant', v.rehydDebut, v.rehydFin));
  return out;
}
/* un veau qui n'est pas dans la liste : 3 à 6 chiffres, ou le n° de sa mère (veau sans boucle). « sante » est le numéro donné au
   diagnostic : le « -0000 » empêche qu'un veau sans boucle soit pris pour sa mère (son poids, ses traitements). */
function numeroAutre(texte, mere) {
  const t = String(texte ?? '').trim(), m = /^m[èe]re\s*(\d{3,6})(?:-0000)?$/i.exec(t);
  if (m || (mere && /^\d{3,6}$/.test(t))) { const n = m ? m[1] : t; return {numero: 'mère ' + n, sante: 'mère ' + n + '-0000'}; }
  return /^\d{3,6}$/.test(t) ? {numero: t, sante: t} : null;
}
/* paramètres de « ctx.aller('sante', {diag6}) ». Âge : depuis la naissance, sinon celui qui est tapé, sinon absent (l'appli demande).
   Jamais de poids ni de température : le diagnostic les demande. */
function paramsDiag(numero, v, auj, o) {
  o = o || {};
  const né = v && v.naissance ? ecartJours(v.naissance, auj) : null, age = né !== null && né >= 0 ? né : (Number.isInteger(o.age_j) ? o.age_j : null);
  const extra = {numero, categorie: 'veau'};
  if (age !== null) extra.age_j = age;
  if (v && v.sexe) extra.sexe = v.sexe;
  if (v && v.emplacement) extra.lot = v.emplacement;
  return {numero, cat: 'veau', source: 'veau', extra, donnes: donnesVeau(v, auj), prediag: [o.prediag, v && v.maladeDepuis ? v.signes : ''].filter(Boolean).join('. ')};
}
const ALERTE_CALENDRIER = /^veaux-(rispoval|ecornage|bovigrip|rappel|sevrage|baycox)-/;
/* les alertes montrées : liste pas à jour = sans celles du calendrier (elles viennent de la même liste) */
function alertesVues(D, auj, vieille) { const l = alertesDe(D, D.plan, auj); return vieille ? l.filter(x => !ALERTE_CALENDRIER.test(x.id)) : l; }
/* la dernière réponse de santé pour un veau : soins validés (TRAITÉ), attentes (ATTENDRE), appels (APPELÉ) */
function derniereReponse(animal, attentes, appels, numero) {
  const norm = x => String(x ?? '').replace(/^'/, '').replace(/\s/g, ''), sien = x => !x.animal || norm(x.animal) === norm(numero), l = [];
  const ajoute = (reponse, par, quand) => { if (quand) l.push({reponse, par: par || '', quand: String(quand)}); };
  ((animal && animal.soins) || []).filter(sien).forEach(s => ajoute('TRAITÉ', s.prenom, s.cree_le));
  [].concat((attentes && attentes.dues) || [], (attentes && attentes.prevues) || []).filter(sien).forEach(a => ajoute('ATTENDRE', a.par, a.fait_le));
  ((appels && appels.appels) || []).filter(sien).forEach(a => ajoute('APPELÉ', a.par, a.ouvert_le));
  const cle = x => x.quand.replace('T', ' ').slice(0, 16);
  return l.sort((a, b) => cle(a) < cle(b) ? -1 : 1).pop() || null;
}
function texteBuvee(e) {
  if (!e) return 'à faire';
  const att = e.attente ? ", en attente d'envoi" : '';
  return e.tousBu ? `faite par ${e.par} à ${e.heure}${att}` : `n'ont pas bu : ${e.pasBu.join(', ') || 'n° pas reçus'} (noté par ${e.par} à ${e.heure}${att})`;
}
/* consignes : validée = statut « validée » (le vétérinaire, enregistré par Kevin) */
function consigneValidee(consignes, id) { return (consignes || []).some(c => c.id === id && c.statut === 'validée'); }
function lieuDe(allee, nom, v) {
  if (v && v.statut === 'sevré' && !nom) return 'sevré';
  if (!nom) return 'à placer';
  const e = (allee || []).find(x => x.nom === nom && x.type !== 'repere');
  return e && e.type === 'niche' ? 'niche ' + nom : nom;
}
/* alertes pour « Ma journée » : {id, module, niveau, couleur, titre, texte, lien, animaux} */
const NIVEAU = {rouge: 'urgent', orange: 'retard', jaune: 'a_faire', bleu: 'en_cours'};
function alertesDe(D, plan, auj) {
  const out = [], V = (D.veaux || []).filter(v => v.statut !== 'sorti'), A = D.allee || [];
  const al = (id, couleur, titre, texte, animaux) => out.push({id: 'veaux-' + id, module: 'veaux', niveau: NIVEAU[couleur], couleur, titre, texte,
    lien: animaux && animaux.length === 1 ? 'veaux?veau=' + animaux[0] : 'veaux', animaux: animaux || []});
  const enCours = [];
  V.forEach(v => {
    if (!v.maladeDepuis) return;
    const ou = lieuDe(A, v.emplacement, v), pire = /^pire/i.test(v.dernierSuivi || '');
    if (pire) al(`pire-${v.numero}-${auj}`, 'rouge', `Veau ${v.numero} : pire au dernier contrôle`, `${ou} · ${v.signes || ''} · ${datesFr(v.dernierSuivi)}. Appeler Kevin (sinon Xavier).`, [v.numero]);
    else if (v.revoirLe && v.revoirLe < auj) al(`revoir-${v.numero}-${auj}`, 'orange', `Veau ${v.numero} à revoir (depuis le ${jjmm(v.revoirLe)})`, `${ou} · ${v.signes || ''}`, [v.numero]);
    else if (v.revoirLe === auj) al(`revoir-${v.numero}-${auj}`, 'jaune', `Veau ${v.numero} à revoir aujourd'hui`, `${ou} · ${v.signes || ''}`, [v.numero]);
    if (traitementEnCours(v, auj) || rehydActif(v, auj)) enCours.push(`${v.numero} (${ou}${v.traitFin ? ', fin le ' + jjmm(v.traitFin) : ''}${rehydActif(v, auj) ? ', réhydratant ' + rehydJour(v, auj) + '/3' : ''})`);
  });
  if (enCours.length) al(`encours-${auj}`, 'bleu', `Veaux en traitement : ${enCours.length}`, enCours.join(' ; '), V.filter(v => traitementEnCours(v, auj) || rehydActif(v, auj)).map(v => v.numero));
  const groupes = {};
  V.forEach(v => echeances(v, plan, auj).forEach(e => { const k = e.cle + '|' + e.etat; (groupes[k] = groupes[k] || {e, veaux: []}).veaux.push(v); }));
  const ordre = ['rispoval', 'ecornage', 'bovigrip', 'rappel', 'sevrage', 'baycox'];
  Object.keys(groupes).sort((a, b) => (a.endsWith('retard') ? 0 : 1) - (b.endsWith('retard') ? 0 : 1) || ordre.indexOf(a.split('|')[0]) - ordre.indexOf(b.split('|')[0])).forEach(k => {
    const g = groupes[k], ret = g.e.etat === 'retard';
    al(`${g.e.cle}-${g.e.etat}-${auj}`, ret ? 'orange' : 'jaune', `${g.e.titre} ${ret ? 'en retard' : 'à faire'} : ${g.veaux.length} veau${g.veaux.length > 1 ? 'x' : ''}`,
      g.veaux.map(v => `${v.numero} (${lieuDe(A, v.emplacement, v)})`).join(', '), g.veaux.map(v => v.numero));
  });
  const rang = {rouge: 0, orange: 1, jaune: 2, bleu: 3};
  return out.map((x, i) => [x, i]).sort((a, b) => rang[a[0].couleur] - rang[b[0].couleur] || a[1] - b[1]).map(x => x[0]);
}
/* l'allée dans l'ordre (ouest → est) avec les veaux à leur place ; « à placer » à la fin */
function alleeAvecVeaux(D) {
  const V = (D.veaux || []).filter(present), pris = new Set(), out = [];
  (D.allee || []).forEach(e => {
    if (e.type === 'repere') { out.push({type: 'repere', nom: e.nom}); return; }
    const ici = V.filter(v => v.emplacement === e.nom);
    ici.forEach(v => pris.add(v.numero));
    out.push({type: e.type, nom: e.nom, veaux: ici});
  });
  const reste = V.filter(v => !pris.has(v.numero));
  return {places: out, aPlacer: reste};
}
/* une ligne de l'éditeur d'allée : « 12 » = niche, « case : Box 1 », « repère : Silo » */
function lireAllee(texte) {
  const out = [], err = [];
  String(texte || '').split(/\n/).map(x => x.trim()).filter(Boolean).forEach((l, i) => {
    let m;
    if ((m = /^(?:niche\s*:?\s*)?(\d{1,3}(?:\s*bis)?)$/i.exec(l))) out.push({type: 'niche', nom: m[1].replace(/\s+/g, ' ')});
    else if ((m = /^case\s*:\s*(.+)$/i.exec(l))) out.push({type: 'case', nom: m[1].trim()});
    else if ((m = /^rep[eè]re\s*:\s*(.+)$/i.exec(l))) out.push({type: 'repere', nom: m[1].trim()});
    else err.push(`Ligne ${i + 1} (« ${l} ») : écrire un n° de niche, « case : nom » ou « repère : nom ».`);
  });
  const vus = {};
  out.forEach(x => { if (x.type !== 'repere') { if (vus[x.nom]) err.push(`« ${x.nom} » en double.`); vus[x.nom] = 1; } });
  return {allee: out, erreurs: err};
}
const ecrireAllee = allee => (allee || []).map(x => x.type === 'niche' ? x.nom : (x.type === 'case' ? 'case : ' : 'repère : ') + x.nom).join('\n');

/* applique une saisie aux données en mémoire (affichage tout de suite, même hors réseau ; et mode démo).
   Mêmes règles que apps-script/Veaux.gs (le serveur reste juge). Lève une Error avec une phrase courte. */
/* SD-15 : réhydratant daté du jour où on le note (jamais du début du traitement) ; déjà en cours : il continue, 3 jours au plus en tout */
function poserRehyd(v, deb, nj) {
  const suite = v.rehydDebut && v.rehydFin && v.rehydFin >= deb;
  if (suite && ecartJours(v.rehydDebut, plusJours(deb, nj - 1)) + 1 > 3) throw new Error(`Réhydratant : 3 jours maximum (déjà commencé le ${jjmm(v.rehydDebut)}).`);
  if (!suite) v.rehydDebut = deb;
  v.rehydFin = plusJours(deb, nj - 1);
}
function appliquer(D, action, d, prenom, auj) {
  D.veaux = D.veaux || []; D.historique = D.historique || [];
  const trouve = n => D.veaux.find(v => v.numero === String(n ?? '').trim());
  const histo = (v, ev, detail, ph) => D.historique.unshift(Object.assign({quand: auj + ' ' + maintenant().heure, prenom, numero: v.numero, emplacement: v.emplacement || '', evenement: ev, detail}, ph || {}));
  const placeOk = (v, nom) => {
    if (!nom) return;
    const e = (D.allee || []).find(x => x.nom === nom && x.type !== 'repere');
    if (!e) throw new Error(`« ${nom} » n'est pas dans l'allée des niches.`);
    if (e.type !== 'niche') return;
    const autre = D.veaux.find(x => x !== v && x.numero !== v.numero && x.emplacement === nom && present(x));
    if (autre) throw new Error(`La niche ${nom} a déjà le veau ${autre.numero} : un veau par niche. Sors-le d'abord ou choisis une autre niche.`);
  };
  const veau = () => { const v = trouve(d.numero); if (!v) throw new Error(`Veau ${d.numero} pas trouvé.`); return v; };
  switch (action) {
    case 'veau_ecrire': {
      const num = String(d.numero || '').trim();
      if (!/^[0-9A-Za-z][0-9A-Za-z .-]{0,19}$/.test(num)) throw new Error('N° du veau : des chiffres (ou lettres), 20 au plus.');
      let v = trouve(d.ancien || num); const nouveau = !v;
      if (d.ancien && d.ancien !== num && trouve(num)) throw new Error(`Le veau ${num} existe déjà.`);
      const c = d.champs || {};
      if (c.colBrix !== undefined && c.colBrix !== '' && !(numF(c.colBrix) >= 5 && numF(c.colBrix) <= 40)) throw new Error('Brix : un nombre entre 5 et 40.');
      if (c.colLitres !== undefined && c.colLitres !== '' && !(numF(c.colLitres) >= 0 && numF(c.colLitres) <= 8)) throw new Error('Litres de colostrum : entre 0 et 8.');
      if (c.naissance && (jourNum(c.naissance) === null || ecartJours(auj, c.naissance) > 1)) throw new Error('Date de naissance pas bonne.');
      const cible = nouveau ? {numero: num, statut: 'présent'} : v;
      if (c.emplacement !== undefined) placeOk(cible, c.emplacement);
      if (nouveau) { D.veaux.push(cible); v = cible; }
      Object.assign(v, c, {numero: num});
      if (c.emplacement) v.statut = 'présent';
      histo(v, nouveau ? 'nouveau veau' : 'fiche', Object.keys(c).map(k => k + ' : ' + c[k]).join(' ; '));
      return {veau: v};
    }
    case 'soin': {
      const v = veau(), t = d.type, date = d.date || auj;
      if (t === 'sortie') { if (!d.motif) throw new Error('Dis pourquoi le veau sort.'); v.statut = 'sorti'; histo(v, 'Sortie', d.motif + (d.remarque ? ' · ' + d.remarque : '')); v.emplacement = ''; }
      else if (t === 'ecornage' && d.sansCorne) { v.ecornageRmq = 'sans corne' + (d.remarque ? ' · ' + d.remarque : ''); histo(v, 'Écornage', 'sans corne'); }
      else { v[t] = date; if (t === 'ecornage') v.ecornageRmq = d.remarque || ''; if (t === 'sevrage') { v.statut = 'sevré'; if (d.liberer) v.emplacement = ''; } histo(v, t, 'fait le ' + date + (d.remarque ? ' · ' + d.remarque : '')); }
      return {veau: v};
    }
    case 'malade': {
      const v = veau();
      if (!(d.signes || []).length) throw new Error('Choisis au moins un signe.');
      if (d.traitFin && d.traitDebut && d.traitFin < d.traitDebut) throw new Error('La fin du traitement est avant le début.');
      v.maladeDepuis = v.maladeDepuis || auj; v.signes = d.signes.join(', '); v.ficheSoin = d.fiche || '';
      if (d.traitDebut) { v.traitDebut = d.traitDebut; v.traitFin = d.traitFin || ''; }
      if (d.rehydratant) { const nj = Math.round(numF(d.rehydJours) || 3); if (nj < 1 || nj > 3) throw new Error('Réhydratant : 3 jours maximum.'); poserRehyd(v, d.rehydDebut || auj, nj); }
      v.revoirLe = d.revoirLe || plusJours(auj, 1); v.dernierSuivi = '';
      const ph = d.photo ? {photo: 'photo', photoPar: prenom, photoLe: d.photoLe || auj} : null;
      histo(v, 'malade', 'signes : ' + v.signes + (d.observations ? ' · ' + d.observations : '') + (v.ficheSoin ? ' · fiche suivie : ' + v.ficheSoin : ''), ph);
      return {veau: v, photo: ph ? {par: prenom, le: ph.photoLe} : null};
    }
    case 'malade_note': {
      const num = String(d.numero || '').trim(), signes = (d.signes || []).join(', ');
      if (!num) throw new Error('Le n° du veau manque.');
      if (!signes && !d.observations) throw new Error('Choisis au moins un signe, ou écris ce que tu vois.');
      const v = D.veaux.find(x => x.numero === num && x.statut !== 'sorti'), ph = d.photo ? {photo: 'photo', photoPar: prenom, photoLe: d.photoLe || auj} : null;
      const detail = (v ? '' : 'Veau pas dans la liste · ') + 'signes : ' + signes + (d.observations ? ' · ' + d.observations : '') + (d.age_j !== null && d.age_j !== undefined && d.age_j !== '' ? ' · âge : ' + d.age_j + ' j' : '');
      if (v) { v.maladeDepuis = v.maladeDepuis || auj; v.signes = signes || v.signes || ''; v.revoirLe = plusJours(auj, 1); v.dernierSuivi = ''; }
      histo(v || {numero: num}, 'malade', detail, ph);
      return {enregistre: true, dans_la_liste: !!v, veau: v || undefined};
    }
    case 'suivi': {
      const v = veau();
      if (!['mieux', 'pareil', 'pire'].includes(d.resultat)) throw new Error('Mieux, pareil ou pire ?');
      v.dernierSuivi = `${d.resultat} le ${auj} (${prenom})`; v.revoirLe = d.revoirLe !== undefined ? d.revoirLe : (d.resultat === 'mieux' ? '' : plusJours(auj, 1));
      histo(v, 'suivi : ' + d.resultat, d.remarque || '', d.photo ? {photo: 'photo', photoPar: prenom, photoLe: auj} : null);
      return {veau: v};
    }
    case 'traitement_fin': {
      const v = veau();
      ['maladeDepuis', 'signes', 'ficheSoin', 'traitDebut', 'traitFin', 'rehydDebut', 'rehydFin', 'revoirLe', 'dernierSuivi'].forEach(k => { v[k] = ''; });
      histo(v, 'fin du traitement', (d.gueri === 'non' ? 'PAS guéri' : 'guéri') + (d.remarque ? ' · ' + d.remarque : ''));
      return {veau: v};
    }
    case 'rehydratant': {
      const v = veau();
      if (d.arreter) { v.rehydFin = v.rehydDebut && v.rehydDebut < auj ? plusJours(auj, -1) : ''; if (!v.rehydFin) v.rehydDebut = ''; histo(v, 'réhydratant', 'arrêté'); return {veau: v}; }
      const nj = Math.round(numF(d.jours) || 3), deb = d.debut || auj;
      if (nj < 1 || nj > 3) throw new Error('Réhydratant : 3 jours maximum.');
      poserRehyd(v, deb, nj);
      histo(v, 'réhydratant', `du ${v.rehydDebut} au ${v.rehydFin}`);
      return {veau: v};
    }
    case 'plan_ecrire': { const p = normaliserPlan(d.plan); const c = verifierPlan(p); if (c.erreurs.length) throw new Error(c.erreurs[0]); D.plan = Object.assign(p, {modifie_par: prenom, modifie_le: auj}); return {plan: D.plan}; }
    case 'consigne_valider': {
      const c = (D.consignes || []).find(x => x.id === d.id); if (!c) throw new Error('Consigne inconnue.');
      c.statut = d.statut; if (d.statut === 'validée') { c.par = 'le vétérinaire'; c.le = d.le || auj; c.enregistrePar = prenom; } else { delete c.par; delete c.le; }
      return {consignes: D.consignes};
    }
    case 'allee_ecrire': {
      const noms = new Set(d.allee.filter(x => x.type !== 'repere').map(x => x.nom));
      const reste = D.veaux.find(v => v.emplacement && present(v) && !noms.has(v.emplacement));
      if (reste) throw new Error(`« ${reste.emplacement} » a encore le veau ${reste.numero} : déplace-le d'abord.`);
      D.allee = d.allee.map((x, i) => Object.assign({ordre: i + 1}, x)); return {allee: D.allee};
    }
  }
  throw new Error('Action inconnue : ' + action);
}

/* ====================================================================
   ÉCRANS
   ==================================================================== */
const RAISONS = ['Appareil en panne', 'Animal dangereux', 'Urgence', 'Autre'];

/* Photo : bloc du socle (ctx.photoEtape) ; repli simple si le socle ne l'a pas. obligatoire 'oui' = pas de raison possible.
   surChange (facultatif) reçoit l'état dès que la photo est prise. */
function etapePhoto(ctx, el, opts) {
  if (ctx && typeof ctx.photoEtape === 'function') return ctx.photoEtape(el, Object.assign({envoyer: false}, opts));   // le module garde la photo
  const oblig = opts && opts.obligatoire === 'oui', change = st => { if (opts && typeof opts.surChange === 'function') opts.surChange(st); };
  return new Promise(resolve => {
    el.innerHTML = `<div class="veaux-photo"><label class="veaux-photo-btn" style="display:flex;align-items:center;justify-content:center">${escH((opts && opts.titre) || 'Prendre la photo')}<input type="file" accept="image/*" capture="environment" hidden></label>
      ${oblig ? '<div class="mut" style="margin-top:6px">Photo obligatoire.</div>' : `<div class="mut" style="margin-top:6px">Pas de photo ? Choisis la raison :</div>
      <div class="veaux-chips">${RAISONS.map(r => `<button type="button" class="veaux-chip" data-r="${escH(r)}">${escH(r)}</button>`).join('')}</div>`}<div class="veaux-photo-etat mut"></div></div>`;
    const etat = el.querySelector('.veaux-photo-etat');
    el.querySelector('input[type=file]').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      let photo;
      if (ctx && typeof ctx.photo === 'function') photo = await ctx.photo(e.target);
      else photo = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok({base64: String(r.result).split(',')[1], type: f.type}); r.readAsDataURL(f); });
      etat.textContent = 'Photo prise.';
      const st = {photo, raison: null, choixExemple: null, chiffreLu: null};
      change(st); resolve(st);
    });
    el.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => {
      let r = b.dataset.r;
      if (r === 'Autre') { const t = (typeof prompt === 'function' ? prompt('Pourquoi pas de photo ?') : '') || ''; if (!t.trim()) return; r = 'Autre : ' + t.trim(); }
      el.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', x === b));
      etat.textContent = 'Sans photo : ' + r;
      const st = {photo: null, raison: r, choixExemple: null, chiffreLu: null};
      change(st); resolve(st);
    }));
  });
}

async function reglage(ctx, cle, defaut) {
  try { if (ctx && typeof ctx.reglage === 'function') { const v = await ctx.reglage(cle, defaut); return v === '' || v === null || v === undefined ? defaut : v; } } catch (e) {}
  return defaut;
}
const estKevin = u => ['kevin', 'admin'].includes(String((u || {}).role || '').toLowerCase());
function responsables(ctx) {
  let l = 'Xavier';
  try { if (ctx && typeof ctx.reglage === 'function') { const v = ctx.reglage('responsables', 'Xavier'); if (typeof v === 'string' && v.trim()) l = v; else if (Array.isArray(v) && v.length) l = v.join(';'); } } catch (e) {}
  return String(l).split(/\s*[;,]\s*/).filter(Boolean);
}
const evtTuile = () => { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'veaux'}})); } catch (e) {} };

/* données des niches, gardées 2 minutes (accueil, tuile, alertes de « Ma journée ») */
const ECRIT_FICHE = ['veau_ecrire', 'soin', 'malade', 'malade_note', 'suivi', 'traitement_fin', 'rehydratant'];   // actions qui modifient la fiche d'un veau
const ECRIT_LISTE = ['veau_ecrire', 'soin'];                                  // celles qui disent que la liste est suivie (les notes de maladie : non)
const MEM = {D: null, quand: 0, prom: null, fiches: null, buvees: null, buveesHier: [], aBuPossible: false};
const recevoirBuvees = r => {
  if (!r) return;
  if (Array.isArray(r.buvees)) MEM.buvees = r.buvees;
  if (Array.isArray(r.buveesHier)) MEM.buveesHier = r.buveesHier;
  if (r.aBuPossible) MEM.aBuPossible = true;                            // serveur à jour : « Il a bu » est proposé
};
/* SD-13 : « aujourd'hui » = le vrai jour du téléphone, même si la réponse affichée a été gardée un autre jour
   (jamais avant le jour donné par la base : téléphone mal réglé en retard) */
const jourDe = D => { const t = maintenant().date, b = String((D && D.aujourdhui) || ''); return jourNum(b) !== null && b > t ? b : t; };

/* SD-13 : saisies pas encore vues dans la réponse du serveur (hors réseau, ou envoi en cours) : gardées ici SANS la photo et remises par-dessus
   la dernière lecture, pour qu'un veau noté malade ne redevienne pas « sain » à l'écran. La vraie saisie est dans la file du socle ; ceci ne sert
   qu'à l'affichage. Retirée quand : abandonnée par la personne, ou partie ET vue dans la fiche relue (sinon au bout d'un jour). */
const CLE_ATTENTE = 'arvorik_veaux_attente';
const attenteLire = () => { try { const l = JSON.parse(localStorage.getItem(CLE_ATTENTE) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return MEM.attente || []; } };
const attenteEcrire = l => { MEM.attente = l; try { if (l.length) localStorage.setItem(CLE_ATTENTE, JSON.stringify(l)); else localStorage.removeItem(CLE_ATTENTE); } catch (e) {} };
function noterAttente(r, action, d, prenom, auj) {
  if (!r || !r.enAttente || !r._id) return;
  const x = Object.assign({}, d); ['_ecriture', '_file'].forEach(k => delete x[k]);
  x.photo = d.photo ? {base64: 'gardée dans la file'} : null;
  attenteEcrire(attenteLire().concat({_id: r._id, action, d: x, prenom, auj, quand: maintenant().date + ' ' + maintenant().heure, t: Date.now()}));
}
/* celles à remettre : {…, enFile} ; dejaVue(e) dit si la réponse lue contient déjà la saisie */
async function attentes(ctx, dejaVue) {
  const l = attenteLire(); if (!l.length) return l;
  let ids = null;
  try { if (typeof ctx.saisiesGardees === 'function') ids = new Set((await ctx.saisiesGardees()).map(x => x._id)); } catch (e) { ids = null; }
  const enFile = e => !ids || ids.has(e._id), garde = l.filter(e => enFile(e) || (Date.now() - e.t < 864e5 && dejaVue(e) !== true));
  if (garde.length !== l.length) { const partis = new Set(l.filter(e => !garde.includes(e)).map(e => e._id)); attenteEcrire(attenteLire().filter(e => !partis.has(e._id))); }
  return garde.map(e => Object.assign({}, e, {enFile: enFile(e)}));
}
async function remettreAttentes(ctx, D) {
  const veauDe = e => D.veaux.find(v => v.numero === String(e.d.numero)), l = await attentes(ctx, e => {
    if (e.action === 'buvee') return undefined;                    // vu par remettreBuvees
    const v = veauDe(e); return ECRIT_FICHE.includes(e.action) ? (v ? String(v.modifieLe || '') >= e.quand : e.action !== 'veau_ecrire') : true;
  });
  l.filter(e => e.action !== 'buvee').forEach(e => {
    try {
      appliquer(D, e.action, copie(e.d), e.prenom, e.auj);
      if (D.historique[0]) Object.assign(D.historique[0], {quand: e.quand, attente: e.enFile});
      if (ECRIT_LISTE.includes(e.action) && e.auj > String(D.majLe || '')) D.majLe = e.auj;
    } catch (x) { /* la fiche a changé entre-temps : on montre celle du serveur ; la saisie reste dans la file */ }
  });
  await remettreBuvees(ctx, MEM.buvees);
}
async function remettreBuvees(ctx, buvees) {
  if (buvees) buvees = buvees.filter(b => !b.local);                // celles remises à la lecture d'avant : recalculées ici
  const vue = e => (buvees || []).concat(MEM.buveesHier).some(b => b.moment === e.d.moment && b.par === e.prenom && (!b.date || b.date === (e.d.date || e.auj)) && b.tous === e.d.tous && String(b.aBu || '') === String(e.d.aBu || ''));
  const l = (await attentes(ctx, e => e.action === 'buvee' ? vue(e) : undefined)).filter(e => e.action === 'buvee' && !vue(e));
  if (buvees || l.length) MEM.buvees = (buvees || []).concat(l.map(e => ({date: e.d.date || e.auj, moment: e.d.moment, par: e.prenom, heure: e.quand.slice(11), tous: e.d.tous, pasBu: e.d.pasBu || '', aBu: e.d.aBu || '', attente: e.enFile, local: true})));
}
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('arvorik:abandon', ev => { const id = (ev.detail || {})._id, l = attenteLire(); if (l.some(e => e._id === id)) { attenteEcrire(l.filter(e => e._id !== id)); MEM.D = null; } });

function preparerDonnees(r, ctx) {
  r = r || {}; recevoirBuvees(r);
  return {aujourdhui: r.aujourdhui || (ctx && ctx.aujourdhui) || maintenant().date, allee: r.allee || [], veaux: r.veaux || [],
    consignes: r.consignes || [], responsable: !!r.responsable, kevin: !!r.kevin, plan: normaliserPlan(r.plan || null), historique: [], majLe: r.majLe || ''};
}
function chargerNiches(ctx, force) {
  if (!force && MEM.D && Date.now() - MEM.quand < 120000) return Promise.resolve(MEM.D);
  if (MEM.prom) return MEM.prom;
  MEM.prom = Promise.resolve(ctx.api('veaux.niches', {})).then(async r => { const D = preparerDonnees(r, ctx); await remettreAttentes(ctx, D); MEM.D = D; MEM.quand = Date.now(); return D; })
    .finally(() => { MEM.prom = null; });
  return MEM.prom;
}

/* fiches santé VALIDÉES pour les veaux (base santé, lue par l'API santé) ; jamais de traitement inventé */
const DEMO_FICHE_VEAU = {id: 'TSV-DEMO', titre: 'Démo : fiche veau inventée (diarrhée)', population: ['veau'], validation: {statut: 'DÉMO – pas une vraie fiche'},
  etapes: [{titre: 'Démo : étape d\'exemple', quand: 'Démo : texte inventé', options: []}], consignes: ['Démo : texte inventé, pas une consigne réelle.']};
async function fichesVeau(ctx) {
  if (MEM.fiches) return MEM.fiches;
  const r = await ctx.api('sante.base', {});
  let base = copie((r && r.base) || r || {});
  const mot = G.ARVORIK.modules.sante && G.ARVORIK.modules.sante._moteur;
  if (mot && typeof mot.baseMasquee === 'function') { base = mot.baseMasquee(base, CONSIGNE_TRAITEMENT, 3); mot.purgerAncienneBase(CONSIGNE_TRAITEMENT, 3); }   // F6
  if (mot && typeof mot.preparer === 'function') { try { base = mot.preparer(base); } catch (e) {} }
  let liste = (base.protocoles_valides || []).filter(p => (p.population || []).some(x => /veau/i.test(x)) || /\bveaux?\b/i.test(p.titre || ''));
  if (!liste.length && ctx.demo) liste = [DEMO_FICHE_VEAU];
  MEM.fiches = {base, liste, moteur: mot};
  return MEM.fiches;
}
function htmlFiche(F, id) {
  const p = F.liste.find(x => x.id === id) || (F.base._fiches || {})[id];
  if (!p) return '';
  if (MASQUER_ANCIENNES_DOSES) return `<div class="vx-fiche-soin"><b>Fiche ${escH(p.id)} « ${escH(p.titre)} »</b><div class="alert w">${escH(CONSIGNE_TRAITEMENT)}</div></div>`;
  const ph = F.base.pharmacie || {}, nomPh = k => (ph[k] && ph[k].nom) || k, val = p.validation || {};
  let h = `<div class="vx-fiche-soin"><b>Fiche ${escH(p.id)} « ${escH(p.titre)} »</b>${val.statut ? `<div class="mut">${escH(val.statut)}${val.par ? ' par ' + escH(val.par) : ''}${val.date ? ' le ' + escH(val.date) : ''}</div>` : ''}`;
  (p.etapes || []).forEach((e, i) => {
    let lignes = [];
    const r = F.moteur && typeof F.moteur.produitsEtape === 'function' ? (() => { try { return F.moteur.produitsEtape(F.base, p.id, i + 1, []); } catch (x) { return null; } })() : null;
    if (r) {
      lignes = r.lignes.map(l => `${l.role} : ${l.nom} – dose : ${l.dose || "celle de l'étiquette"}${l.rythme ? ' – ' + l.rythme : ''}${l.delaiLait ? ' – lait : ' + l.delaiLait : ''}`);
      if (r.source && r.source.type === 'a_choisir') lignes.push('Produit pas encore choisi (' + (r.source.noms || []).join(', ') + ') : demande à Kevin lequel prendre.');
    } else lignes = (e.options || []).map(o => `${nomPh(o.p)}${o.dose ? ' – dose : ' + o.dose : ''}${o.rythme ? ' – ' + o.rythme : ''}`);
    h += `<div class="vx-etape"><b>Étape ${i + 1} : ${escH(e.titre)}</b>${e.quand ? `<div class="mut">${escH(e.quand)}</div>` : ''}${lignes.map(x => `<div>• ${escH(x)}</div>`).join('')}${(e.consignes || []).map(x => `<div class="mut">• ${escH(x)}</div>`).join('')}</div>`;
  });
  (p.sections || []).forEach(sc => { h += `<details><summary>${escH(sc.titre)}</summary><ul>${(sc.lignes || []).map(l => `<li>${escH(l)}</li>`).join('')}</ul></details>`; });
  h += (p.consignes || []).map(x => `<div class="mut">• ${escH(x)}</div>`).join('') + (p.interdits || []).map(x => `<div class="alert b">${escH(x)}</div>`).join('');
  return h + '<p class="mut">À suivre telle qu\'elle est. Un doute : appeler Kevin (sinon Xavier).</p></div>';
}

/* signe grave : mêmes mots et même phrase que « Bovins à consulter » (integres.js, ARVORIK.signeGrave), pour les signes touchés et le texte écrit */
function signeGraveVeau(...textes) {
  const g = G.ARVORIK.signeGrave;
  return g && typeof g.est === 'function' && g.est(textes.flat().filter(Boolean).join('. ')) ? `<div class="vx-grave" role="alert">${g.html}</div>` : '';
}
/* santé v6 ouverte pour cette personne ? puis l'encyclopédie est-elle là ? Sinon : les anciens écrans. */
function santeOuverte(ctx) {
  try { const S6 = (G.ARVORIK || {}).sante6; return !!(ctx && ctx.voit && ctx.voit('sante') && S6 && typeof S6.ouvertPour === 'function' && S6.ouvertPour(ctx)); } catch (e) { return false; }
}
async function allerDiag(ctx, params) {
  if (!santeOuverte(ctx) || typeof ctx.aller !== 'function') return false;
  const S6 = G.ARVORIK.sante6;
  let P = null;
  try { P = S6.ecran && typeof S6.ecran.paquet === 'function' ? await S6.ecran.paquet(ctx, 2500) : null; } catch (e) { P = null; }
  if (!P || !P.arbres) return false;
  ctx.aller('sante', {diag6: params});
  return true;
}
const LITRES_CACHES = 'litres : liste pas à jour';
const idSaisie = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const SIGNES = ['Diarrhée', 'Ne boit pas / boit mal', 'Mou, ne se lève pas', 'Respire mal / tousse', 'Fièvre', 'Nombril', 'Boite / articulation', 'Autre'];
const SOINS = [['rispoval', 'Rispoval'], ['ecornage', 'Écornage'], ['bovigrip', 'Bovigrip'], ['rappel', 'Rappel Bovigrip'], ['baycox', 'Baycox'], ['sevrage', 'Sevrage']];
const ROBES = ['pie noire', 'pie rouge', 'noire', 'rouge', 'blanche', 'pie bleue', 'bleue', 'rouanne', 'fauve', 'grise'];
const dateFr = iso => jourNum(iso) === null ? (iso || '') : `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const dateLongue = iso => { try { return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'}); } catch (e) { return iso; } };
function abrege(nom, type) {
  if (type === 'niche' || /^\d/.test(nom)) return nom;
  const m = /^(.*?)\s*(\d+)$/.exec(nom);
  return m ? m[1].split(/\s+/).map(x => x[0]).join('').toUpperCase() + m[2] : nom.slice(0, 3);
}
function chipsH(nom, options, valeur, multi) {
  const vals = multi ? (valeur || []) : [valeur];
  return `<div class="veaux-chips" data-g="${escH(nom)}"${multi ? ' data-multi="1"' : ''}>${options.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<button type="button" class="veaux-chip" data-c="${escH(v)}" aria-pressed="${vals.includes(v)}">${escH(t)}</button>`; }).join('')}</div>`;
}
function brancherChips(racine, surChoix) {
  racine.querySelectorAll('.veaux-chips[data-g]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    if (g.dataset.multi) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    else g.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (surChoix) surChoix(g.dataset.g, b.dataset.c);
  }));
}
function lireChips(racine, nom) {
  const g = racine.querySelector(`.veaux-chips[data-g="${nom}"]`); if (!g) return null;
  const l = [...g.querySelectorAll('[data-c][aria-pressed="true"]')].map(b => b.dataset.c);
  return g.dataset.multi ? l : (l[0] ?? '');
}

/* ---------- onglet « Niches » ---------- */
function vueNiches(zone, ctx, veauDirect, majAvis, voir) {
  voir = voir || {};
  const avis = () => { if (typeof majAvis === 'function') majAvis(); };
  const u = ctx.utilisateur || {}, kevin = estKevin(u), prenom = u.prenom || '';
  const graves = {};                                             // n° → texte écrit avec un signe grave (cet écran)
  const S = {tableau: typeof matchMedia === 'function' && matchMedia('(min-width: 900px)').matches, ecran: 'liste', numero: null};
  let D = null;
  const auj = () => jourDe(D);
  const vieille = () => !!(D && fichesVieilles(D, maintenant().date));
  const cache = () => vieille() && !voir.quandMeme;                       // liste pas à jour : litres et calendrier cachés
  const resp = () => kevin || !!(D && D.responsable) || responsables(ctx).map(normPrenom).includes(normPrenom(prenom));
  const opts = () => ({rehydSansLait: consigneValidee(D.consignes, 'rehydratant_sans_lait')});
  const bandeau = (m, n) => { if (typeof ctx.bandeau === 'function') ctx.bandeau(m, n); };
  zone.innerHTML = '<p class="mut">Chargement des niches…</p>';
  chargerNiches(ctx, true).then(x => {
    D = x; avis();
    const v = veauDirect && D.veaux.find(y => y.numero === String(veauDirect));
    const demande = voir.demande; voir.demande = null;                    // « Veau malade » touché dans le bandeau, santé fermée
    if (demande && demande.autre) return formAutre(demande.autre);
    if (demande) { const y = D.veaux.find(z => z.numero === demande.numero); if (y) { S.numero = y.numero; return formMalade(y); } }
    if (v) ecranVeau(v.numero); else liste();
  }).catch(e => { zone.innerHTML = `<div class="alert b">Niches pas lues : ${escH(e.message)}</div><button type="button" class="btn" data-a="recharger">Réessayer</button>`; });

  /* enregistrer : contrôle et affichage tout de suite (copie des données), puis l'API (ou la file hors réseau) */
  async function ecrire(action, d) {
    const D2 = copie(D), a = auj();
    D2.plan = normaliserPlan(D2.plan);
    const local = appliquer(D2, action, d, prenom, a);
    const r = await ctx.api('veaux.' + action, Object.assign({_ecriture: true}, d)) || {};
    if (r.veau) { const v = D2.veaux.find(x => x.numero === r.veau.numero); if (v) Object.assign(v, r.veau); }
    if (r.plan) D2.plan = normaliserPlan(r.plan);
    if (r.consignes) D2.consignes = r.consignes;
    if (r.allee) D2.allee = r.allee;
    if (r.enAttente && D2.historique[0]) D2.historique[0].attente = true;
    noterAttente(r, action, d, prenom, a);
    D2.historique = D2.historique.slice(0, 50);
    if (ECRIT_LISTE.includes(action)) D2.majLe = a;
    D = D2; MEM.D = D2; MEM.quand = Date.now();
    evtTuile(); avis();
    return Object.assign({}, local, r);
  }

  zone.addEventListener('click', e => {
    const t = e.target.closest('[data-a],[data-veau],[data-libre],[data-al],[data-valider],[data-avalider],[data-pasconsigne],[data-confval]');
    if (!t || !zone.contains(t)) return;
    const a = t.dataset.a;
    if (t.dataset.veau) return ecranVeau(t.dataset.veau);
    if (t.dataset.libre !== undefined) return formFiche(null, t.dataset.libre);
    if (t.dataset.al !== undefined) return t.dataset.al ? ecranVeau(t.dataset.al) : null;
    if (t.dataset.valider) { const z = t.closest('.vx-consigne').querySelector('.vx-val'); z.innerHTML = `<label>Date de la validation par le vétérinaire</label><input type="date" class="vx-val-date" value="${auj()}"><div class="btns"><button type="button" class="btn p" data-confval="${escH(t.dataset.valider)}">Enregistrer : validée par le vétérinaire</button></div>`; return; }
    if (t.dataset.confval) return consigne(t.dataset.confval, 'validée', t.closest('.vx-consigne').querySelector('.vx-val-date').value);
    if (t.dataset.avalider) return consigne(t.dataset.avalider, 'à valider');
    if (t.dataset.pasconsigne) return consigne(t.dataset.pasconsigne, 'pas une consigne');
    const v = S.numero && D && D.veaux.find(x => x.numero === S.numero);
    switch (a) {
      case 'recharger': return vueNiches(zone, ctx, null, majAvis);
      case 'retour': return liste();
      case 'veau': return ecranVeau(S.numero);
      case 'vue': S.tableau = !S.tableau; return liste();
      case 'plan': return formPlan();
      case 'allee': return formAllee();
      case 'nouveau': return formFiche(null, '');
      case 'malade': return veauMalade(v);
      case 'noter': return formMalade(v);
      case 'autre': return formAutre();
      case 'suivi': return formSuivi(v);
      case 'fin': return formFin(v);
      case 'rehyd': return formRehyd(v);
      case 'soins': return formSoin(v, t.dataset.type);
      case 'colostrum': return formColostrum(v);
      case 'fiche': return formFiche(v, v.emplacement);
      case 'sortie': return formSortie(v);
      case 'diag6': if (typeof ctx.aller === 'function') ctx.aller('sante', {diag6: paramsDiag(v.numero, v, auj())}); return;
      case 'sante': if (typeof ctx.aller === 'function') ctx.aller('sante', {numero: v.numero, nouveau: 1}); return;
    }
  });

  /* « Veau malade » : le diagnostic ; santé fermée ou encyclopédie pas reçue : l'ancien formulaire */
  async function veauMalade(v) {
    if (await allerDiag(ctx, paramsDiag(v.numero, v, auj()))) return;
    formMalade(v);
  }

  async function consigne(id, statut, le) {
    try { await ecrire('consigne_valider', {id, statut, par: 'le vétérinaire', le: le || auj()}); bandeau(statut === 'validée' ? 'Validation du vétérinaire enregistrée.' : 'Consigne : ' + statut + '.', 'o'); }
    catch (e) { bandeau(e.message, 'b'); }
    liste();
  }

  /* ----- liste de l'allée ----- */
  function liste() {
    S.ecran = 'liste'; S.numero = null;
    const a = auj(), tot = totauxTaxi(D.veaux, D.plan, a, opts()), al = alertesVues(D, a, cache()), A = alleeAvecVeaux(D);
    zone.innerHTML = '<div class="btns vx-autre"><button type="button" class="btn" data-a="autre">+ Un autre veau (malade, pas dans la liste)</button></div>'
      + (cache() ? `<div class="card vx-taxi vx-cache"><h3>Taxi à lait</h3><p><b>${LITRES_CACHES}</b></p></div>` : cartePlan() + carteTaxi(tot))
      + carteAlertes(al) + carteAllee(A, tot) + carteConsignes();
    if (typeof window !== 'undefined' && window.scrollTo) try { window.scrollTo(0, 0); } catch (e) {}
  }
  function cartePlan() {
    const p = D.plan;
    const jours = x => `J${x.de}${x.a === null ? ' et plus' : x.a !== x.de ? ' à J' + x.a : ''}`;
    return `<details class="card vx-plan"${S.tableau ? ' open' : ''}><summary><b>Plan lacté</b> <span class="mut">${p.modifie_le ? 'réglé par ' + escH(p.modifie_par) + ' le ' + escH(dateFr(String(p.modifie_le).slice(0, 10))) : 'valeurs de départ (demande de Kevin du 06/12/2026)'}</span></summary>
      <table class="vx-table vx-plan-t"><tbody>${p.paliers.map(x => `<tr class="vx-t-${x.type}"><td>${jours(x)}</td><td>${escH(texteLait(x))}${x.texte && x.type !== 'colostrum' && x.type !== 'sevre' ? ` <span class="mut">(${escH(x.texte)})</span>` : ''}</td></tr>`).join('')}</tbody></table>
      <p class="mut">Litres par buvée. La 1re ligne qui contient le jour compte. Lait : PLE + additifs, lait entier + PLE, lait appentis ; colostrum à part.${p.additifs_g_par_litre ? ' Additifs : ' + frL(p.additifs_g_par_litre) + ' g par litre de PLE.' : ''}</p>
      ${kevin ? '<div class="btns"><button type="button" class="btn" data-a="plan">Modifier le plan lacté</button></div>' : ''}</details>`;
  }
  function carteTaxi(t) {
    const td = x => x ? frL(x) + ' L' : '—';
    return `<div class="card vx-taxi"><h3>Taxi à lait <span class="mut">${escH(dateLongue(auj()))}</span></h3>
      <div class="vx-taxi-gros"><div><span>Matin</span><b>${frL(t.matin.total)} L</b></div><div><span>Soir</span><b>${frL(t.soir.total)} L</b></div></div>
      <table class="vx-table"><thead><tr><th></th><th>Matin</th><th>Soir</th></tr></thead><tbody>
        <tr><td>PLE + additifs</td><td>${td(t.matin.ple)}</td><td>${td(t.soir.ple)}</td></tr>
        <tr><td>Lait entier + PLE</td><td>${td(t.matin.entier)}</td><td>${td(t.soir.entier)}</td></tr>
        <tr><td>Lait appentis</td><td>${td(t.matin.appentis)}</td><td>${td(t.soir.appentis)}</td></tr></tbody></table>
      ${t.additifs ? `<p>Additifs : <b>${t.additifs.matin} g</b> le matin, <b>${t.additifs.soir} g</b> le soir (${frL(t.additifs.parLitre)} g par litre de PLE).</p>` : ''}
      ${t.colostrum.veaux ? `<p class="vx-colo">Colostrum à part (pas au taxi) : ${t.colostrum.veaux} veau${t.colostrum.veaux > 1 ? 'x' : ''}, ${frL(t.colostrum.litres)} L dans la journée.</p>` : ''}
      <p class="mut">${t.nourris} veau${t.nourris > 1 ? 'x' : ''} au taxi${t.sansLait.length ? ' · sous réhydratant, sans lait : ' + escH(t.sansLait.join(', ')) : ''}${t.horsPlan.length ? ' · hors plan : ' + escH(t.horsPlan.join(', ')) : ''}${t.sansDate.length ? ' · sans date de naissance : ' + escH(t.sansDate.join(', ')) : ''}</p></div>`;
  }
  function carteAlertes(al) {
    if (!al.length) return '';
    return `<div class="card vx-alertes"><h3>À faire</h3>${al.map(x => `<button type="button" class="vx-al vx-b-${x.couleur}" data-al="${escH(x.animaux.length === 1 ? x.animaux[0] : '')}"><b>${escH(x.titre)}</b><small>${escH(x.texte)}</small></button>`).join('')}</div>`;
  }
  /* liste pas à jour : ni lait, ni « à faire » du calendrier ; la couleur du bord suit les étiquettes qui restent */
  function sansCalendrier(e, l) {
    const dus = e.echeances.flatMap(x => [x.titre + ' en retard', x.titre + ' à faire']);
    e.tags = e.tags.filter(x => !dus.includes(x.t));
    const rang = ['rouge', 'orange', 'jaune', 'violet', 'bleu'].find(c => e.tags.some(x => x.c === c)) || '';
    e.couleur = rang === 'violet' ? 'jaune' : rang; e.echeances = []; l.texte = LITRES_CACHES;
  }
  function ligneVeau(v, place, type) {
    const e = etatVeau(v, D.plan, auj(), opts()), l = e.lait;
    if (cache()) sansCalendrier(e, l);
    const litres = cache() ? '' : l.type === 'colostrum' ? `<b>${frL(l.jour)} L</b><small>colostrum</small>` : (l.matin || l.soir) ? `<b>${frL(l.matin || l.soir)} L</b><small>${l.matin && l.soir ? 'matin + soir' : l.matin ? 'matin' : 'soir'}</small>` : '';
    return `<button type="button" class="vx-ligne vx-b-${e.couleur || 'aucun'}" data-veau="${escH(v.numero)}">
      <span class="vx-niche">${escH(place ? abrege(place, type) : '?')}</span>
      <span class="vx-milieu"><span class="vx-l1"><b>${escH(v.numero)}</b> <span class="vx-j">${l.j ? 'J' + l.j : '—'}</span> <span class="mut">${escH([v.sexe ? v.sexe.charAt(0) : '', v.race, v.robe].filter(Boolean).join(' · '))}</span></span>
        <span class="vx-l2">${escH(l.texte)}</span>
        ${e.tags.length ? `<span class="vx-tags">${e.tags.map(x => `<i class="vx-tag vx-c-${x.c}">${escH(x.t)}</i>`).join('')}</span>` : ''}</span>
      <span class="vx-litres">${litres}</span></button>`;
  }
  function carteAllee(A, tot) {
    const vide = !(D.allee || []).length;
    let corps = '';
    if (vide) corps = `<div class="alert i">L'allée n'est pas encore dans la base. ${kevin ? 'Lance l\'import de l\'Excel (Apps Script : veauxImporterNiches) ou écris l\'allée ci-dessous.' : 'Kevin lance l\'import de l\'Excel.'}</div>`;
    else if (S.tableau) corps = tableauAllee(A);
    else corps = A.places.map(p => {
      if (p.type === 'repere') return `<div class="vx-repere"><span>${escH(p.nom)}</span></div>`;
      if (p.type === 'niche') return p.veaux.length ? p.veaux.map(v => ligneVeau(v, p.nom, 'niche')).join('')
        : `<button type="button" class="vx-ligne vx-vide" data-libre="${escH(p.nom)}"><span class="vx-niche">${escH(p.nom)}</span><span class="vx-milieu mut">Libre · toucher pour mettre un veau</span></button>`;
      const pp = tot.parPlace[p.nom] || {matin: 0, soir: 0};
      return `<div class="vx-case"><div class="vx-case-t"><b>${escH(p.nom)}</b> <span class="mut">${p.veaux.length} veau${p.veaux.length > 1 ? 'x' : ''}${cache() ? '' : ` · ${frL(pp.matin)} L matin · ${frL(pp.soir)} L soir`}</span></div>
        ${p.veaux.map(v => ligneVeau(v, p.nom, 'case')).join('')}<button type="button" class="btn petit" data-libre="${escH(p.nom)}">+ Veau dans ${escH(p.nom)}</button></div>`;
    }).join('');
    const ap = A.aPlacer.length ? `<div class="vx-case vx-aplacer"><div class="vx-case-t"><b>À placer</b> <span class="mut">pas encore dans une niche</span></div>${A.aPlacer.map(v => ligneVeau(v, '', '')).join('')}</div>` : '';
    return `<div class="card vx-allee"><div class="vx-allee-t"><h3>Allée des niches</h3><span class="mut">ouest (n° 1) → est</span>
        <button type="button" class="btn petit" data-a="vue">${S.tableau ? 'Vue liste' : 'Vue tableau'}</button></div>
      ${corps}${S.tableau ? '' : ap}
      <div class="btns deux"><button type="button" class="btn" data-a="nouveau">+ Nouveau veau</button>${kevin ? '<button type="button" class="btn" data-a="allee">Modifier l\'allée</button>' : ''}</div></div>`;
  }
  function tableauAllee(A) {
    const a = auj(), cel = (v, k, ech) => { const e = ech.find(x => x.cle === k); const t = v[k] ? (jourNum(v[k]) !== null ? jjmm(v[k]) : v[k]) : (e ? (e.etat === 'retard' ? 'en retard' : 'à faire') : ''); return `<td class="${e ? 'vx-c-' + (e.etat === 'retard' ? 'orange' : 'jaune') : ''}">${escH(t)}</td>`; };
    const ligne = (v, place, type) => {
      const e = etatVeau(v, D.plan, a, opts()), l = e.lait;
      if (cache()) sansCalendrier(e, l);
      return `<tr class="vx-tr vx-b-${e.couleur || 'aucun'}" data-veau="${escH(v.numero)}"><td><b>${escH(place ? abrege(place, type) : 'à placer')}</b></td><td><b>${escH(v.numero)}</b></td><td>${l.j ? l.j + (l.jPlan !== l.j && l.jPlan ? ' (' + l.jPlan + ')' : '') : '—'}</td><td>${escH(jjmm(v.naissance))}</td>
        <td>${escH(v.sexe ? v.sexe.charAt(0) : '')}</td><td>${escH(v.race || '')}</td><td>${escH(v.robe || '')}</td>
        ${cache() ? `<td colspan="4" class="mut">${LITRES_CACHES}</td>` : `<td>${l.type === 'ple' ? frL(l.matin) : ''}</td><td>${l.type === 'entier' ? frL(l.matin) : ''}</td><td>${l.type === 'appentis' ? frL(l.matin) : ''}</td><td>${l.type === 'colostrum' ? frL(l.jour) + ' colo.' : l.type === 'sevre' ? 'sevré' : ''}</td>`}
        <td>${escH([v.colInitiales, v.colBrix ? v.colBrix + ' Bx' : '', v.colLitres ? v.colLitres + ' L' : '', v.colVaccine ? (v.colVaccine === 'oui' ? 'vacciné' : 'non vacc.') : ''].filter(Boolean).join(' '))}</td>
        ${cel(v, 'rispoval', e.echeances)}${cel(v, 'ecornage', e.echeances)}<td>${escH(v.ecornageRmq || '')}</td>${cel(v, 'bovigrip', e.echeances)}${cel(v, 'rappel', e.echeances)}${cel(v, 'baycox', e.echeances)}${cel(v, 'sevrage', e.echeances)}
        <td>${e.tags.filter(x => !/à faire|en retard/.test(x.t)).map(x => `<i class="vx-tag vx-c-${x.c}">${escH(x.t)}</i>`).join(' ')}</td></tr>`;
    };
    let h = `<div class="vx-tableau"><table class="vx-table vx-grand"><thead><tr><th>Niche</th><th>Veau</th><th>J</th><th>Naissance</th><th>Sexe</th><th>Race</th><th>Robe</th><th>PLE + add.</th><th>Entier + PLE</th><th>Appentis (matin)</th><th>Autre</th><th>1re buvée</th><th>Rispoval</th><th>Écornage</th><th>Rmq écornage</th><th>Bovigrip</th><th>Rappel</th><th>Baycox</th><th>Sevrage</th><th>État</th></tr></thead><tbody>`;
    A.places.forEach(p => {
      if (p.type === 'repere') h += `<tr class="vx-tr-repere"><td colspan="20">${escH(p.nom)}</td></tr>`;
      else if (p.type === 'case') { h += `<tr class="vx-tr-case"><td colspan="20">${escH(p.nom)} · ${p.veaux.length} veau(x)</td></tr>`; p.veaux.forEach(v => { h += ligne(v, p.nom, 'case'); }); }
      else if (p.veaux.length) p.veaux.forEach(v => { h += ligne(v, p.nom, 'niche'); });
      else h += `<tr class="vx-tr-vide" data-libre="${escH(p.nom)}"><td><b>${escH(p.nom)}</b></td><td colspan="19" class="mut">libre</td></tr>`;
    });
    if (A.aPlacer.length) { h += '<tr class="vx-tr-case"><td colspan="20">À placer</td></tr>'; A.aPlacer.forEach(v => { h += ligne(v, '', ''); }); }
    return h + '</tbody></table></div>';
  }
  function carteConsignes() {
    const C = D.consignes || [];
    if (!resp() || !C.length) return '';
    const etat = c => c.statut === 'validée' ? `validée par ${escH('le vétérinaire')} le ${escH(dateFr(c.le))}` : c.statut === 'pas une consigne' ? 'pas une consigne (pas affichée)' : '<b>À VALIDER PAR LE VÉTÉRINAIRE</b> – pas affichée aux salariés';
    return `<div class="card vx-consignes"><h3>Consignes de soins écrites dans l'Excel</h3>
      <p class="mut">Elles ne s'affichent comme consignes qu'après la validation du vétérinaire. ${kevin ? 'Quand il a validé, touche « Validée par le vétérinaire ».' : 'Kevin enregistre la validation du vétérinaire.'}</p>
      ${C.map(c => `<div class="vx-consigne vx-b-${c.statut === 'validée' ? 'vert' : c.statut === 'pas une consigne' ? 'aucun' : 'jaune'}">
        <div>${escH(c.texteValide || c.texte)}</div><small class="mut">${c.cellule ? 'Excel, ' + escH(c.cellule) + ' · ' : ''}${etat(c)}</small>
        ${kevin ? `<div class="btns deux">${c.statut !== 'validée' ? `<button type="button" class="btn petit" data-valider="${escH(c.id)}">Validée par le vétérinaire</button>` : `<button type="button" class="btn petit" data-avalider="${escH(c.id)}">Remettre « à valider »</button>`}${c.statut === 'à valider' ? `<button type="button" class="btn petit" data-pasconsigne="${escH(c.id)}">Pas une consigne</button>` : ''}</div><div class="vx-val"></div>` : ''}</div>`).join('')}</div>`;
  }

  /* ----- fiche d'un veau ----- */
  function ecranVeau(numero) {
    const v = D.veaux.find(x => x.numero === numero); if (!v) return liste();
    S.ecran = 'veau'; S.numero = numero;
    const a = auj(), e = etatVeau(v, D.plan, a, opts()), l = e.lait, ou = lieuDe(D.allee, v.emplacement, v);
    if (cache()) sansCalendrier(e, l);
    const ligneSoin = ([k, t]) => { const ec = e.echeances.find(x => x.cle === k); const val = v[k] ? (jourNum(v[k]) !== null ? dateFr(v[k]) : v[k]) : ''; return `<tr><td>${t}</td><td class="${ec ? 'vx-c-' + (ec.etat === 'retard' ? 'orange' : 'jaune') : ''}">${escH(val || (ec ? (ec.etat === 'retard' ? 'en retard' : 'à faire') : '—'))}${k === 'ecornage' && v.ecornageRmq ? ' · ' + escH(v.ecornageRmq) : ''}</td><td>${val ? '' : `<button type="button" class="btn petit" data-a="soins" data-type="${k}">Fait</button>`}</td></tr>`; };
    /* le signe grave reste en tête tant que le veau est malade et qu'il n'est pas noté « mieux » */
    const grave = v.maladeDepuis ? signeGraveVeau(/^mieux/i.test(v.dernierSuivi || '') ? '' : v.signes, graves[v.numero]) : '';
    zone.innerHTML = `<button type="button" class="btn" data-a="retour">← Niches</button>${grave}
      <div class="card vx-fiche vx-b-${e.couleur || 'aucun'}">
        <div class="vx-fiche-t"><h3>Veau ${escH(v.numero)}</h3><span class="vx-j vx-gros-j">${l.j ? 'J' + l.j : '—'}</span></div>
        <p><b>${escH(ou)}</b>${v.statut && v.statut !== 'présent' ? ' · ' + escH(v.statut) : ''} · ${escH([v.sexe, v.race, v.robe].filter(Boolean).join(' · ') || 'sexe, race, robe à noter')}</p>
        <p class="mut">Né${v.sexe === 'Femelle' ? 'e' : ''} le ${escH(dateFr(v.naissance) || '?')}${v.mere ? ' · mère ' + escH(v.mere) : ''}${l.jPlan && l.jPlan !== l.j ? ' · plan lacté calé sur J' + l.jPlan + ' (décalage ' + escH(v.decalage) + ' j)' : ''}</p>
        <div class="vx-reponse" hidden></div>
        <div class="vx-lait-jour"><span>Lait aujourd'hui</span><b>${escH(l.texte || '—')}</b></div>
        ${e.tags.length ? `<div class="vx-tags">${e.tags.map(x => `<i class="vx-tag vx-c-${x.c}">${escH(x.t)}</i>`).join('')}</div>` : ''}
        ${v.remarque ? `<p>Remarque : ${escH(v.remarque)}</p>` : ''}</div>
      <div class="vx-actions">
        <button type="button" class="vx-gros vx-gros-rouge" data-a="malade"><b>${v.maladeDepuis ? 'Nouveau signe / nouvelle photo' : 'Veau malade'}</b><span>${santeOuverte(ctx) ? 'le diagnostic : traiter, attendre ou appeler' : 'signes, consigne, traitement'}</span></button>
        ${santeOuverte(ctx) ? '<button type="button" class="vx-gros" data-a="noter"><b>Noter seulement</b><span>signes, remarque, photo</span></button>' : ''}
        ${v.maladeDepuis ? `<button type="button" class="vx-gros" data-a="suivi"><b>Revoir le veau</b><span>mieux, pareil ou pire</span></button>
          <button type="button" class="vx-gros" data-a="rehyd"><b>Réhydratant</b><span>${rehydActif(v, a) ? 'jour ' + rehydJour(v, a) + '/3 · arrêter' : '3 jours au plus'}</span></button>
          <button type="button" class="vx-gros" data-a="fin"><b>Fin du traitement</b><span>guéri ou pas</span></button>` : ''}
        <button type="button" class="vx-gros${e.echeances.length ? ' vx-gros-jaune' : ''}" data-a="soins"><b>Vaccin, écornage, sevrage</b><span>${e.echeances.length ? escH(e.echeances.map(x => x.titre).join(', ')) + ' à faire' : 'Rispoval, Bovigrip, Baycox…'}</span></button>
        <button type="button" class="vx-gros" data-a="colostrum"><b>1re buvée (colostrum)</b><span>${v.colBrix || v.colLitres ? 'notée : ' + escH([v.colInitiales, v.colBrix ? 'Brix ' + v.colBrix : '', v.colLitres ? v.colLitres + ' L' : ''].filter(Boolean).join(' · ')) : 'initiales, Brix, litres, vacciné ou pas'}</span></button>
        <button type="button" class="vx-gros" data-a="fiche"><b>Modifier la fiche, changer de niche</b><span>n°, niche, naissance, sexe, race, robe</span></button>
        <button type="button" class="vx-gros" data-a="sortie"><b>Sortir le veau</b><span>vendu, mort, parti en génisses…</span></button>
      </div>
      ${v.maladeDepuis ? carteMalade(v) : ''}
      <div class="card"><h3>Vaccins et soins</h3><table class="vx-table vx-soins">${SOINS.map(ligneSoin).join('')}</table>
        <p class="mut">Repères du calendrier (repris de l'Excel, à confirmer par le vétérinaire) : ${escH(['rispoval', 'ecornage', 'bovigrip', 'rappel', 'baycox'].map(k => D.plan.calendrier[k].titre + ' : ' + D.plan.calendrier[k].texte).join(' ; '))}.</p></div>
      <div class="card"><h3>1re buvée</h3><p>${v.colBrix || v.colLitres || v.colInitiales ? `Initiales : <b>${escH(v.colInitiales || '—')}</b> · Brix : <b>${escH(v.colBrix || '—')}</b> · Litres : <b>${escH(v.colLitres || '—')}</b> · Vacciné : <b>${escH(v.colVaccine || '—')}</b>` : '<span class="mut">Pas notée.</span>'}</p></div>
      <div class="card vx-histo"><h3>Historique du veau</h3><div class="vx-histo-l"><p class="mut">Chargement…</p></div></div>`;
    if (ctx.voit && ctx.voit('sante')) {                                   // dernière réponse de santé : seulement si le serveur la donne
      const lire = (action, d) => Promise.resolve().then(() => ctx.api(action, d)).catch(() => null);
      Promise.all([lire('sante.v6_animal', {numero, categorie: 'veau'}), lire('sante.attentes', {animal: numero}), lire('sante.appels', {animal: numero})]).then(([an, at, ap]) => {
        const z = zone.querySelector('.vx-reponse'), x = derniereReponse(an, at, ap, numero);
        if (!z || S.numero !== numero || !x) return;
        z.hidden = false;
        z.innerHTML = `<div class="alert i">Dernière réponse : <b>${x.reponse}</b>${x.par ? ' par ' + escH(x.par) : ''} le ${escH(jjmm(x.quand))}${x.quand.length > 10 ? ' à ' + escH(x.quand.slice(11, 16)) : ''}.</div>`;
      });
    }
    const hz = zone.querySelector('.vx-histo-l');
    const locales = (D.historique || []).filter(x => x.numero === numero && x.attente);
    const dessiner = (L, horsReseau) => {
      const tout = locales.concat(L || []);
      hz.innerHTML = (horsReseau ? '<p class="mut">Hors réseau : seulement ce qui a été noté sur ce téléphone.</p>' : '') + (tout.length ? tout.map(x => `<div class="vx-h"><span class="vx-h-q">${escH(String(x.quand || '').replace(/^(\d{4})-(\d{2})-(\d{2})/, '$3/$2'))}</span><span><b>${escH(x.evenement)}</b> · ${escH(x.prenom || '')}${x.attente ? ' · <i>en attente d\'envoi</i>' : ''}<br><small>${escH(datesFr(x.detail || ''))}</small>${x.photo ? `<br><small>${/^https?:/.test(x.photo) ? `<a href="${escH(x.photo)}" target="_blank" rel="noopener">photo</a>` : escH(x.photo)}${x.photoPar ? ' prise par ' + escH(x.photoPar) + (x.photoLe ? ' le ' + escH(String(x.photoLe).replace(/^(\d{4})-(\d{2})-(\d{2})/, '$3/$2/$1')) : '') : ''}</small>` : ''}</span></div>`).join('') : '<p class="mut">Rien encore.</p>');
    };
    Promise.resolve(ctx.api('veaux.veau', {numero})).then(r => { if (S.numero === numero) dessiner((r && r.historique) || []); })
      .catch(() => { if (S.numero === numero) dessiner((D.historique || []).filter(x => x.numero === numero && !x.attente), true); });
  }
  function consignesValidees() {
    const C = (D.consignes || []).filter(c => c.statut === 'validée');
    return C.length ? `<div class="vx-cons-ok"><b>Consignes de la ferme validées par le vétérinaire</b>${C.map(c => `<div>• ${escH(c.texteValide || c.texte)} <span class="mut">(validée le ${escH(dateFr(c.le))})</span></div>`).join('')}</div>` : '';
  }
  function carteMalade(v) {
    const a = auj();
    return `<div class="card vx-malade"><h3>Malade depuis le ${escH(dateFr(v.maladeDepuis))}</h3>
      <p>Signes : <b>${escH(v.signes || '—')}</b></p><p>Fiche suivie : ${escH(v.ficheSoin || 'aucune (pas de médicament)')}</p>${MASQUER_ANCIENNES_DOSES ? `<p class="vx-masque"><b>${escH(CONSIGNE_TRAITEMENT)}</b></p>` : ''}
      ${v.traitDebut ? `<p>Traitement : du ${escH(dateFr(v.traitDebut))} au ${escH(dateFr(v.traitFin) || '?')}${traitementEnCours(v, a) ? ' (en cours)' : ' (fini)'}</p>` : ''}
      ${v.rehydDebut ? `<p>Réhydratant : du ${escH(dateFr(v.rehydDebut))} au ${escH(dateFr(v.rehydFin))}${rehydActif(v, a) ? ` (jour ${rehydJour(v, a)}/3)` : ''}</p>` : ''}
      <p>À revoir le : <b>${escH(dateFr(v.revoirLe) || '—')}</b>${v.dernierSuivi ? ' · dernier contrôle : ' + escH(datesFr(v.dernierSuivi)) : ''}</p>
      ${consignesValidees()}
      ${ctx.voit && ctx.voit('sante') ? '<div class="btns"><button type="button" class="btn" data-a="sante">Consigne guidée (module Santé)</button>' + boutonDiag6() + '</div>' : ''}</div>`;
  }

  /* ----- formulaires ----- */
  function formulaire(titre, corps, enregistrer, libelle, retour) {
    zone.innerHTML = `<button type="button" class="btn" data-a="${retour || 'veau'}">← ${retour === 'retour' ? 'Niches' : 'Veau ' + escH(S.numero || '')}</button>
      <div class="card vx-form"><h3>${titre}</h3>${corps}<div class="btns"><button type="button" class="btn p" data-ok>${escH(libelle || 'Enregistrer')}</button></div><div class="vx-msg"></div></div>`;
    brancherChips(zone);
    const msg = zone.querySelector('.vx-msg'), bt = zone.querySelector('[data-ok]');
    bt.addEventListener('click', async () => {
      bt.disabled = true; msg.innerHTML = '';
      try {
        const r = await enregistrer(s => zone.querySelector(s));
        if (r === false) return;
        bandeau((r && r.texte) || 'Enregistré.', 'o');
        if (r && r.ensuite) r.ensuite(); else if (S.numero && D.veaux.some(x => x.numero === S.numero && x.statut !== 'sorti')) ecranVeau(S.numero); else liste();
      } catch (e) { msg.innerHTML = `<div class="alert b">${escH(e.message)}</div>`; }
      finally { bt.disabled = false; }
    });
    return zone;
  }
  const val = (q, s) => { const x = q(s); return x ? String(x.value || '').trim() : ''; };

  function formSoin(v, type) {
    const ech = etatVeau(v, D.plan, auj(), opts()).echeances;
    const t0 = type || (ech[0] && SOINS.some(s => s[0] === ech[0].cle) ? ech[0].cle : 'rispoval');
    formulaire(`Vaccin ou soin fait – veau ${escH(v.numero)}`, `${chipsH('type', SOINS, t0)}
      <label for="vxSd">Date</label><input id="vxSd" type="date" value="${auj()}" max="${plusJours(auj(), 1)}">
      <div id="vxSc" class="${t0 === 'ecornage' ? '' : 'hide'}">${chipsH('corne', [['', 'Écorné'], ['sans', 'Sans corne']], '')}</div>
      <label class="vx-case-coch ${t0 === 'sevrage' ? '' : 'hide'}" id="vxSl"><input type="checkbox" id="vxLib"${v.emplacement ? ' checked' : ''}> Libérer ${escH(lieuDe(D.allee, v.emplacement))}</label>
      <label for="vxSr">Remarque</label><input id="vxSr" maxlength="200" placeholder="facultatif">`, async q => {
      const t = lireChips(zone, 'type'); if (!t) throw new Error('Choisis le soin.');
      return ecrire('soin', {numero: v.numero, type: t, date: val(q, '#vxSd'), remarque: val(q, '#vxSr'), sansCorne: t === 'ecornage' && lireChips(zone, 'corne') === 'sans', liberer: t === 'sevrage' && q('#vxLib').checked})
        .then(() => ({texte: (SOINS.find(s => s[0] === t) || [, t])[1] + ' noté.'}));
    });
    zone.querySelector('[data-g="type"]').addEventListener('click', () => { const t = lireChips(zone, 'type'); zone.querySelector('#vxSc').classList.toggle('hide', t !== 'ecornage'); zone.querySelector('#vxSl').classList.toggle('hide', t !== 'sevrage'); });
  }
  function formSortie(v) {
    formulaire(`Sortir le veau ${escH(v.numero)}`, `<label>Pourquoi ?</label>${chipsH('motif', ['Vendu', 'Mort', 'Parti en génisses', 'Autre'], '')}
      <label for="vxOd">Date</label><input id="vxOd" type="date" value="${auj()}"><label for="vxOr">Remarque</label><input id="vxOr" maxlength="200">`, async q => {
      const m = lireChips(zone, 'motif'); if (!m) throw new Error('Dis pourquoi le veau sort.');
      await ecrire('soin', {numero: v.numero, type: 'sortie', motif: m, date: val(q, '#vxOd'), remarque: val(q, '#vxOr')});
      return {texte: `Veau ${v.numero} sorti (${m}). Son historique est gardé.`, ensuite: liste};
    }, 'Sortir le veau');
  }
  function formColostrum(v) {
    const ini = v.colInitiales || String(prenom).slice(0, 1).toUpperCase();
    formulaire(`1re buvée (colostrum) – veau ${escH(v.numero)}`, `<div class="veaux-deux"><div><label for="vxCi">Initiales</label><input id="vxCi" maxlength="6" value="${escH(ini)}"></div>
      <div><label for="vxCb">Brix (%)</label><input id="vxCb" inputmode="decimal" value="${escH(v.colBrix || '')}"></div></div>
      <div class="veaux-deux"><div><label for="vxCl">Litres</label><input id="vxCl" inputmode="decimal" value="${escH(v.colLitres || '')}"></div><div><label>Vacciné ?</label>${chipsH('vacc', [['oui', 'Oui'], ['non', 'Non']], v.colVaccine || '')}</div></div>
      <p class="mut">Comme dans l'Excel : « initiales + Brix + litrage + vacciné ou pas ».</p>`, async q => {
      await ecrire('veau_ecrire', {numero: v.numero, champs: {colInitiales: val(q, '#vxCi'), colBrix: val(q, '#vxCb').replace(',', '.'), colLitres: val(q, '#vxCl').replace(',', '.'), colVaccine: lireChips(zone, 'vacc')}});
      return {texte: '1re buvée notée.'};
    });
  }
  function formFiche(v, place) {
    const nouveau = !v, a = auj();
    if (nouveau) S.numero = null;
    const libres = (D.allee || []).filter(e => e.type === 'case' || (e.type === 'niche' && (!D.veaux.some(x => x.emplacement === e.nom && present(x) && x !== v))));
    const races = [...new Set(D.veaux.map(x => x.race).filter(Boolean))], robes = [...new Set(ROBES.concat(D.veaux.map(x => x.robe).filter(Boolean)))];
    const x = v || {sexe: '', attention: ''};
    formulaire(nouveau ? 'Nouveau veau' + (place ? ' – ' + escH(lieuDe(D.allee, place)) : '') : `Fiche du veau ${escH(v.numero)}`, `
      <div id="vxNais"></div>
      <label for="vxFn">N° du veau</label><input id="vxFn" inputmode="numeric" maxlength="20" value="${escH(x.numero || '')}" autocomplete="off">
      <label for="vxFe">Niche ou case</label><select id="vxFe"><option value="">à placer (pas encore de niche)</option>${libres.map(e => `<option value="${escH(e.nom)}"${e.nom === (v ? v.emplacement : place) ? ' selected' : ''}>${escH(e.type === 'niche' ? 'niche ' + e.nom : e.nom)}</option>`).join('')}</select>
      <label for="vxFd">Date de naissance</label><input id="vxFd" type="date" max="${plusJours(a, 1)}" value="${escH(x.naissance || '')}">
      <label>Sexe</label>${chipsH('sexe', ['Femelle', 'Mâle'], x.sexe || '')}
      <div class="veaux-deux"><div><label for="vxFr">Race</label><input id="vxFr" list="vxRaces" maxlength="40" value="${escH(x.race || '')}"><datalist id="vxRaces">${races.map(r => `<option value="${escH(r)}">`).join('')}</datalist></div>
        <div><label for="vxFc">Couleur de robe</label><input id="vxFc" list="vxRobes" maxlength="40" value="${escH(x.robe || '')}"><datalist id="vxRobes">${robes.map(r => `<option value="${escH(r)}">`).join('')}</datalist></div></div>
      <label for="vxFm">Mère</label><input id="vxFm" inputmode="numeric" maxlength="20" value="${escH(x.mere || '')}">
      <label>Attention</label>${chipsH('attention', [['', 'Rien'], ['à surveiller', 'À surveiller'], ['apprend à boire', 'Apprend à boire']], x.attention || '')}
      ${resp() ? `<label for="vxFj">Décalage du plan lacté (jours, cases : caler le lot)</label><input id="vxFj" inputmode="numeric" value="${escH(x.decalage || '')}" placeholder="0">` : ''}
      <label for="vxFq">Remarque</label><input id="vxFq" maxlength="300" value="${escH(x.remarque || '')}">`, async q => {
      const num = val(q, '#vxFn'); if (!num) throw new Error('Le n° du veau manque.');
      const champs = {emplacement: q('#vxFe').value, naissance: val(q, '#vxFd'), sexe: lireChips(zone, 'sexe'), race: val(q, '#vxFr'), robe: val(q, '#vxFc'), mere: val(q, '#vxFm'), attention: lireChips(zone, 'attention'), remarque: val(q, '#vxFq')};
      if (q('#vxFj')) champs.decalage = val(q, '#vxFj');
      if (nouveau && !champs.naissance) throw new Error('La date de naissance manque (pour les jours de vie et le lait).');
      const d = {numero: num, champs}; if (v && v.numero !== num) d.ancien = v.numero;
      if (nouveau && prefill) Object.assign(champs, prefill);
      await ecrire('veau_ecrire', d);
      S.numero = num;
      return {texte: nouveau ? `Veau ${num} ajouté.` : 'Fiche enregistrée.'};
    }, nouveau ? 'Ajouter le veau' : 'Enregistrer', nouveau ? 'retour' : 'veau');
    /* nouveau : proposer les naissances notées dans l'appli (pas encore dans les niches) */
    let prefill = null;
    if (nouveau) Promise.resolve(ctx.api('veaux.liste', {})).then(L => {
      const n = ((L && L.naissances) || []).filter(b => b.veau && b.etatVeau !== 'mort-né' && !D.veaux.some(y => y.numero === String(b.veau)));
      const z = zone.querySelector('#vxNais'); if (!z || !n.length) return;
      z.innerHTML = `<label>Naissances notées dans l'appli</label><div class="veaux-chips">${n.map((b, i) => `<button type="button" class="veaux-chip" data-nais="${i}">${escH(b.veau)} · ${escH(jjmm(b.date))}</button>`).join('')}</div>`;
      z.addEventListener('click', e => {
        const b = e.target.closest('[data-nais]'); if (!b) return; const x = n[+b.dataset.nais];
        zone.querySelector('#vxFn').value = x.veau; zone.querySelector('#vxFd').value = x.date || ''; zone.querySelector('#vxFm').value = x.mere || '';
        zone.querySelectorAll('[data-g="sexe"] [data-c]').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.c === x.sexe)));
        prefill = {}; if (x.brix) prefill.colBrix = String(x.brix); if (x.colostrumL) prefill.colLitres = String(x.colostrumL);
        z.querySelectorAll('[data-nais]').forEach(c => c.setAttribute('aria-pressed', String(c === b)));
      });
    }).catch(() => {});
  }
  /* v0.6.0 : « Diagnostic v6 » seulement si la santé v6 est ouverte pour cette personne (réglage sante.v6.ouvert_pour) */
  function boutonDiag6() {
    let ouvert = false;
    try { const S6 = (self.ARVORIK || {}).sante6; ouvert = !!(S6 && typeof S6.ouvertPour === 'function' && S6.ouvertPour(ctx)); } catch (e) { ouvert = false; }
    return ouvert ? '<button type="button" class="btn p" data-a="diag6">Diagnostic v6</button>' : '';
  }
  function formMalade(v) {
    const a = auj(), st = {photo: null, le: ''}, id = idSaisie('vm');       // même id si on retouche « Enregistrer »
    formulaire(`Veau ${escH(v.numero)} malade`, `<label>Ce qui ne va pas</label>${chipsH('signes', SIGNES, (v.signes || '').split(/,\s*/).filter(Boolean), true)}
      <div class="vx-ph" data-ph="malade"></div>
      <p class="mut">Photo possible, pas obligatoire. Elle est enregistrée avec ton prénom (${escH(prenom)}) et l'heure de la photo.</p>
      <label for="vxMo">Ce que tu vois</label><textarea id="vxMo" rows="2" maxlength="500" placeholder="bouses, oreilles, boit le lait ou pas…"></textarea>
      <div class="vx-grave-z"></div>
      <div class="vx-faire"><h4>Ce qu'il faut faire</h4>
        ${ctx.voit && ctx.voit('sante') ? '<div class="btns"><button type="button" class="btn" data-a="sante">Consigne guidée (module Santé)</button>' + boutonDiag6() + '</div>' : ''}
        ${consignesValidees()}
        ${MASQUER_ANCIENNES_DOSES ? `<p class="vx-masque"><b>${escH(CONSIGNE_TRAITEMENT)}</b></p>` : ''}
        <label for="vxMf">Fiche suivie ${MASQUER_ANCIENNES_DOSES ? '(le nom seulement)' : '(fiches validées de la base santé)'}</label><select id="vxMf"><option value="">Chargement des fiches…</option></select>
        <div class="vx-mf-detail"></div></div>
      <div class="veaux-deux"><div><label for="vxMd">Traitement : début</label><input id="vxMd" type="date" value="${escH(v.traitDebut || a)}"></div>
        <div><label for="vxMe">Fin</label><input id="vxMe" type="date" value="${escH(v.traitFin || '')}"></div></div>
      <label>Réhydratant, à partir d'aujourd'hui (3 jours au plus)</label>${chipsH('rehyd', [['', 'Non'], ['1', '1 jour'], ['2', '2 jours'], ['3', '3 jours']], rehydActif(v, a) ? '' : '')}
      <label for="vxMr">À revoir le</label><input id="vxMr" type="date" value="${escH(plusJours(a, 1))}">`, async q => {
      const signes = lireChips(zone, 'signes');
      if (!signes.length) throw new Error('Choisis au moins un signe.');
      const f = q('#vxMf').value, fiche = f ? (q('#vxMf').selectedOptions[0] || {}).textContent : '', rh = lireChips(zone, 'rehyd');
      const debut = val(q, '#vxMd'), fin = val(q, '#vxMe');
      if (f && !fin) throw new Error('Note la date de fin du traitement (fiche).');
      graves[v.numero] = val(q, '#vxMo');
      const r = await ecrire('malade', {_id: id, _file: !!st.photo, numero: v.numero, signes, observations: val(q, '#vxMo'), photo: st.photo ? {base64: st.photo.base64, type: st.photo.type || 'image/jpeg'} : null, photoLe: st.le,
        choixExemple: st.exemple || '', fiche, traitDebut: f || fin ? debut : '', traitFin: fin, rehydratant: !!rh, rehydJours: rh ? +rh : 0, rehydDebut: a, revoirLe: val(q, '#vxMr')});
      return {texte: `Veau ${v.numero} noté malade.${st.photo ? ` Photo enregistrée (${prenom}, ${String(st.le).slice(11, 16)})` : ''}${r.enAttente ? ' – envoi dès que le réseau revient' : ''}.`};
    }, 'Enregistrer le veau malade');
    /* dès qu'on touche ou écrit un signe grave, avant la photo et même sans réseau */
    const majGrave = () => { const z = zone.querySelector('.vx-grave-z'); if (z) z.innerHTML = signeGraveVeau(lireChips(zone, 'signes') || [], zone.querySelector('#vxMo').value); };
    zone.querySelector('[data-g="signes"]').addEventListener('click', majGrave); zone.querySelector('#vxMo').addEventListener('input', majGrave); majGrave();
    const garder = x => { if (x && x.photo) { st.photo = x.photo; st.le = st.le || (maintenant().date + ' ' + maintenant().heure); } if (x && x.choixExemple) st.exemple = x.choixExemple.titre || x.choixExemple.id || ''; };
    photoLibre(zone.querySelector('[data-ph="malade"]'), 'veaux_malade', v.numero, garder);
    const sel = zone.querySelector('#vxMf'), det = zone.querySelector('.vx-mf-detail');
    fichesVeau(ctx).then(F => {
      sel.innerHTML = `<option value="">Aucune : pas de médicament (soins simples)</option>${F.liste.map(p => `<option value="${escH(p.id)}">${escH(p.id + ' – ' + p.titre)}</option>`).join('')}`;
      if (!F.liste.length) det.innerHTML = '<div class="alert w">Pas de fiche validée pour les veaux dans la base santé. Suis la consigne guidée ou appelle Kevin. Aucun antibiotique ni anti-inflammatoire sans fiche validée.</div>';
      sel.addEventListener('change', () => { det.innerHTML = sel.value ? htmlFiche(F, sel.value) : ''; });
    }).catch(e => { sel.innerHTML = '<option value="">Fiches santé pas lues</option>'; det.innerHTML = `<div class="alert w">Fiches santé pas lues (${escH(e.message)}) : appelle Kevin avant de traiter.</div>`; });
  }
  /* photo possible : « Continuer sans photo » sans raison à donner */
  function photoLibre(bloc, cle, ref, garder) {
    etapePhoto(ctx, bloc, {cle, titre: 'Photo du veau malade', aide: 'Le veau entier, ou ce qui ne va pas (bouses, nombril…).', exemples: 'veau_diarrhee', obligatoire: 'non', ref, surChange: garder}).then(garder).catch(() => {});
    const passer = bloc.querySelector('.pe-passer');
    if (passer) passer.textContent = 'Continuer sans photo';
  }
  /* ----- un veau qui n'est pas dans la liste ----- */
  function formAutre(dep) {
    dep = dep || {};
    S.ecran = 'autre'; S.numero = null;
    const diag = santeOuverte(ctx);
    zone.innerHTML = `<button type="button" class="btn" data-a="retour">← Niches</button>
      <div class="card vx-form vx-autre-f"><h3>Un autre veau</h3>
        <label for="vxAn">Numéro</label><input id="vxAn" inputmode="numeric" autocomplete="off" value="${escH(dep.texte || '')}">
        ${chipsH('qui', [['veau', 'N° du veau'], ['mere', 'Pas de boucle : n° de sa mère']], dep.mere ? 'mere' : 'veau')}
        <label for="vxAa">Âge en jours (si tu le sais)</label><input id="vxAa" inputmode="numeric" autocomplete="off" value="${escH(dep.age || '')}">
        <div class="btns">${diag ? '<button type="button" class="btn p vx-reponse-b" data-autre="diag">Faire le diagnostic</button>' : ''}
          <button type="button" class="btn${diag ? '' : ' p'} vx-reponse-b" data-autre="noter">Noter seulement</button></div><div class="vx-msg"></div></div>`;
    brancherChips(zone);
    const msg = zone.querySelector('.vx-msg');
    const lire = () => {
      const texte = zone.querySelector('#vxAn').value.trim(), mere = lireChips(zone, 'qui') === 'mere', n = numeroAutre(texte, mere), ag = zone.querySelector('#vxAa').value.trim();
      if (!n) { msg.innerHTML = '<div class="alert b">Tape le numéro : 3 à 6 chiffres.</div>'; return null; }
      if (ag && !/^\d{1,3}$/.test(ag)) { msg.innerHTML = '<div class="alert b">Âge : un nombre de jours, ou rien.</div>'; return null; }
      msg.innerHTML = '';
      return {n, age_j: ag ? +ag : null};
    };
    zone.querySelectorAll('[data-autre]').forEach(b => b.addEventListener('click', async () => {
      const x = lire(); if (!x) return;
      const v = D.veaux.find(y => y.numero === x.n.numero && y.statut !== 'sorti');
      if (b.dataset.autre === 'noter') { if (v) { S.numero = v.numero; return formMalade(v); } return formNote(x.n, x.age_j); }
      if (!(await allerDiag(ctx, paramsDiag(v ? v.numero : x.n.sante, v, auj(), {age_j: x.age_j})))) msg.innerHTML = '<div class="alert w">Le diagnostic n\'est pas encore sur ce téléphone. Appelle Kevin ou Xavier, puis « Noter seulement ».</div>';
    }));
  }
  function formNote(n, age) {
    const st = {photo: null, le: ''}, id = idSaisie('vn');
    S.numero = null;
    zone.innerHTML = `<button type="button" class="btn" data-a="autre">← Un autre veau</button>
      <div class="card vx-form"><h3>Veau ${escH(n.numero)} malade</h3><p class="mut">${age !== null ? escH(age) + ' jours. ' : ''}Pas de fiche : c'est noté dans l'historique.</p>
        <label>Ce qui ne va pas</label>${chipsH('signes', SIGNES, [], true)}<div class="vx-ph" data-ph="note"></div>
        <label for="vxMo">Ce que tu vois</label><textarea id="vxMo" rows="2" maxlength="500"></textarea><div class="vx-grave-z"></div>
        <div class="btns"><button type="button" class="btn p" data-ok>Noter le veau malade</button></div><div class="vx-msg"></div></div>`;
    brancherChips(zone);
    const msg = zone.querySelector('.vx-msg'), bt = zone.querySelector('[data-ok]');
    const majGrave = () => { zone.querySelector('.vx-grave-z').innerHTML = signeGraveVeau(lireChips(zone, 'signes') || [], zone.querySelector('#vxMo').value); };
    zone.querySelector('[data-g="signes"]').addEventListener('click', majGrave); zone.querySelector('#vxMo').addEventListener('input', majGrave);
    photoLibre(zone.querySelector('[data-ph="note"]'), 'veaux_malade', n.numero, x => { if (x && x.photo) { st.photo = x.photo; st.le = st.le || (maintenant().date + ' ' + maintenant().heure); } });
    bt.addEventListener('click', async () => {
      bt.disabled = true; msg.innerHTML = '';
      try {
        const r = await ecrire('malade_note', {_id: id, id, _file: !!st.photo, numero: n.numero, signes: lireChips(zone, 'signes') || [], observations: zone.querySelector('#vxMo').value.trim(), age_j: age,
          photo: st.photo ? {base64: st.photo.base64, type: st.photo.type || 'image/jpeg'} : null, photoLe: st.le});
        bandeau(`Veau ${n.numero} noté malade. Veau pas dans la liste${r.enAttente ? ' – envoi dès que le réseau revient' : ''}.`, 'o');
        liste();
      } catch (e) { msg.innerHTML = `<div class="alert b">${escH(e.message)}</div>`; bt.disabled = false; }
    });
  }
  function formSuivi(v) {
    const a = auj(), st = {photo: null, raison: null};
    const dest = (() => { const l = responsables(ctx).filter(p => normPrenom(p) !== normPrenom(prenom)); return l[0] || 'kevin'; })();
    formulaire(`Revoir le veau ${escH(v.numero)}`, `<p class="mut">${escH(v.signes || '')}${v.ficheSoin ? ' · fiche ' + escH(v.ficheSoin) : ''}</p>
      <label>Comment il va ?</label>${chipsH('res', [['mieux', 'Mieux'], ['pareil', 'Pareil'], ['pire', 'Pire']], '')}
      <div class="vx-ph" data-ph="suivi"></div>
      <label for="vxUr">Remarque</label><input id="vxUr" maxlength="300">
      <label for="vxUd">À revoir le (vide = plus besoin)</label><input id="vxUd" type="date" value="${escH(plusJours(a, 1))}">
      <p class="mut">« Pire » : un message part à ${escH(dest === 'kevin' ? 'Kevin' : dest)}.</p>`, async q => {
      const r = lireChips(zone, 'res'); if (!r) throw new Error('Mieux, pareil ou pire ?');
      if (!st.photo && !st.raison) throw new Error('Prends une photo (ou choisis pourquoi pas de photo).');
      graves[v.numero] = val(q, '#vxUr');
      await ecrire('suivi', {_file: !!st.photo, numero: v.numero, resultat: r, remarque: val(q, '#vxUr'), revoirLe: val(q, '#vxUd'),
        photo: st.photo ? {base64: st.photo.base64, type: st.photo.type || 'image/jpeg'} : null, raison: st.raison || ''});
      if (r === 'pire' && ctx.messages && typeof ctx.messages.envoyer === 'function') {
        try { await ctx.messages.envoyer({a: dest, texte: `Veau ${v.numero} (${lieuDe(D.allee, v.emplacement)}) : PIRE au contrôle de ${prenom}. ${v.signes || ''}`.trim(), lien: 'veaux?veau=' + v.numero}); } catch (e) {}
        return {texte: `Noté : pire. Message envoyé à ${dest === 'kevin' ? 'Kevin' : dest}. Appelle Kevin (sinon Xavier) si le veau est mal.`};
      }
      return {texte: 'Contrôle noté : ' + r + '.'};
    });
    zone.querySelector('[data-g="res"]').addEventListener('click', () => { const r = lireChips(zone, 'res'); zone.querySelector('#vxUd').value = r === 'mieux' ? (v.traitFin && v.traitFin > a ? v.traitFin : '') : plusJours(a, 1); });
    const garder = x => { if (x) { st.photo = x.photo || null; st.raison = x.photo ? null : x.raison; } };
    etapePhoto(ctx, zone.querySelector('[data-ph="suivi"]'), {cle: 'veaux_suivi', titre: 'Photo du veau aujourd\'hui', aide: 'Pour comparer avec la première photo.', exemples: 'veau_diarrhee', obligatoire: 'presque', ref: v.numero, surChange: garder}).then(garder).catch(() => {});
  }
  function formFin(v) {
    formulaire(`Fin du traitement – veau ${escH(v.numero)}`, `<p class="mut">Malade depuis le ${escH(dateFr(v.maladeDepuis))} · ${escH(v.signes || '')}. Tout reste dans l'historique du veau.</p>
      ${chipsH('gueri', [['oui', 'Guéri'], ['non', 'Pas guéri']], '')}<label for="vxXr">Remarque</label><input id="vxXr" maxlength="300">`, async q => {
      const g = lireChips(zone, 'gueri'); if (!g) throw new Error('Guéri ou pas ?');
      await ecrire('traitement_fin', {numero: v.numero, gueri: g, remarque: val(q, '#vxXr')});
      return {texte: g === 'non' ? 'Noté : pas guéri. Appelle Kevin (sinon Xavier).' : 'Fin du traitement notée.'};
    }, 'Fin du traitement');
  }
  function formRehyd(v) {
    const a = auj(), actif = rehydActif(v, a);
    formulaire(`Réhydratant – veau ${escH(v.numero)}`, actif ? `<p>En cours : jour <b>${rehydJour(v, a)}/3</b> (du ${escH(dateFr(v.rehydDebut))} au ${escH(dateFr(v.rehydFin))}).</p>${chipsH('quoi', [['arreter', 'Arrêter aujourd\'hui']], 'arreter')}`
      : `<label for="vxRd">Début</label><input id="vxRd" type="date" value="${a}"><label>Combien de jours ? (3 au plus)</label>${chipsH('jours', [['1', '1'], ['2', '2'], ['3', '3']], '3')}`, async q => {
      if (actif) { await ecrire('rehydratant', {numero: v.numero, arreter: true}); return {texte: 'Réhydratant arrêté.'}; }
      await ecrire('rehydratant', {numero: v.numero, debut: val(q, '#vxRd'), jours: +(lireChips(zone, 'jours') || 3)});
      return {texte: 'Réhydratant noté.'};
    }, actif ? 'Arrêter le réhydratant' : 'Noter le réhydratant');
  }
  /* ----- Kevin : plan lacté (en haut de l'écran) ----- */
  function formPlan() {
    const p = copie(D.plan);
    const ligne = (x, i) => `<tr data-i="${i}"><td><input class="vx-p-de" inputmode="numeric" value="${x.de}"></td><td><input class="vx-p-a" inputmode="numeric" value="${x.a === null ? '' : x.a}" placeholder="et +"></td>
      <td><select class="vx-p-type">${Object.keys(TYPES).map(k => `<option value="${k}"${k === x.type ? ' selected' : ''}>${TYPES[k].titre}</option>`).join('')}</select></td>
      <td><input class="vx-p-l" inputmode="decimal" value="${String(x.litres).replace('.', ',')}"></td>
      <td><select class="vx-p-m">${Object.keys(MOMENTS).map(k => `<option value="${k}"${k === x.moment ? ' selected' : ''}>${MOMENTS[k]}</option>`).join('')}</select></td>
      <td><input class="vx-p-t" maxlength="120" value="${escH(x.texte || '')}"></td><td><button type="button" class="btn petit" data-suppr="${i}" aria-label="Supprimer la ligne">×</button></td></tr>`;
    const cal = p.calendrier, ci = (k, f) => `<input class="vx-cal" data-k="${k}" data-f="${f}" inputmode="numeric" value="${cal[k][f] === null || cal[k][f] === undefined ? '' : cal[k][f]}">`;
    zone.innerHTML = `<button type="button" class="btn" data-a="retour">← Niches</button><div class="card vx-form vx-plan-ed"><h3>Plan lacté (Kevin)</h3>
      <p class="mut">Litres par buvée. « De » et « à » = jours de vie (J1 = jour de la naissance ; « à » vide = et plus). La 1re ligne qui contient le jour compte.</p>
      <div class="vx-tableau"><table class="vx-table"><thead><tr><th>De J</th><th>À J</th><th>Lait</th><th>Litres</th><th>Quand</th><th>Texte</th><th></th></tr></thead><tbody>${p.paliers.map(ligne).join('')}</tbody></table></div>
      <div class="btns deux"><button type="button" class="btn" data-ajout>+ Ligne</button><button type="button" class="btn" data-defaut>Plan de la demande (06/12)</button></div>
      <h4>Calendrier des soins (jours de vie)</h4><p class="mut">Repris des repères de l'Excel « Niches », à confirmer par le vétérinaire.</p>
      <table class="vx-table"><tbody>
        <tr><td>Rispoval</td><td>de J ${ci('rispoval', 'de')}</td><td>à J ${ci('rispoval', 'a')}</td></tr>
        <tr><td>Écornage</td><td>de J ${ci('ecornage', 'de')}</td><td>à J ${ci('ecornage', 'a')}</td></tr>
        <tr><td>Bovigrip</td><td>de J ${ci('bovigrip', 'de')}</td><td>à J ${ci('bovigrip', 'a')}</td></tr>
        <tr><td>Rappel Bovigrip</td><td>jours après le 1er ${ci('rappel', 'jours')}</td><td>prévenir ${ci('rappel', 'avant')} j avant, retard après ${ci('rappel', 'marge')} j</td></tr>
        <tr><td>Sevrage</td><td>à J ${ci('sevrage', 'de')} <small>(vide = plan)</small></td><td>retard après ${ci('sevrage', 'marge')} j</td></tr>
        <tr><td>Baycox</td><td>jours après le sevrage ${ci('baycox', 'jours')}</td><td>retard après ${ci('baycox', 'marge')} j</td></tr></tbody></table>
      <label for="vxPg">Additifs : grammes par litre de PLE (vide = pas affiché)</label><input id="vxPg" inputmode="decimal" value="${p.additifs_g_par_litre ? String(p.additifs_g_par_litre).replace('.', ',') : ''}">
      <div class="vx-p-ctrl"></div><div class="btns"><button type="button" class="btn p" data-ok>Enregistrer le plan</button></div><div class="vx-msg"></div></div>`;
    const lire = () => {
      const pl = {paliers: [...zone.querySelectorAll('tbody tr[data-i]')].map(tr => ({de: tr.querySelector('.vx-p-de').value, a: tr.querySelector('.vx-p-a').value, type: tr.querySelector('.vx-p-type').value,
        litres: tr.querySelector('.vx-p-l').value, moment: tr.querySelector('.vx-p-m').value, texte: tr.querySelector('.vx-p-t').value})), calendrier: copie(cal), additifs_g_par_litre: zone.querySelector('#vxPg').value};
      zone.querySelectorAll('.vx-cal').forEach(i => { const n = numF(i.value); pl.calendrier[i.dataset.k][i.dataset.f] = n === null ? null : Math.round(n); });
      return normaliserPlan(pl);
    };
    const controle = () => { const c = verifierPlan(lire()); zone.querySelector('.vx-p-ctrl').innerHTML = c.erreurs.map(x => `<div class="alert b">${escH(x)}</div>`).join('') + c.avertissements.map(x => `<div class="alert w">${escH(x)}</div>`).join(''); return c; };
    const redessiner = paliers => { p.paliers = paliers; zone.querySelector('tbody').innerHTML = paliers.map(ligne).join(''); controle(); };
    zone.querySelector('.vx-plan-ed').addEventListener('input', controle);
    zone.querySelector('.vx-plan-ed').addEventListener('change', controle);
    zone.querySelector('.vx-plan-ed').addEventListener('click', async e => {
      const s = e.target.closest('[data-suppr]'); if (s) { const l = lire().paliers; l.splice(+s.dataset.suppr, 1); return redessiner(l); }
      if (e.target.closest('[data-ajout]')) { const l = lire().paliers; const der = l[l.length - 1]; l.push({de: der ? (der.a || der.de) + 1 : 1, a: null, type: 'ple', litres: 3, moment: 'matin_soir', texte: ''}); return redessiner(l); }
      if (e.target.closest('[data-defaut]')) return redessiner(copie(PLAN_DEFAUT.paliers));
      if (e.target.closest('[data-ok]')) {
        const c = controle(), msg = zone.querySelector('.vx-msg');
        if (c.erreurs.length) { msg.innerHTML = '<div class="alert b">Corrige les erreurs en rouge.</div>'; return; }
        const pl = lire(); delete pl.modifie_par; delete pl.modifie_le;
        try { await ecrire('plan_ecrire', {plan: pl}); bandeau('Plan lacté enregistré.', 'o'); liste(); } catch (x) { msg.innerHTML = `<div class="alert b">${escH(x.message)}</div>`; }
      }
    });
    controle();
  }
  function formAllee() {
    S.numero = null;
    formulaire("Allée des niches (Kevin)", `<p class="mut">Une ligne par place, d'ouest en est. « 12 » = niche 12 ; « case : Box 1 » = case à plusieurs veaux ; « repère : Silo » = repère dans l'allée.</p>
      <textarea id="vxAt" rows="16" class="vx-mono">${escH(ecrireAllee(D.allee))}</textarea><div class="vx-a-ctrl mut"></div>`, async q => {
      const r = lireAllee(q('#vxAt').value);
      if (r.erreurs.length) throw new Error(r.erreurs[0]);
      if (!r.allee.length) throw new Error("L'allée est vide.");
      await ecrire('allee_ecrire', {allee: r.allee});
      return {texte: 'Allée enregistrée.', ensuite: liste};
    }, "Enregistrer l'allée", 'retour');
    const t = zone.querySelector('#vxAt'), c = zone.querySelector('.vx-a-ctrl');
    const maj = () => { const r = lireAllee(t.value); c.innerHTML = r.erreurs.length ? r.erreurs.map(escH).join('<br>') : `${r.allee.filter(x => x.type === 'niche').length} niches, ${r.allee.filter(x => x.type === 'case').length} cases, ${r.allee.filter(x => x.type === 'repere').length} repères.`; };
    t.addEventListener('input', maj); maj();
  }
}

/* ---------- onglets « Naissances » et « Lait tank 2 » (v0.4, inchangés) ---------- */
function vueNaissances(zone, ctx, montrer, majAvis) {
  const etat = {vue: 'accueil', liste: null, lait: null};

  async function charger() {
    try { etat.liste = await ctx.api('veaux.liste', {}); }
    catch (e) { etat.liste = {erreur: e.message}; }
    await remettreBuvees(ctx, etat.liste.buvees); etat.liste.buvees = MEM.buvees || []; majAvis();
    try { etat.lait = await ctx.api('veaux.lait', {jours: 7}); }
    catch (e) { etat.lait = {erreur: e.message}; }
    if (etat.vue === 'accueil') accueil();
  }

  function accueil() {
    etat.vue = 'accueil';
    if (montrer === 'lait') { zone.innerHTML = carteLait(); return; }
    const L = etat.liste || {};
    const nais = L.naissances || [], att = L.attendus || [], buv = L.buvees || [];
    const boutonBuvee = (m, titre) => { const e = etatBuvee(buv, m, maintenant().date); return `<button class="veaux-gros ${e && e.tousBu ? '' : 'veaux-orange'}" data-v="buvee" data-m="${m}"><b>${titre}</b><span>${escH(texteBuvee(e))}</span></button>`; };
    zone.innerHTML = `<div class="veaux-actions">
        <button class="veaux-gros" data-v="naissance"><b>Nouvelle naissance</b><span>mère, boucle, pesée, colostrum</span></button>
        ${boutonBuvee('matin', 'Buvée du matin')}
        ${boutonBuvee('soir', 'Buvée du soir')}
      </div>
      ${L.erreur ? `<div class="alert w">${escH(L.erreur)}</div>` : ''}
      ${att.length ? `<div class="card veaux-liste"><h3>Vêlages attendus</h3>${att.slice(0, 12).map(a => `<div class="veaux-ligne"><b>${escH(jjmm(a.vp))}</b><span>${escH(a.n)} · ${a.cat === 'G' ? 'génisse' : 'vache'}</span><small class="mut">${escH(a.lieu || '')}</small></div>`).join('')}</div>` : ''}
      <div class="card veaux-liste"><h3>Naissances des 14 derniers jours</h3>${nais.length ? nais.map(n => `<div class="veaux-ligne"><b>${escH(jjmm(n.date))}</b><span>${escH(n.veau || 'sans boucle')} · ${escH(n.sexe || '')} · mère ${escH(n.mere)}<br><small class="mut">${n.poids ? escH(n.poids) + ' kg' : 'pas pesé'} · Brix ${n.brix ? escH(n.brix) + ' %' : '—'} · colostrum ${n.colostrumL ? escH(n.colostrumL) + ' L' : '—'}</small></span><small class="${n.boucle === 'oui' ? 'veaux-ok' : 'veaux-orange-t'}">${n.boucle === 'oui' ? 'bouclé' : 'à boucler'}</small></div>`).join('') : '<p class="mut">Aucune naissance notée.</p>'}</div>
`;
  }

  /* lait des veaux : 7 derniers jours (rapport Horizon importé chaque jour) */
  function carteLait() {
    const L = etat.lait;
    if (!L) return '<div class="card veaux-liste"><h3>Lait des veaux</h3><p class="mut">Chargement…</p></div>';
    if (L.erreur) return `<div class="card veaux-liste"><h3>Lait des veaux</h3><div class="alert w">${escH(L.erreur)}</div></div>`;
    const j = L.jours || [];
    if (!j.length) return '<div class="card veaux-liste"><h3>Lait des veaux</h3><p class="mut">Pas encore de rapport Horizon importé.</p></div>';
    const u = j.find(x => x.unite) ? j.find(x => x.unite).unite : '';
    const f = v => (Math.round((Number(v) || 0) * 10) / 10).toLocaleString('fr-FR');
    const kevin = ['kevin', 'admin'].includes(String(((ctx && ctx.utilisateur) || {}).role || '').toLowerCase());
    const inconnues = [...new Set(j.map(x => x.inconnues).filter(Boolean).join(' ; ').split(' ; ').filter(Boolean))];
    return `<div class="card veaux-liste veaux-lait"><h3>Lait des veaux${u ? ' (' + escH(u) + ')' : ''}</h3>
      <table class="veaux-table"><thead><tr><th>Jour</th><th>Veaux</th><th>Jeté</th><th>Tank 1</th></tr></thead><tbody>
      ${j.map(x => `<tr${x.complet ? '' : ' class="veaux-partiel"'}><td>${escH(jjmm(x.date))}${x.complet ? '' : ' *'}</td><td><b>${f(x.veaux)}</b></td><td>${f(x.egout)}</td><td>${f(x.tank1)}</td></tr>`).join('')}
      </tbody></table>
      <p class="mut">Veaux = tank 2 + M4Use. Jeté = égout. * jour pas complet dans l'export.</p>
      ${kevin && inconnues.length ? `<div class="alert w">Destination pas reconnue dans Horizon : ${escH(inconnues.join(', '))}. Kevin : réglage veaux.lait_destinations.</div>` : ''}</div>`;
  }

  zone.addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    if (b.dataset.v === 'naissance') formNaissance();
    if (b.dataset.v === 'buvee') formBuvee(b.dataset.m);
    if (b.dataset.v === 'retour') { accueil(); charger(); }
  });

  function chips(nom, options) {
    return `<div class="veaux-chips" data-g="${nom}">${options.map(o => `<button type="button" class="veaux-chip" data-c="${escH(o[0])}" aria-pressed="false">${escH(o[1])}</button>`).join('')}</div>`;
  }
  function brancherChips(racine, valeurs) {
    racine.querySelectorAll('.veaux-chips[data-g]').forEach(g => g.addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      valeurs[g.dataset.g] = b.dataset.c;
      g.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', x === b));
      g.dispatchEvent(new CustomEvent('choix', {detail: b.dataset.c}));
    }));
  }

  async function formNaissance() {
    etat.vue = 'naissance';
    const t = maintenant(), seuil = numF(await reglage(ctx, 'veaux.brix_seuil', 22)) ?? 22;
    const litres = await reglage(ctx, 'veaux.colostrum_litres', 4), heures = await reglage(ctx, 'veaux.colostrum_heures', 2);
    const att = ((etat.liste || {}).attendus || []).map(a => a.n);
    const v = {sexe: '', etatVeau: 'vivant', boucle: '', facon: ''};
    zone.innerHTML = `<button class="btn" data-v="retour">← Retour</button>
      <div class="card">
        <div class="veaux-etape"><h3><span class="veaux-num">1</span>La naissance</h3>
          <label for="vxMere">N° de la mère</label><input id="vxMere" inputmode="numeric" list="vxAtt" autocomplete="off" placeholder="ex. 3668">
          <datalist id="vxAtt">${att.map(n => `<option value="${escH(n)}">`).join('')}</datalist>
          <div class="veaux-deux"><div><label for="vxDate">Date</label><input id="vxDate" type="date" value="${t.date}"></div><div><label for="vxHeure">Heure</label><input id="vxHeure" type="time" value="${t.heure}"></div></div>
          <label>Sexe</label>${chips('sexe', [['Femelle', 'Femelle'], ['Mâle', 'Mâle']])}
          <label>Le veau</label>${chips('etatVeau', [['vivant', 'Vivant'], ['mort-né', 'Mort-né']])}
        </div>
        <div class="veaux-etape" data-bloc="vivant"><h3><span class="veaux-num">2</span>Boucle</h3>
          ${chips('boucle', [['oui', 'Boucle posée'], ['non', 'Pas encore']])}
          <label for="vxBoucle">N° de boucle</label><input id="vxBoucle" inputmode="numeric" autocomplete="off" placeholder="lu sur la photo ou tapé">
          <div class="veaux-ph" data-ph="boucle"></div>
        </div>
        <div class="veaux-etape" data-bloc="vivant"><h3><span class="veaux-num">3</span>Pesée à la bascule</h3>
          <label for="vxPoids">Poids (kg)</label><input id="vxPoids" inputmode="decimal" placeholder="kg">
          <div class="veaux-ph" data-ph="pesee"></div>
        </div>
        <div class="veaux-etape" data-bloc="vivant"><h3><span class="veaux-num">4</span>Brix du colostrum</h3>
          <label for="vxBrix">Brix (%) au réfractomètre</label><input id="vxBrix" inputmode="decimal" placeholder="%">
          <div id="vxBrixAvis" class="veaux-repere"></div>
          <div class="veaux-ph" data-ph="brix"></div>
        </div>
        <div class="veaux-etape" data-bloc="vivant"><h3><span class="veaux-num">5</span>Colostrum bu</h3>
          <div class="veaux-deux"><div><label for="vxLitres">Litres bus</label><input id="vxLitres" inputmode="decimal" placeholder="L"></div><div><label for="vxHeureBu">Heure</label><input id="vxHeureBu" type="time"></div></div>
          <label>Comment</label>${chips('facon', [['seau-tétine', 'Seau à tétine'], ['biberon', 'Biberon'], ['sonde', 'Sonde'], ['sous la mère', 'Sous la mère']])}
          <p class="veaux-repere">Repère (conseil – à valider par Kevin) : ${escH(litres)} L dans les ${escH(heures)} h après la naissance.</p>
        </div>
        <label for="vxRq">Remarque</label><textarea id="vxRq" rows="2" placeholder="ce que tu as vu"></textarea>
        <div class="btns"><button class="btn p" id="vxOk">Enregistrer la naissance</button></div>
        <div id="vxMsg"></div>
      </div>`;
    brancherChips(zone, v);
    const photos = {};
    const lance = (cle, titre, aide, exemples, champ) => {
      const bloc = zone.querySelector(`[data-ph="${cle}"]`);
      photos[cle] = {fait: false};
      etapePhoto(ctx, bloc, {cle: 'veaux_' + cle, titre, aide, exemples, obligatoire: 'presque', lireChiffre: true}).then(r => {
        photos[cle] = {fait: true, ...r};
        const c = zone.querySelector(champ);
        if (r && r.chiffreLu && c && !c.value) { const n = r.chiffreLu.nombre ?? r.chiffreLu.texte; if (n !== undefined && n !== null) { c.value = String(n).replace('.', ','); c.dispatchEvent(new Event('input')); } }
      }).catch(() => {});
    };
    lance('boucle', 'Photo de la boucle', 'Le numéro doit se lire.', 'veaux_boucle', '#vxBoucle');
    lance('pesee', "Photo de l'écran de la bascule", 'Le chiffre du poids doit se lire.', 'veaux_bascule', '#vxPoids');
    lance('brix', 'Photo du réfractomètre', 'La ligne ou le chiffre doit se lire.', 'veaux_brix', '#vxBrix');
    zone.querySelector('[data-g="etatVeau"]').addEventListener('choix', e => zone.querySelectorAll('[data-bloc="vivant"]').forEach(b => b.classList.toggle('hide', e.detail === 'mort-né')));
    zone.querySelector('[data-g="etatVeau"] [data-c="vivant"]').setAttribute('aria-pressed', 'true');
    zone.querySelector('#vxBrix').addEventListener('input', e => {
      const b = numF(e.target.value), z = zone.querySelector('#vxBrixAvis');
      if (b === null) { z.textContent = ''; return; }
      z.innerHTML = b >= seuil ? `<span class="veaux-ok">Bon colostrum (${escH(b)} % ≥ ${escH(seuil)} %).</span>` : `<span class="veaux-alerte">Colostrum faible (${escH(b)} % sous ${escH(seuil)} %) : prévenir Kevin.</span>`;
    });
    zone.querySelector('#vxOk').addEventListener('click', async () => {
      const msg = zone.querySelector('#vxMsg'), val = s => zone.querySelector(s).value.trim();
      const vivant = v.etatVeau !== 'mort-né';
      const err = [];
      if (!val('#vxMere')) err.push('le n° de la mère');
      if (!v.sexe) err.push('le sexe');
      if (vivant) {
        if (!v.boucle) err.push('boucle posée ou pas');
        const p = numF(val('#vxPoids')); if (val('#vxPoids') && (p === null || p < 10 || p > 90)) err.push('un poids entre 10 et 90 kg');
        const b = numF(val('#vxBrix')); if (val('#vxBrix') && (b === null || b < 5 || b > 40)) err.push('un Brix entre 5 et 40 %');
        const l = numF(val('#vxLitres')); if (val('#vxLitres') && (l === null || l < 0 || l > 8)) err.push('des litres entre 0 et 8');
        ['boucle', 'pesee', 'brix'].forEach(k => { if (!photos[k].fait && (k !== 'boucle' || v.boucle === 'oui') && (k !== 'pesee' || val('#vxPoids')) && (k !== 'brix' || val('#vxBrix'))) err.push('la photo ' + ({boucle: 'de la boucle', pesee: 'de la bascule', brix: 'du réfractomètre'})[k] + ' (ou une raison)'); });
      }
      if (err.length) { msg.innerHTML = `<div class="alert b">Il manque : ${escH(err.join(', '))}.</div>`; return; }
      const ph = k => vivant && photos[k].fait ? {photo: photos[k].photo || null, raison: photos[k].raison || null, choixExemple: photos[k].choixExemple || null, chiffreLu: photos[k].chiffreLu || null} : null;
      const d = {_ecriture: true, mere: val('#vxMere'), date: val('#vxDate'), heure: val('#vxHeure'), sexe: v.sexe, etatVeau: v.etatVeau,
        boucle: vivant ? v.boucle : '', numeroVeau: vivant ? val('#vxBoucle') : '', poids: vivant ? numF(val('#vxPoids')) : null, brix: vivant ? numF(val('#vxBrix')) : null,
        colostrumL: vivant ? numF(val('#vxLitres')) : null, colostrumHeure: vivant ? val('#vxHeureBu') : '', colostrumFacon: vivant ? v.facon : '', remarque: val('#vxRq'),
        photos: {boucle: ph('boucle'), pesee: ph('pesee'), brix: ph('brix')}};
      const bouton = zone.querySelector('#vxOk'); bouton.disabled = true;
      try {
        await ctx.api('veaux.naissance', d);
        msg.innerHTML = `<div class="alert o">Naissance enregistrée${navigator.onLine === false ? ' (envoi dès que le réseau revient)' : ''}. Merci.</div>`;
        if (d.brix !== null && d.brix < seuil && ctx.messages && typeof ctx.messages.envoyer === 'function') {
          try { await ctx.messages.envoyer({a: 'kevin', texte: `Colostrum faible : Brix ${d.brix} % (mère ${d.mere}, veau ${d.numeroVeau || 'sans boucle'}).`, lien: 'veaux'}); } catch (e) {}
        }
        setTimeout(() => { accueil(); charger(); }, 1200);
      } catch (e) { msg.innerHTML = `<div class="alert b">${escH(e.message)}</div>`; bouton.disabled = false; }
    });
  }

  function formBuvee(moment) {
    etat.vue = 'buvee';
    const v = {moment: moment || 'matin', tous: ''};
    zone.innerHTML = `<button class="btn" data-v="retour">← Retour</button>
      <div class="card"><h3>Buvée des veaux</h3>
        ${chips('moment', [['matin', 'Matin'], ['soir', 'Soir']])}
        <label>Tous les veaux ont bu ?</label>${chips('tous', [['oui', 'Oui, tous'], ['non', 'Non']])}
        <div id="vxPasBu" class="hide"><label for="vxNums">N° des veaux qui n'ont pas bu (ou pas tout)</label><input id="vxNums" inputmode="numeric" placeholder="ex. 5210, 5214">
          <div class="veaux-ph" data-ph="refus"></div></div>
        <label for="vxRqB">Remarque</label><textarea id="vxRqB" rows="2" placeholder="diarrhée, veau mou…"></textarea>
        <div class="btns"><button class="btn p" id="vxOkB">Enregistrer la buvée</button></div><div id="vxMsgB"></div>
      </div>`;
    brancherChips(zone, v);
    zone.querySelector(`[data-g="moment"] [data-c="${v.moment}"]`).setAttribute('aria-pressed', 'true');
    let photoRefus = null;
    zone.querySelector('[data-g="tous"]').addEventListener('choix', e => {
      zone.querySelector('#vxPasBu').classList.toggle('hide', e.detail !== 'non');
      if (e.detail === 'non' && !photoRefus) {
        photoRefus = {fait: false};
        etapePhoto(ctx, zone.querySelector('[data-ph="refus"]'), {cle: 'veaux_refus_buvee', titre: 'Photo du veau qui ne boit pas', aide: 'Facultatif.', exemples: 'veaux_refus', obligatoire: 'non', lireChiffre: false})
          .then(r => { photoRefus = {fait: true, ...r}; }).catch(() => {});
      }
    });
    zone.querySelector('#vxOkB').addEventListener('click', async () => {
      const msg = zone.querySelector('#vxMsgB');
      if (!v.tous) { msg.innerHTML = '<div class="alert b">Dis si tous les veaux ont bu.</div>'; return; }
      const nums = zone.querySelector('#vxNums').value.trim();
      if (v.tous === 'non' && !nums) { msg.innerHTML = '<div class="alert b">Note les n° des veaux qui n\'ont pas bu.</div>'; return; }
      const d = {_ecriture: true, date: maintenant().date, moment: v.moment, tous: v.tous, pasBu: v.tous === 'non' ? nums : '', remarque: zone.querySelector('#vxRqB').value.trim(),
        photo: photoRefus && photoRefus.fait ? {photo: photoRefus.photo || null, raison: photoRefus.raison || null} : null};
      try {
        const r = await ctx.api('veaux.buvee', d);
        noterAttente(r, 'buvee', d, (ctx.utilisateur || {}).prenom || '', d.date);
        msg.innerHTML = `<div class="alert o">Buvée enregistrée${r && r.enAttente ? ' sur le téléphone, envoi dès que possible' : ''}. Merci.</div>`;
        setTimeout(() => { accueil(); charger(); }, 1000);
      } catch (e) { msg.innerHTML = `<div class="alert b">${escH(e.message)}</div>`; }
    });
  }

  accueil();
  charger();
}

/* ---------- écran du module : onglets Niches / Naissances / Lait tank 2 ---------- */
function rendre(el, ctx) {
  const P = ctx.params || {};
  let onglet = ['niches', 'naissances', 'lait'].includes(P.onglet) ? P.onglet : 'niches', veauDirect = P.veau || null;
  el.innerHTML = `<div class="veaux vx"><div class="vx-tete"><h2>Veaux</h2>
    <div class="vx-onglets" role="tablist">${[['niches', 'Niches'], ['naissances', 'Naissances'], ['lait', 'Lait tank 2']].map(([k, t]) => `<button type="button" role="tab" class="vx-onglet" data-onglet="${k}">${t}</button>`).join('')}</div></div>
    <div class="vx-avis"></div><div class="vx-ecran"></div></div>`;
  /* bandeaux en haut de chaque onglet : liste pas à jour, puis les veaux qui n'ont pas bu */
  const voir = {quandMeme: false, demande: null};
  const majAvis = () => {
    const z = el.querySelector('.vx-avis'); if (!z) return;
    const D = MEM.D, auj = maintenant().date, vieux = D ? fichesVieilles(D, auj) : '';
    const x = pasBuEnTete((MEM.buvees || []).concat(MEM.buveesHier || []), auj);
    z.innerHTML = (vieux ? `<div class="alert b vx-vieux" role="alert"><b>Liste des veaux du ${escH(jjmm(vieux))}.</b> Des veaux manquent, d'autres sont partis. Ne te fie pas aux litres.${
      estKevin(ctx.utilisateur) && !voir.quandMeme ? '<div class="btns"><button type="button" class="btn" data-avis="quandmeme">Afficher quand même</button></div>' : ''}</div>` : '')
      + (x ? `<div class="alert w vx-pasbu" role="status"><b>N'ont pas bu ${x.quand} : ${escH(x.e.pasBu.join(', ') || 'n° pas reçus')}.</b> <span>Noté par ${escH(x.e.par)} à ${escH(x.e.heure)}.</span>${
        x.e.pasBu.map(n => `<div class="vx-pb"><b>${escH(n)}</b>${MEM.aBuPossible ? `<button type="button" class="btn" data-avis="abu" data-n="${escH(n)}">Il a bu</button>` : ''}<button type="button" class="btn p" data-avis="malade" data-n="${escH(n)}">Veau malade</button>${
          x.deux.includes(n) ? '<div class="vx-pb-2">Pas bu 2 fois de suite. Appelle Kevin ou Xavier, ou fais son diagnostic.</div>' : ''}</div>`).join('')}</div>` : '');
  };
  async function ilABu(n) {
    const x = pasBuEnTete((MEM.buvees || []).concat(MEM.buveesHier || []), maintenant().date); if (!x) return;
    const d = {_ecriture: true, _id: `abu_${x.date}_${x.moment}_${n.replace(/\s/g, '')}`, date: x.date, moment: x.moment, tous: 'a_bu', aBu: n};
    const prenom = (ctx.utilisateur || {}).prenom || '';
    const r = await ctx.api('veaux.buvee', d) || {};
    noterAttente(r, 'buvee', d, prenom, maintenant().date);
    MEM.buvees = (MEM.buvees || []).concat({date: x.date, moment: x.moment, par: prenom, heure: maintenant().heure, tous: 'a_bu', aBu: n, attente: !!r.enAttente, local: true});
    majAvis();
  }
  async function pasBuMalade(n) {
    let D = MEM.D;
    if (!D) D = await chargerNiches(ctx);
    const v = D.veaux.find(y => y.numero === n && y.statut !== 'sorti'), autre = numeroAutre(n, false), prediag = "N'a pas bu";
    if ((v || autre) && await allerDiag(ctx, paramsDiag(v ? v.numero : autre.sante, v, jourDe(D), {prediag}))) return;
    voir.demande = v ? {numero: v.numero} : {autre: {texte: n.replace(/^m[èe]re\s*/i, ''), mere: /^m[èe]re/i.test(n)}};
    montrer('niches');
  }
  el.querySelector('.vx-avis').addEventListener('click', async e => {
    const b = e.target.closest('[data-avis]'); if (!b) return;
    try {
      if (b.dataset.avis === 'quandmeme') { voir.quandMeme = true; return montrer(onglet); }
      if (b.dataset.avis === 'abu') { b.disabled = true; return await ilABu(b.dataset.n); }
      await pasBuMalade(b.dataset.n);
    } catch (x) { b.disabled = false; if (typeof ctx.bandeau === 'function') ctx.bandeau(x.message, 'b'); }
  });
  const corps = el.querySelector('.vx-ecran');
  const montrer = o => {
    onglet = o;
    el.querySelectorAll('[data-onglet]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.onglet === o)));
    corps.innerHTML = '<div class="veaux-zone"></div>';
    const z = corps.firstChild;
    majAvis();
    if (o === 'niches') vueNiches(z, ctx, veauDirect, majAvis, voir);
    else { vueNaissances(z, ctx, o, majAvis); chargerNiches(ctx).then(majAvis).catch(() => {}); }   // la date de la liste, sur chaque onglet
    veauDirect = null;
  };
  el.querySelector('.vx-onglets').addEventListener('click', e => { const b = e.target.closest('[data-onglet]'); if (b) montrer(b.dataset.onglet); });
  montrer(onglet);
}

/* ---------- mode démo : veaux, niches et consignes INVENTÉS (aucun numéro réel, aucun texte de l'Excel) ---------- */
let DEMO_N = null;
function demoNiches() {
  if (DEMO_N) return DEMO_N;
  const auj = maintenant().date, n = j => plusJours(auj, -(j - 1)), il = j => plusJours(auj, -j);
  const allee = [];
  for (let i = 1; i <= 20; i++) { allee.push({type: 'niche', nom: String(i)}); if (i === 5) allee.push({type: 'repere', nom: 'Silo'}); if (i === 14) allee.push({type: 'repere', nom: 'Fumière'}); }
  allee.push({type: 'case', nom: 'Box 1'}, {type: 'case', nom: 'Box 2'}, {type: 'case', nom: 'Appentis'});
  allee.forEach((x, i) => { x.ordre = i + 1; });
  const V = (numero, emplacement, j, o) => Object.assign({numero, emplacement, naissance: n(j), sexe: 'Femelle', race: '66', robe: 'pie noire', statut: 'présent', rispoval: j > 1 ? n(j) : ''}, o || {});
  const veaux = [
    V('99148', '1', 1, {colInitiales: 'E', colBrix: '24', colLitres: '4', colVaccine: 'oui'}),
    V('99147', '2', 2, {sexe: 'Mâle', race: 'BBB', robe: 'pie bleue', colInitiales: 'K', colBrix: '23', colLitres: '4', colVaccine: 'oui'}),
    V('99146', '3', 3, {robe: 'pie rouge'}),
    V('99144', '4', 6, {attention: 'apprend à boire'}),
    V('99143', '5', 8, {sexe: 'Mâle', race: 'INRA 95', robe: 'rouge', maladeDepuis: il(1), signes: 'Diarrhée', ficheSoin: '', traitDebut: il(1), traitFin: plusJours(auj, 3), rehydDebut: il(1), rehydFin: plusJours(auj, 1), revoirLe: auj}),
    V('99141', '7', 12, {robe: 'noire'}),
    V('99139', '8', 16, {ecornage: il(3)}),
    V('99137', '9', 19, {sexe: 'Mâle', ecornage: il(6), maladeDepuis: il(3), signes: 'Respire mal / tousse', traitDebut: il(3), traitFin: plusJours(auj, 2), revoirLe: il(1), dernierSuivi: 'pire le ' + il(1) + ' (Matteo)'}),
    V('99136', '10', 22, {robe: 'noire', ecornage: il(9), bovigrip: il(6)}),
    V('99135', '11', 24, {ecornage: il(10), bovigrip: il(8), maladeDepuis: il(2), signes: 'Ne boit pas / boit mal', revoirLe: il(1)}),
    V('99133', '13', 25, {sexe: 'Mâle', race: 'BBB', robe: 'bleue', ecornageRmq: 'sans corne'}),
    V('99131', '14', 33, {ecornage: il(15), attention: 'à surveiller'}),
    V('99130', '15', 27, {ecornage: il(10), bovigrip: il(10)}),
    V('99129', '17', 20, {ecornage: il(5), bovigrip: il(2)}),
    V('99128', '18', 14, {robe: 'pie rouge', ecornage: il(1)}),
    V('99127', '20', 10, {sexe: 'Mâle', race: 'INRA 95', robe: 'rouge'}),
    V('99122', 'Box 1', 31, {ecornage: il(17), bovigrip: il(14), decalage: '1'}),
    V('99121', 'Box 1', 32, {ecornage: il(18), bovigrip: il(15)}),
    V('99120', 'Box 1', 30, {ecornage: il(16), bovigrip: il(13)}),
    V('99116', 'Box 2', 48, {ecornage: il(33), bovigrip: il(30), rappel: il(1)}),
    V('99115', 'Box 2', 45, {ecornage: il(30), bovigrip: il(29)}),
    V('99114', 'Box 2', 52, {ecornage: il(37), bovigrip: il(34), rappel: il(4)}),
    V('99105', 'Appentis', 70, {ecornage: il(55), bovigrip: il(52), rappel: il(22)}),
    V('99104', 'Appentis', 85, {robe: 'pie rouge', ecornage: il(70), bovigrip: il(67), rappel: il(37)}),
    V('99101', 'Appentis', 101, {ecornage: il(86), bovigrip: il(83), rappel: il(53)}),
    V('99100', '', 104, {statut: 'sevré', sevrage: il(2), ecornage: il(90), bovigrip: il(86), rappel: il(56)}),
    V('99150', '', 1, {sexe: 'Mâle', race: '', robe: '', rispoval: ''})
  ];
  const historique = [
    {quand: il(1) + ' 07:40', prenom: 'Elise', numero: '99143', emplacement: '5', evenement: 'malade', detail: 'signes : Diarrhée · bouses jaunes liquides · réhydratant du ' + il(1) + ' au ' + plusJours(auj, 1), photo: 'photo (démo)', photoPar: 'Elise', photoLe: il(1) + ' 07:38'},
    {quand: il(3) + ' 18:10', prenom: 'Matteo', numero: '99137', emplacement: '9', evenement: 'malade', detail: 'signes : Respire mal / tousse', photo: 'photo (démo)', photoPar: 'Matteo', photoLe: il(3) + ' 18:05'},
    {quand: il(1) + ' 18:20', prenom: 'Matteo', numero: '99137', emplacement: '9', evenement: 'suivi : pire', detail: 'tousse plus · à revoir le ' + auj, photo: 'photo (démo)', photoPar: 'Matteo', photoLe: il(1) + ' 18:18'}
  ];
  const consignes = [
    {id: 'excel_J19', texte: "Démo : consigne inventée « en cas de diarrhée… » (le vrai texte reste dans l'Excel de la ferme)", cellule: 'J19', statut: 'à valider'},
    {id: 'excel_J23', texte: 'Démo : consigne inventée n° 2 (texte de démonstration)', cellule: 'J23', statut: 'à valider'},
    {id: 'excel_N25', texte: 'Démo : consigne inventée n° 3 (texte de démonstration)', cellule: 'N25', statut: 'à valider'},
    {id: 'rehydratant_sans_lait', texte: "Pendant le réhydratant, le veau n'a pas de lait au taxi (calcul de l'Excel : la case « Réhydratant » à X met le lait à 0).", cellule: 'formules des colonnes de litrage', statut: 'à valider'}
  ];
  DEMO_N = {aujourdhui: auj, allee, veaux, historique, consignes, plan: null};
  return DEMO_N;
}
const demoU = c => (c && c.utilisateur) || {prenom: 'démo', role: 'salarie'};
const demoResp = u => estKevin(u) || normPrenom(u.prenom) === normPrenom('Xavier');
const demoN = {
  niches: (d, c) => { const D = demoNiches(), u = demoU(c); return copie({aujourdhui: D.aujourdhui, allee: D.allee, veaux: D.veaux.filter(v => v.statut !== 'sorti'), plan: D.plan,
    consignes: D.consignes.filter(x => demoResp(u) || x.statut === 'validée'), responsable: demoResp(u), kevin: estKevin(u)}); },
  veau: d => { const D = demoNiches(), v = D.veaux.find(x => x.numero === String(d.numero)); if (!v) throw new Error('Veau pas trouvé.'); return copie({veau: v, historique: D.historique.filter(x => x.numero === v.numero)}); }
};
['veau_ecrire', 'soin', 'malade', 'malade_note', 'suivi', 'traitement_fin', 'rehydratant', 'plan_ecrire', 'consigne_valider', 'allee_ecrire'].forEach(a => {
  demoN[a] = (d, c) => {
    const u = demoU(c), D = demoNiches();
    if (['plan_ecrire', 'consigne_valider', 'allee_ecrire'].includes(a) && !estKevin(u)) throw new Error('Réservé à Kevin.');
    if (a === 'veau_ecrire' && d.champs && d.champs.decalage !== undefined && !demoResp(u)) { const v = D.veaux.find(x => x.numero === (d.ancien || d.numero)); if (String(d.champs.decalage || '') !== String((v && v.decalage) || '')) throw new Error('Le décalage du plan lacté est réglé par Kevin ou Xavier.'); }
    D.plan = D.plan ? normaliserPlan(D.plan) : normaliserPlan(null);
    const r = appliquer(D, a, d, u.prenom, D.aujourdhui);
    return copie(r);
  };
});

/* ---------- mode démo v0.4 (naissances, buvées, lait) ---------- */
const DEMO = {naissances: [
  {date: '2026-12-05', heure: '06:40', mere: '3074', veau: '3598', sexe: 'Femelle', boucle: 'oui', poids: 41, brix: 24, colostrumL: 4, par: 'Elise'},
  {date: '2026-12-04', heure: '22:15', mere: '3049', veau: '', sexe: 'Mâle', boucle: 'non', poids: 44, brix: 19, colostrumL: 3, par: 'Matteo'},
  {date: '2026-12-04', heure: '05:50', mere: '3972', veau: '3059', sexe: 'Femelle', boucle: 'oui', poids: 38, brix: 26, colostrumL: 4, par: 'Kerian'}
], buvees: [{moment: 'matin', par: 'Elise', heure: '07:05', tous: 'oui'}],
attendus: [{n: '3842', vp: '2026-12-07', cat: 'V', lieu: 'Bréhand – box 3'}, {n: '3405', vp: '2026-12-10', cat: 'V', lieu: 'Bréhand – box 3'}, {n: '3331', vp: '2026-12-12', cat: 'G', lieu: 'Bréhand – box 2'}, {n: '3154', vp: '2026-12-14', cat: 'V', lieu: 'Bréhand – box 3'}]};
const demoListe = () => JSON.parse(JSON.stringify(Object.assign({aBuPossible: true}, DEMO)));
const demoNaissance = d => { DEMO.naissances.unshift({date: d.date, heure: d.heure, mere: d.mere, veau: d.numeroVeau, sexe: d.sexe, boucle: d.boucle, poids: d.poids, brix: d.brix, colostrumL: d.colostrumL, par: 'démo'}); return {ok: true}; };
const DEMO_LAIT = [   // volumes inventés (démo)
  {date: '2026-12-06', veaux: 31.5, tank2: 24, m4use: 7.5, egout: 12, tank1: 6890, complet: false, unite: 'L'},
  {date: '2026-12-05', veaux: 58, tank2: 44.5, m4use: 13.5, egout: 21, tank1: 7012, complet: true, unite: 'L'},
  {date: '2026-12-04', veaux: 61.5, tank2: 47, m4use: 14.5, egout: 18.5, tank1: 6985, complet: true, unite: 'L'},
  {date: '2026-12-03', veaux: 55, tank2: 41, m4use: 14, egout: 25, tank1: 7040, complet: true, unite: 'L', inconnues: 'Seau veau'},
  {date: '2026-12-02', veaux: 60, tank2: 46, m4use: 14, egout: 16, tank1: 6950, complet: true, unite: 'L'},
  {date: '2026-12-01', veaux: 57.5, tank2: 43, m4use: 14.5, egout: 19.5, tank1: 7008, complet: true, unite: 'L'},
  {date: '2026-11-30', veaux: 22, tank2: 16, m4use: 6, egout: 5, tank1: 2950, complet: false, unite: 'L'}
];
const demoLait = d => ({jours: DEMO_LAIT.slice(0, Math.max(1, Math.min(Number((d || {}).jours) || 7, DEMO_LAIT.length))).map(x => Object.assign({}, x))});
const demoBuvee = d => {
  const b = {moment: d.moment, par: 'démo', heure: maintenant().heure, date: d.date || maintenant().date, tous: d.tous, pasBu: d.pasBu || '', aBu: d.aBu || ''};
  DEMO.buvees = (d.tous === 'a_bu' ? DEMO.buvees : DEMO.buvees.filter(x => x.moment !== d.moment)).concat([b]);
  return {ok: true};
};


G.ARVORIK.modules.veaux = {
  titre: 'Veaux',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3h8M9 3v4l-2 3v10h10V10l-2-3V3"/></svg>',
  groupe: 'veaux',
  roles: ['salarie', 'kevin'],
  reglages: {
    'veaux.responsables': {defaut: 'Xavier', titre: 'Veaux : qui décide et valide avec Kevin (voit les consignes à valider, règle le décalage du plan) ; prénoms séparés par ;'},
    'veaux.age_max_import': {defaut: 120, titre: "Veaux : âge maximum (jours) repris par l'import de l'Excel des niches"}
  },
  /* tuile de l'accueil : veaux présents, taxi du matin et du soir, alertes */
  tuile(ctx) {
    const D = MEM.D;
    if (!D) {
      if (!MEM.essaiTuile && ctx && typeof ctx.api === 'function') { MEM.essaiTuile = true; chargerNiches(ctx).then(evtTuile).catch(() => {}); }
      return {titre: 'Veaux', sous: 'niches, taxi à lait, soins', etat: 'ok'};
    }
    const a = jourDe(D), o = {rehydSansLait: consigneValidee(D.consignes, 'rehydratant_sans_lait')};
    const vieille = !!fichesVieilles(D, maintenant().date), t = totauxTaxi(D.veaux, D.plan, a, o), al = alertesVues(D, a, vieille);
    const fort = al.filter(x => x.couleur === 'rouge' || x.couleur === 'orange').length, afaire = al.filter(x => x.couleur === 'jaune').length;
    return {titre: 'Veaux', sous: vieille ? LITRES_CACHES : `${D.veaux.filter(present).length} veaux · taxi ${frL(t.matin.total)} L matin, ${frL(t.soir.total)} L soir`,
      etat: fort ? 'alerte' : afaire ? 'a_faire' : 'ok', badge: fort + afaire ? String(fort + afaire) : ''};
  },
  /* « Ma journée » : [{id, module, niveau (urgent | retard | a_faire | en_cours), couleur (rouge | orange | jaune | bleu), titre, texte, lien, animaux}] */
  async alertes(ctx) {
    try { const D = await chargerNiches(ctx); return alertesVues(D, jourDe(D), !!fichesVieilles(D, maintenant().date)); } catch (e) { return []; }
  },
  rendre,
  demo: {'liste': demoListe, 'veaux.liste': demoListe, 'naissance': demoNaissance, 'veaux.naissance': demoNaissance, 'buvee': demoBuvee, 'veaux.buvee': demoBuvee, 'lait': demoLait, 'veaux.lait': demoLait},
  /* fonctions pures (tests node) */
  _calc: {jourNum, plusJours, ecartJours, joursDeVie, normaliserPlan, verifierPlan, palierDu, laitDuVeau, totauxTaxi, echeances, etatVeau, alertesDe,
    fichesVieilles, jourDe, etatBuvee, texteBuvee, pasBuEnTete, donnesVeau, numeroAutre, paramsDiag, alertesVues, derniereReponse, alleeAvecVeaux, lireAllee, ecrireAllee, appliquer, consigneValidee, texteLait, rehydActif, traitementEnCours, PLAN_DEFAUT, TYPES, MOMENTS},
  _demo: {demoNiches, reinit: () => { DEMO_N = null; MEM.D = null; MEM.buvees = null; MEM.buveesHier = []; MEM.fiches = null; MEM.essaiTuile = false; }}
};
Object.keys(demoN).forEach(k => { G.ARVORIK.modules.veaux.demo[k] = demoN[k]; G.ARVORIK.modules.veaux.demo['veaux.' + k] = demoN[k]; });
if (typeof module !== 'undefined' && module.exports) module.exports = G.ARVORIK.modules.veaux;
})();
