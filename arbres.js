/* Arvorik v0.5.3 – « arbres » : le premier diagnostic de Claude et le diagnostic guidé (demande de Kevin du 07/12/2026).
   - prediagnostic(vache) : à partir de ce que montre Horizon (liste du passage santé), les maladies probables, dans l'ordre,
     avec la raison et ce qu'a donné l'historique de la ferme ;
   - questions(dossier) : les questions du diagnostic guidé : toujours la température rectale ET vaginale, puis un tri rapide
     (premiers jets, démarche, bouses, écoulements, test cétose…) seulement pour les maladies possibles, puis les questions
     de la maladie trouvée ;
   - conclure(dossier, reponses) : la branche de l'arbre, le traitement qui a le mieux réussi à la ferme (à valider par le
     vétérinaire) et la fiche de soin de la base santé à ouvrir ;
   - retablie(vache, soin) : un bovin soigné qu'Horizon montre rétabli n'a pas besoin de contrôle physique.
   CHIFFRES : tous viennent de l'historique Horizon 2023–2026 de la ferme (doc « Arbres de décision santé par maladie »,
   07/12/2026) : a/b = cas réussis / cas évaluables. Les vérifications sur la vache sont des repères généraux de terrain ;
   le seuil de fièvre (39,5 °C) est celui choisi par Kevin le 06/12/2026. Rien ici n'est une ordonnance : produits seulement,
   jamais de dose, et tout traitement est à valider par le vétérinaire. Aucune donnée de la ferme
   (numéro d'animal, prix) dans ce fichier. */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};

const FIEVRE = 39.5;          // °C, rectale ou vaginale (seuil choisi par Kevin le 06/12/2026)
const TROP_BAS = 38;          // °C : température basse (repère général, fièvre de lait)
const SOURCE = 'Historique Horizon de la ferme, 2023–2026';
const A_VALIDER = 'À valider par le vétérinaire : ce n\'est pas une ordonnance.';

/* ---------- les branches des arbres (chiffres vérifiés dans l'historique) ---------- */
const BRANCHES = {
  M1: {maladie: 'mammite', titre: 'Mammite avec fièvre', cas: 72, toutes: '35/69', trt: 'Tube intramammaire seul', score: '11/14', produits: 'Mastijet ; Mastijet + Ubrolexin', fiche: 'SG08'},
  M2: {maladie: 'mammite', titre: 'Mammite sans fièvre (grumeaux)', cas: 248, toutes: '136/240', trt: 'Antibiotique injectable seul', score: '5/6', produits: 'Rilexine ; Amphoprim',
    note: 'Le plus utilisé : tube seul 55/102 ; tube + antibiotique injectable 31/46.', fiche: 'SG08'},
  M3: {maladie: 'mammite', titre: 'Mammite subclinique (CMT positif, sans grumeaux)', cas: 52, toutes: '31/52', trt: 'Anti-inflammatoire seul', score: '19/32', produits: 'Tolfine', fiche: 'SG08'},
  MC: {maladie: 'mammite', titre: 'Mammite colibacillaire (lait aqueux ou jaune)', cas: 24, toutes: '4/18', trt: 'Tube + antibiotique injectable + anti-inflammatoire', score: '3/8',
    produits: 'Amphoprim + Finadyne + Mastijet + Ubrolexin ; Amphoprim + Finadyne + Histabiosone + Synulox + Tolfine', note: 'Le moins bon résultat de la ferme : prévenir Kevin.', fiche: 'SG08'},
  F1: {maladie: 'fievre_metrite', titre: 'Métrite ou non-délivrance (0 à 21 jours)', cas: 81, toutes: '53/79', trt: 'Antibiotique injectable seul', score: '17/23', produits: 'Histabiosone ; Shotapen',
    note: 'Le plus utilisé : antibiotique + anti-inflammatoire 27/46.', fiche: 'SG13'},
  F2: {maladie: 'fievre_metrite', titre: 'Métrite après 21 jours', cas: 34, toutes: '21/28', trt: 'Metricure (intra-utérin)', score: '17/22', produits: 'Metricure', fiche: 'SG13'},
  F3: {maladie: 'fievre_metrite', titre: 'Fièvre sans cause trouvée (0 à 21 jours)', cas: 27, toutes: '22/27', trt: 'Antibiotique injectable + anti-inflammatoire', score: '6/7',
    produits: 'Shotapen + Tolfine ; Amphoprim + Metacam', note: 'Le plus utilisé : anti-inflammatoire seul 13/16.', fiche: 'SG04'},
  F4: {maladie: 'fievre_metrite', titre: 'Fièvre sans cause trouvée (après 21 jours)', cas: 57, toutes: '42/56', trt: 'Anti-inflammatoire seul', score: '33/41', produits: 'Tolfine ; Finadyne', fiche: 'SG04'},
  D1: {maladie: 'digestif', titre: 'Corps étranger, avec fièvre', cas: 13, toutes: '9/13', trt: 'Antibiotique injectable + anti-inflammatoire + aimant', score: '5/6',
    produits: 'Aimant + Shotapen + Tolfine ; Aimant + Tenaline + Tolfine', fiche: 'SG02'},
  D1b: {maladie: 'digestif', titre: 'Corps étranger, sans fièvre', cas: 12, toutes: '9/12', trt: 'Drench ou propylène + aimant', score: '2/2', produits: 'Aimant + Propylène', peu: true, fiche: 'SG02'},
  D2: {maladie: 'digestif', titre: 'Bouses liquides (diarrhée)', cas: 8, toutes: '3/4', trt: 'Anti-inflammatoire seul', score: '2/2', produits: 'Tolfine', peu: true, fiche: 'SG09'},
  D3: {maladie: 'digestif', titre: 'Indigestion sans fièvre', cas: 9, toutes: '8/9', trt: 'Drench ou propylène seul', score: '3/3', produits: 'Propylène ; Vitadrench', peu: true, fiche: 'SG02'},
  B1: {maladie: 'boiterie', titre: 'Boiterie du pied (panaris, phlegmon, dermatite)', cas: 34, toutes: '26/33', trt: 'Antibiotique injectable + anti-inflammatoire', score: '16/20',
    produits: 'Metacam + Shotapen ; Shotapen + Tolfine', fiche: 'SG05'},
  B2: {maladie: 'boiterie', titre: 'Boiterie sans rien de précis au pied', cas: 35, toutes: '23/35', trt: 'Antibiotique injectable seul', score: '14/19', produits: 'Shotapen ; Linco-Spectin', fiche: 'SG05'},
  B3: {maladie: 'boiterie', titre: 'Articulation ou membre gonflé', cas: 7, toutes: '2/7', trt: 'Anti-inflammatoire seul', score: '2/3', produits: 'Tolfine ; Metacam', peu: true,
    note: 'Antibiotique injectable 0/3. Le moins bon résultat des boiteries : prévenir Kevin.', fiche: 'SG05'},
  B4: {maladie: 'boiterie', titre: 'Chute, vache coincée, hanche', cas: 11, toutes: '6/11', trt: 'Anti-inflammatoire seul', score: '1/6', produits: 'Metacam ; Dexalone + Finadyne',
    note: 'Seul traitement avec 5 cas ou plus. Antibiotique injectable seul 3/3 (peu de cas).', fiche: 'SG05'},
  C1: {maladie: 'cetose', titre: 'Cétose', cas: 9, toutes: '5/7', trt: 'Drench ou propylène seul', score: '2/3', produits: 'Propylène', peu: true, fiche: 'SG15'},
  C2: {maladie: 'fievre_lait', titre: 'Fièvre de lait', cas: 8, toutes: '6/7', trt: 'Anti-inflammatoire + calcium + drench', score: '2/2', produits: 'Bolus de calcium + Propylène + Tolfine', peu: true, fiche: 'SG07'}
};
const NOMS = {mammite: 'mammite', fievre_metrite: 'fièvre ou métrite', fievre_lait: 'fièvre de lait', cetose: 'cétose', digestif: 'problème digestif', boiterie: 'boiterie'};

/* ---------- petits outils ---------- */
const txt = v => String(v === undefined || v === null ? '' : v);
const bas = s => txt(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const nb = v => { if (v === null || v === undefined || v === '') return null; const x = Number(txt(v).replace(',', '.')); return isFinite(x) ? x : null; };
const mediane = l => { const v = (l || []).map(nb).filter(x => x !== null).sort((a, b) => a - b); if (!v.length) return null; const m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const pct = (x, ref) => (x === null || ref === null || !(ref > 0)) ? null : Math.round((x / ref - 1) * 100);
const ligne = (l, mot, motif) => (l || []).some(x => mot.test(x) && motif.test(x));
/* ratio MG/MP lu dans « pourquoi » (« Ratio MG/MP 1,45 ») ; repère général : haut (≥ 1,4) = cétose possible, bas (≤ 1,0) = acidose possible */
const ratioDe = l => { for (const x of l || []) { const m = /ratio mg\/mp\s*([0-9]+[.,][0-9]+)/.exec(x); if (m) return Number(m[1].replace(',', '.')); } return null; };
const frPct = p => (p > 0 ? '+' : '') + p + ' %';

/* ---------- les signes lus dans Horizon ---------- */
function signes(v) {
  v = v || {};
  const crit = (v.criteres || []).map(bas), pq = (v.pourquoi || []).map(bas), tout = crit.concat(pq).join(' | ');
  const m = v.mesures || {}, d = m.dernieres_24h || {};
  const dim = nb(v.jours !== undefined ? v.jours : v.jours_lactation);
  const rumP = pct(nb(d.rumination), mediane(m.rumination)), ingP = pct(nb(d.ingestion), mediane(m.ingestion));
  const laitP = pct(nb(d.lait), mediane(m.lait));
  const tl = nb(d.temp_lait_max), tlRef = mediane(m.temp_lait_max);
  const s = {
    dim, fraiche: dim !== null && dim <= 21, tresFraiche: dim !== null && dim <= 3,
    cond: /conductivit/.test(tout) || crit.some(c => /^mammite/.test(c)) || /\[m\] mammite/.test(tout),
    alerteMammite: crit.some(c => /^mammite/.test(c)) || /\[m\] mammite/.test(tout),
    cellules: /cellule/.test(tout),
    lait: /chute de lait/.test(tout) || /lait [−-]\s?\d/.test(pq.join(' ')),
    rum: ligne(pq, /rumination/, /(baisse|presque nulle|[−-]\s?\d)/) || (rumP !== null && rumP <= -20),
    ing: ligne(pq, /ingestion/, /(baisse|presque nulle|[−-]\s?\d)/) || (ingP !== null && ingP <= -35),
    tLait: (tl !== null && tlRef !== null && tl >= tlRef + 1) || /temperature du lait (en hausse|haute|\+)/.test(tout),
    inactif: /inactif|inactive/.test(tout), absence: /temps d.absence|pas venue au robot/.test(tout),
    ratio: /ratio mg\/mp/.test(tout), ratioV: ratioDe(pq), fraicheHz: /performance fraiche velee/.test(tout),
    boiterie: /boit/.test(tout), bhb: /bhb|acetone|cetose/.test(tout),
    rumP, ingP, laitP
  };
  (v.suspicions || []).forEach(x => {
    const p = txt(x.pathologie).toUpperCase(), mo = bas(x.motif);
    if (/^P0(0[1-9]|1[0-9])$/.test(p) || /mammite/.test(mo)) s.suspMammite = true;
    if (/^P02[0-9]$/.test(p) || /cetose|bhb/.test(mo)) s.suspCetose = true;
    if (/^P07[0-9]$/.test(p) || /boit/.test(mo)) s.suspBoiterie = true;
  });
  return s;
}

/* ---------- premier diagnostic : ce que montre Horizon → les maladies probables, dans l'ordre ---------- */
function prediagnostic(v) {
  v = v || {};
  const cat = bas(v.categorie || 'vache');
  if (/veau/.test(cat)) return {candidats: [], titre: 'Veau : diagnostic dans le module Veaux', stat: '', raisons: []};
  const s = signes(v), C = [], R = [];
  const ajoute = (id, poids, raison) => { const c = C.find(x => x.id === id); if (c) { c.poids = Math.max(c.poids, poids); if (raison && !c.raisons.includes(raison)) c.raisons.push(raison); } else C.push({id, poids, raisons: raison ? [raison] : []}); };
  let stat = '';
  if (s.suspMammite && !s.cond && !s.alerteMammite) ajoute('mammite', 8, 'suspicion de mammite du passage santé');
  if (s.cond || s.alerteMammite) {
    ajoute('mammite', 10, s.alerteMammite ? 'alerte mammite du robot' : 'conductivité en hausse');
    stat = s.cond && s.lait ? 'À la ferme : conductivité + lait en baisse = mammite 36 fois sur 36 traitements suivis.'
      : s.alerteMammite ? 'À la ferme : alerte « Mammite » du robot = mammite 32 fois sur 34 traitements suivis.'
      : 'À la ferme : conductivité en hausse = mammite 42 fois sur 44 traitements suivis.';
  }
  if (s.cellules) ajoute('mammite', C.some(c => c.id === 'mammite') ? 8 : 5, 'cellules en hausse');
  const ratioHaut = s.ratioV !== null ? s.ratioV >= 1.4 : s.ratio, ratioBas = s.ratioV !== null && s.ratioV <= 1.0;
  if (s.fraiche) {
    const general = s.rum || s.ing || s.inactif || s.absence || s.fraicheHz || s.lait;
    if (general) {
      ajoute('fievre_metrite', 8, 'vêlée il y a ' + s.dim + ' j' + (s.ing ? ', ingestion en baisse' : s.rum ? ', rumination en baisse' : ''));
      if (s.tresFraiche) ajoute('fievre_lait', 7, 'vêlée il y a ' + s.dim + ' j');
      ajoute('cetose', ratioHaut || s.bhb || s.suspCetose ? 9 : 6, ratioHaut ? 'ratio MG/MP haut' : s.bhb ? 'BHB ou acétone' : 'fraîche vêlée qui mange moins');
      if (!stat) stat = 'À la ferme : en début de lactation, rumination et ingestion en baisse = fièvre ou métrite 7 fois sur 15 traitements suivis (le reste : boiterie, mammite, digestif, cétose).';
    }
  } else if (s.dim !== null || v.numero) {
    if (ratioHaut || s.bhb || s.suspCetose) ajoute('cetose', 6, ratioHaut ? 'ratio MG/MP haut' : 'BHB ou acétone');
    if (ratioBas) ajoute('digestif', 5, 'ratio MG/MP bas (acidose possible)');
    if ((s.rum && s.ing) && !s.cond) {
      ajoute('digestif', 7, 'rumination et ingestion en baisse'); ajoute('boiterie', 5, 'mange moins'); ajoute('fievre_metrite', 4, 'mange moins');
      if (!stat) stat = 'À la ferme : rumination + ingestion en baisse sans conductivité = digestif 12, mammite 7, boiterie 6, fièvre 5 sur 34 traitements suivis.';
    } else if (s.rum && s.lait && !s.cond) {
      ajoute('digestif', 6, 'rumination et lait en baisse'); ajoute('boiterie', 5, 'lait en baisse'); ajoute('mammite', 5, 'lait en baisse'); ajoute('fievre_metrite', 4, 'lait en baisse');
      if (!stat) stat = 'À la ferme : rumination + lait en baisse = mammite 24, digestif 12, boiterie 7, fièvre 5 sur 52 traitements suivis.';
    } else if (s.tLait && s.lait && !s.cond) {
      ajoute('fievre_metrite', 7, 'T° du lait en hausse'); ajoute('mammite', 6, 'lait en baisse'); ajoute('digestif', 4, 'lait en baisse'); ajoute('boiterie', 4, 'lait en baisse');
      if (!stat) stat = 'À la ferme : T° du lait + lait en baisse, conductivité normale = mammite 14, fièvre 8, digestif 7, boiterie 7 sur 39 traitements suivis.';
    } else if (s.lait && !s.cond) {
      ajoute('mammite', 6, 'lait en baisse'); ajoute('boiterie', 5, 'lait en baisse'); ajoute('fievre_metrite', 4, 'lait en baisse'); ajoute('digestif', 4, 'lait en baisse');
      if (!stat) stat = 'À la ferme : lait en baisse seul = mammite 52, boiterie 16, fièvre 15, digestif 12 sur 102 traitements suivis.';
    } else if (s.rum || s.ing) {
      ajoute('digestif', 5, s.rum ? 'rumination en baisse' : 'ingestion en baisse'); ajoute('boiterie', 4, 'mange moins'); ajoute('fievre_metrite', 4, 'mange moins');
    }
    if (s.tLait && !C.some(c => c.id === 'fievre_metrite')) ajoute('fievre_metrite', 5, 'T° du lait en hausse');
  }
  if (s.boiterie || s.suspBoiterie) ajoute('boiterie', 9, 'boiterie signalée');
  if (s.inactif && !s.fraiche && !C.length) { ajoute('boiterie', 5, 'peu active'); ajoute('fievre_metrite', 4, 'peu active'); ajoute('digestif', 3, 'peu active'); }
  C.sort((a, b) => b.poids - a.poids);
  if (s.rumP !== null && s.rumP <= -20) R.push('rumination ' + frPct(s.rumP));
  if (s.ingP !== null && s.ingP <= -35) R.push('ingestion ' + frPct(s.ingP));
  const titre = C.length ? 'Suspicion : ' + NOMS[C[0].id] + (C.length > 1 ? ' (aussi possible : ' + C.slice(1, 3).map(c => NOMS[c.id]).join(', ') + ')' : '') : 'Pas de maladie évidente dans Horizon : diagnostic complet';
  return {candidats: C.map(c => ({id: c.id, nom: NOMS[c.id], raisons: c.raisons})), titre, stat, raisons: R, signes: s};
}

/* candidats d'un bovin signalé à la main (ce qui inquiète le salarié) ou sans données Horizon */
const MOTIFS = [
  {id: 'mamelle', texte: 'Mamelle, lait anormal', c: ['mammite']},
  {id: 'boite', texte: 'Boite', c: ['boiterie']},
  {id: 'mange', texte: 'Mange moins', c: ['digestif', 'fievre_metrite', 'boiterie']},
  {id: 'bouses', texte: 'Diarrhée, bouses', c: ['digestif']},
  {id: 'couchee', texte: 'Couchée, se lève mal', c: ['fievre_lait', 'boiterie']},
  {id: 'velage', texte: 'Vêlage récent, écoulement', c: ['fievre_metrite', 'cetose']},
  {id: 'abattue', texte: 'Abattue, fièvre', c: ['fievre_metrite', 'mammite', 'digestif']},
  {id: 'autre', texte: 'Autre', c: []}
];
function candidatsDe(motifs, cat, dim) {
  const out = [];
  (motifs || []).forEach(m => { const x = MOTIFS.find(y => y.id === m); (x ? x.c : []).forEach(c => { if (!out.includes(c)) out.push(c); }); });
  if (!out.length) out.push('fievre_metrite', 'digestif', 'boiterie', 'mammite');
  return out.filter(c => !(/genisse/.test(bas(cat)) && (c === 'mammite' || c === 'fievre_lait' || c === 'cetose')) && !(c === 'fievre_lait' && dim !== null && dim > 3))
    .map(id => ({id, nom: NOMS[id], raisons: []}));
}

/* ---------- les questions du diagnostic guidé ----------
   dossier = {candidats:[{id}], dim, signes:{cellules…}} ; chaque question : {cle, texte, type, options, unite, aide, si(rep)} */
function questions(dossier) {
  dossier = dossier || {};
  const ids = (dossier.candidats || []).map(c => c.id), a = id => ids.includes(id);
  const dim = nb(dossier.dim), s = dossier.signes || {}, Q = [];
  Q.push({cle: 'T_RECT', texte: 'Température rectale', type: 'nombre', unite: '°C', aide: 'Thermomètre, 1 minute. Normal : 38 à 39 °C.', obligatoire: true});
  Q.push({cle: 'T_VAG', texte: 'Température vaginale', type: 'nombre', unite: '°C', aide: 'Thermomètre dans le vagin, 1 minute.', obligatoire: true});
  Q.push({cle: 'APPETIT', texte: 'Elle mange ?', type: 'choix', options: ['normalement', 'moins', 'plus du tout']});
  /* tri rapide : une question par maladie possible */
  if (a('mammite')) Q.push({cle: 'JETS', texte: 'Premiers jets (quartier en alerte, sinon les 4)', type: 'choix', options: ['normaux', 'grumeaux ou caillots', 'aqueux ou jaune'],
    aide: 'Dans un bol à fond noir.'});
  if (a('boiterie')) Q.push({cle: 'BOITE', texte: 'Elle boite ?', type: 'choix', options: ['non', 'oui'], aide: 'La faire marcher quelques pas.'});
  if (a('digestif')) Q.push({cle: 'BOUSES', texte: 'Les bouses', type: 'choix', options: ['liquides', 'normales', 'dures ou rares']});
  if (a('fievre_metrite')) Q.push({cle: 'ECOUL', texte: 'Écoulement à la vulve ?', type: 'choix', options: ['rien', 'écoulement qui sent mauvais', 'écoulement sans odeur']});
  if (a('fievre_metrite') && dim !== null && dim <= 7) Q.push({cle: 'DELIV', texte: 'Délivrance faite ?', type: 'choix', options: ['oui', 'non (non-délivrance)']});
  if (a('fievre_lait')) Q.push({cle: 'DEBOUT', texte: 'Elle est :', type: 'choix', options: ['debout, marche bien', 'se lève avec peine', 'couchée, ne se relève pas']});
  if (a('cetose')) Q.push({cle: 'CETOSE', texte: 'Test cétose', type: 'choix', options: ['positif', 'négatif', 'pas fait'], aide: 'Bandelette ou lecteur.'});
  /* puis les questions de la maladie trouvée (elles n'apparaissent que si la réponse du tri les demande) */
  if (a('mammite')) Q.push({cle: 'CMT', texte: 'CMT sur le quartier', type: 'choix', options: ['négatif', 'positif', 'pas fait'], si: r => r.JETS === 'normaux' && (s.cellules || ids[0] === 'mammite')});
  if (a('boiterie')) Q.push({cle: 'BOITE_OU', texte: 'Où ?', type: 'choix', options: ['pied : gonflement entre onglons, odeur, plaie', 'articulation ou membre gonflé', 'après une chute, coincée, hanche', 'rien de précis au pied'],
    si: r => r.BOITE === 'oui', aide: 'Lever le pied.'});
  if (a('digestif')) {
    Q.push({cle: 'FLANCS', texte: 'Flancs creux, rumen vide ?', type: 'choix', options: ['oui', 'non'], si: r => r.BOUSES && r.BOUSES !== 'liquides'});
    Q.push({cle: 'DOS', texte: 'Dos voûté, reste debout, ne veut pas bouger ?', type: 'choix', options: ['oui', 'non'], si: r => r.BOUSES && r.BOUSES !== 'liquides'});
  }
  if (a('fievre_lait')) Q.push({cle: 'OREILLES', texte: 'Oreilles froides ?', type: 'choix', options: ['oui', 'non'], si: r => r.DEBOUT && r.DEBOUT !== 'debout, marche bien'});
  return Q;
}
const visibles = (Q, rep) => Q.filter(q => !q.si || q.si(rep || {}));
function manquantes(Q, rep) { rep = rep || {}; return visibles(Q, rep).filter(q => rep[q.cle] === undefined || rep[q.cle] === null || rep[q.cle] === '').map(q => q.cle); }

/* ---------- la conclusion : la branche de l'arbre ---------- */
function conclure(dossier, rep) {
  dossier = dossier || {}; rep = rep || {};
  const dim = nb(dossier.dim), tr = nb(rep.T_RECT), tv = nb(rep.T_VAG);
  const tmax = Math.max(tr === null ? -Infinity : tr, tv === null ? -Infinity : tv), fievre = tmax >= FIEVRE;
  const tBasse = tr !== null && tr < TROP_BAS;
  const tTxt = [tr !== null ? 'rectale ' + String(tr).replace('.', ',') + ' °C' : '', tv !== null ? 'vaginale ' + String(tv).replace('.', ',') + ' °C' : ''].filter(Boolean).join(', ');
  const pourquoi = [], b = id => Object.assign({id}, BRANCHES[id]);
  let br = null;
  if (rep.JETS === 'aqueux ou jaune') { br = b('MC'); pourquoi.push('lait aqueux ou jaune'); }
  else if (rep.JETS === 'grumeaux ou caillots') { br = b(fievre ? 'M1' : 'M2'); pourquoi.push('grumeaux', fievre ? 'fièvre' : 'pas de fièvre'); }
  else if (dim !== null && dim <= 3 && (rep.DEBOUT === 'couchée, ne se relève pas' || rep.DEBOUT === 'se lève avec peine') && (rep.OREILLES === 'oui' || tBasse)) {
    br = b('C2'); pourquoi.push('vêlée il y a ' + dim + ' j', rep.DEBOUT, rep.OREILLES === 'oui' ? 'oreilles froides' : 'température basse');
  }
  else if (rep.CETOSE === 'positif') { br = b('C1'); pourquoi.push('test cétose positif'); }
  else if (rep.DELIV === 'non (non-délivrance)' || (rep.ECOUL === 'écoulement qui sent mauvais' && (dim === null || dim <= 21))) { br = b('F1'); pourquoi.push(rep.DELIV === 'non (non-délivrance)' ? 'non-délivrance' : 'écoulement qui sent mauvais'); }
  else if (rep.ECOUL && rep.ECOUL !== 'rien' && dim !== null && dim > 21) { br = b('F2'); pourquoi.push('écoulement à la vulve après 21 jours'); }
  else if (rep.BOITE === 'oui' && rep.BOITE_OU) {
    const o = rep.BOITE_OU;
    br = b(/^pied/.test(o) ? 'B1' : /articulation/.test(o) ? 'B3' : /chute/.test(o) ? 'B4' : 'B2'); pourquoi.push('boite : ' + o);
  }
  else if (rep.DOS === 'oui') { br = b(fievre ? 'D1' : 'D1b'); pourquoi.push('dos voûté, ne veut pas bouger', fievre ? 'fièvre' : 'pas de fièvre'); }
  else if (rep.BOUSES === 'liquides') { br = b('D2'); pourquoi.push('bouses liquides'); }
  else if (rep.FLANCS === 'oui' && !fievre) { br = b('D3'); pourquoi.push('flancs creux', 'pas de fièvre'); }
  else if (rep.CMT === 'positif') { br = b('M3'); pourquoi.push('premiers jets normaux', 'CMT positif'); }
  else if (fievre) { br = b(dim !== null && dim <= 21 ? 'F3' : 'F4'); pourquoi.push('fièvre', 'rien trouvé aux autres vérifications'); }
  if (!br) return {trouve: false, titre: 'Rien de net avec ces vérifications', pourquoi: tTxt ? ['température ' + tTxt] : [],
    conseil: 'Pas de fièvre ni de signe clair. Ouvre « Qu\'est-ce qui ne va pas ? » si tu vois autre chose ; sinon, on la revoit demain.',
    temperatures: tTxt};
  if (tTxt) pourquoi.unshift('température ' + tTxt);
  return {trouve: true, branche: br, titre: br.titre, pourquoi, peu: !!br.peu, source: SOURCE, aValider: A_VALIDER, temperatures: tTxt, fievre, fiche: br.fiche,
    /* réponses à reporter dans la fiche de soin de la base santé (clés de la base) */
    pourFiche: pourFiche(rep, tr, tv)};
}
function pourFiche(rep, tr, tv) {
  const o = {};
  const t = tr !== null ? tr : tv; if (t !== null) o.TEMP = t;
  if (rep.APPETIT) o.APPETIT = {normalement: 'normal', moins: 'moins', 'plus du tout': 'rien'}[rep.APPETIT];
  if (rep.BOUSES) o.BOUSE = {liquides: 'liquides (diarrhée)', normales: 'normales', 'dures ou rares': 'rares, sèches ou collantes'}[rep.BOUSES];
  if (rep.DEBOUT) o.DEBOUT = {'debout, marche bien': 'debout, marche bien', 'se lève avec peine': 'debout, se lève avec peine', 'couchée, ne se relève pas': 'couchée, ne se relève pas'}[rep.DEBOUT];
  if (rep.OREILLES) o.OREILLES = rep.OREILLES;
  if (rep.CMT === 'négatif') o.CMT = 'négatif';
  if (rep.CMT === 'pas fait') o.CMT = 'pas fait';
  return o;
}

/* ---------- rétabli d'après Horizon : pas besoin de contrôle physique (choix de Kevin du 07/12/2026, durci le 02/01/2027) ----------
   TOUT doit être revenu : plus d'alerte du robot (plus dans le rapport « Attentions Santé » du jour), lait, rumination et
   INGESTION à 90 % de sa normale au moins, T° du lait à moins de 1 °C de sa normale ET sous 39,5 °C. La normale = celle
   donnée par le passage santé (champ « normale »), sinon la médiane des jours mesurés AVANT le début du traitement.
   Une mesure absente = pas rétablie : contrôle à faire. */
function retablie(o) {
  o = o || {};
  if (o.dansRapport) return {ok: false, pourquoi: 'encore dans les alertes santé d\'Horizon'};
  const m = o.mesures || {}, d = m.dernieres_24h || {}, jours = m.jours || [];
  let ref = o.normale || null;
  if (!ref && o.debut) {
    const av = jours.map((j, i) => [j, i]).filter(([j]) => txt(j) < txt(o.debut).slice(0, 10)).map(([, i]) => i);
    if (av.length) ref = {lait: mediane(av.map(i => (m.lait || [])[i])), rumination: mediane(av.map(i => (m.rumination || [])[i])),
      ingestion: mediane(av.map(i => (m.ingestion || [])[i])), temp_lait_max: mediane(av.map(i => (m.temp_lait_max || [])[i]))};
  }
  if (!ref) return {ok: false, pourquoi: 'pas de normale connue dans Horizon'};
  for (const [cle, nom] of [['lait', 'lait'], ['rumination', 'rumination'], ['ingestion', 'ingestion']]) {
    const x = nb(d[cle]), n = nb(ref[cle]);
    if (x === null || n === null || !(n > 0)) return {ok: false, pourquoi: 'chiffres d\'Horizon incomplets (' + nom + ')'};
    if (x / n * 100 < 90) return {ok: false, pourquoi: nom + ' à ' + Math.floor(x / n * 100) + ' % de sa normale'};
  }
  const t = nb(d.temp_lait_max), tr = nb(ref.temp_lait_max);
  if (t === null || tr === null) return {ok: false, pourquoi: 'chiffres d\'Horizon incomplets (T° du lait)'};
  if (t >= tr + 1 || t >= FIEVRE) return {ok: false, pourquoi: 'T° du lait encore haute'};
  return {ok: true, pourquoi: 'lait, rumination et ingestion revenus, plus d\'alerte'};
}

A.arbres = {BRANCHES, NOMS, MOTIFS, FIEVRE, A_VALIDER, SOURCE, signes, prediagnostic, candidatsDe, questions, visibles, manquantes, conclure, retablie};
})();
