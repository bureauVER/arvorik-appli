#!/usr/bin/env node
/* Santé v7 – OUTIL QUI FABRIQUE LE PAQUET SANTÉ « arvorik-sante6-2 » (tâche 20).
   Le paquet est de la DONNÉE de la ferme : il n'est jamais écrit dans un dépôt. Cet outil est du code : aucune dose ici.

     node outils/sante7_paquet.js --base <paquet.json> --v7 <v7.json> [--cas <cas_douteux.json>] [--retouches <arbres.json>]
          [--reglages <reglages.json>] [--version <v>] [--noms <fichier>] --sortie <fichier.json>
     node outils/sante7_paquet.js --verifier <paquet.json> --v7 <v7.json> [--reglages <reglages.json>] [--noms <fichier>] [--rapport <fichier.md>]
     node outils/sante7_paquet.js --essai-sans-base --v7 <v7.json> --sortie <fichier.ESSAI.json>

   Assemblage : le paquet de base, puis les cartes, arbres, produits et règles de la v7 (aucun champ de dose, voie, rythme,
   durée ou délai n'est touché). Les seuls ajouts sont des marques, chacune prouvée par un texte de la v7 (texte pas retrouvé =
   refus). Un seul ajout change une règle, sur décision de la direction du 02/01/2027 : mammite en cours, aucun produit de
   tarissement. Au moindre écart le paquet est refusé.
   Code de sortie : 0 bon ; 1 refusé (écrit sous <sortie>.NON_CONFORME.json) ; 2 erreur d'usage. Rapport à côté de la sortie
   (controle_paquet_v7.md). */
'use strict';
process.env.TZ = 'Europe/Paris';                       // les dates de fin de lait se comptent à l'heure de la ferme
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
['paquet.js', 'doses.js', 'controles.js', 'choix.js', 'moteur.js'].forEach(f => require(path.join(RACINE, 'sante6', f)));
const O6 = require(path.join(__dirname, 'sante6_paquet.js'));
const C = S6.C, O = S6.outils;
const canon = O6.canon;

const copie = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const lireJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const empreinte = t => crypto.createHash('sha1').update(t).digest('hex').slice(0, 8);
const egal = (a, b) => canon(a === undefined ? null : a) === canon(b === undefined ? null : b);
const montre = v => (v === undefined ? '(absent)' : JSON.stringify(v));
const estFaux = v => /FAUX/.test(String(v || ''));
const ligneLisible = s => String(s).replace(/\r?\n/g, ' ');

/* ---------------------------------------------------------------- marques ---------------------------------------------------------------- */
const CARTES_QUARTIERS = ['M-05', 'M-05A', 'M-05B'];
const PREUVE_QUARTIERS = /chacun des 4 quartiers/i;
/* tarissement : deux lignes « vêlage » / « traitement » attendues (le même défaut que P1) */
const CARTES_ET = ['M-05A', 'M-05B'];
const DEMANDES_BESOIN = [
  {carte: 'M-01A', besoin: 'anti_inflammatoire', question: 'C\'est une mammite de grade 2 ?', preuve: 'titre', motif: /grade 2/i},
  {carte: 'M-01B', besoin: 'anti_inflammatoire', question: 'C\'est une mammite de grade 2 ?', preuve: 'titre', motif: /grade 2/i},
  {carte: 'V-03', besoin: 'antibiotique', question: 'Elle a de la fièvre, ou son état général est atteint ?', preuve: 'titre', motif: /seulement si fièvre ou état général atteint/i},
  {carte: 'V-03', besoin: 'anti_inflammatoire', question: 'Elle a de la fièvre ?', preuve: 'condition', motif: /\bsi fièvre\b/i},
  {carte: 'D-01', besoin: 'propylene', question: 'Elle a aussi une cétose ?', preuve: 'titre', motif: /si cétose/i}
];
const DEMANDES_CHOIX = [
  {carte: 'RE-01', besoin: 'prostaglandine', produit_nom: /dinolytic/i, question: 'Il y a du pus au contrôle ?', motif: /pus au contrôle/i}
];
const APPELER_AVANT = [{carte: 'PI-02B', besoin: 'antibiotique', motif: /(Appeler Kevin ou Xavier[^.]*\.)\s*S['’]ils ne sont pas disponibles\s*:/}];
/* AJOUT DE PRUDENCE DE LA DIRECTION (02/01/2027), le seul qui change une règle : mammite en cours → aucun produit de
   tarissement. La v7 l'interdit dans le texte des choix ; sa règle bloquante ne visait qu'un produit. La règle est étendue à
   tous les produits des cartes de tarissement (elle pose alors sa question sur chacune) ; les fichiers v7 ne changent pas. */
const ORIGINE_PRUDENCE = 'ajout de prudence de la direction, 02/01/2027';
const CARTES_TARISSEMENT = ['M-05', 'M-05A', 'M-05B'];
const REGLE_MAMMITE = 'N-19';
const FAIT_MAMMITE = 'etat.mammite_clinique';
const PHRASE_MAMMITE = 'jamais si mammite clinique en cours';
const SORTIE_MAMMITE = `Pas de tarissement sans avis (mammite en cours : « ${PHRASE_MAMMITE} » ; ou produit manquant). ` +
  'Appeler Kevin ou Xavier ; s\'ils sont absents, demander conseil au vétérinaire par téléphone.';
const MESSAGE_MAMMITE = `Mammite en cours : aucun produit de tarissement (« ${PHRASE_MAMMITE} »). Appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone.`;
/* cartes (déjà copiées) et règles de la v7 → règles copiées, avec l'ajout */
function prudence(cartes, reglesV7, reel, poser, erreurs) {
  const regles = copie(reglesV7 || []);
  const codes = CARTES_TARISSEMENT.filter(c => cartes[c]);
  if (reel) CARTES_TARISSEMENT.filter(c => !cartes[c]).forEach(c => erreurs.push(`Carte ${c} absente de la v7 : la prudence « mammite en cours » ne peut pas être posée.`));
  if (!codes.length) return regles;
  const regle = regles.filter(r => r.id === REGLE_MAMMITE)[0];
  const surLaMammite = x => x && x.fait === FAIT_MAMMITE;
  if (!regle || regle.type !== 'interdit' || regle.niveau !== 'bloquant' || !(regle.quand && (regle.quand.produits || []).length) ||
      !(regle.si || []).some(surLaMammite) || !(regle.demander || []).some(surLaMammite)) {
    erreurs.push(`Règle ${REGLE_MAMMITE} (mammite en cours) absente ou différente de ce qui est attendu : la prudence du tarissement ne peut pas être posée.`);
    return regles;
  }
  const produits = regle.quand.produits.slice(), sorties = [];
  codes.forEach(code => {
    const besoins = cartes[code].besoins || [];
    const preuve = [].concat(...besoins.map(b => (b.choix || []).map(ch => (ch.condition || {}).texte))).filter(t => String(t || '').toLowerCase().indexOf(PHRASE_MAMMITE) >= 0)[0];
    if (!preuve) { erreurs.push(`${code} : la phrase « ${PHRASE_MAMMITE} » n'est pas retrouvée dans la v7.`); return; }
    besoins.forEach(b => {
      (b.choix || []).forEach(ch => { if (ch.produit && (ch.lignes || []).length && produits.indexOf(ch.produit) < 0) produits.push(ch.produit); });
      sorties.push({code, b, preuve});
    });
  });
  const marque = (carte, ou, champ, avant, apres, preuve) => poser(carte, ou, champ, avant, apres, preuve, ORIGINE_PRUDENCE);
  sorties.forEach(({code, b, preuve}) => {
    const si = {type: 'appeler', texte: SORTIE_MAMMITE};
    marque(code, code + '/' + b.id, 'si_rien', copie(b.si_rien), si, preuve);
    b.si_rien = copie(si);
  });
  const preuve = (sorties[0] || {}).preuve || '';
  const nouveau = {quand: Object.assign({}, regle.quand, {produits}), texte: `${regle.texte} Tarissement : ${PHRASE_MAMMITE}, quel que soit le produit.`, message: MESSAGE_MAMMITE};
  Object.keys(nouveau).forEach(k => { marque('', regle.id, k, copie(regle[k]), nouveau[k], preuve); regle[k] = copie(nouveau[k]); });
  return regles;
}
const nomFait = (code, besoin) => ('etat.v7_' + code + '_' + besoin).toLowerCase().replace(/-/g, '_');

/* « N j après le vêlage si … ; sinon M j après le traitement » → {velage, traitement} en heures, ou null */
const RE_DEUX_DELAIS = /(\d+)\s*(h|j)\s+après le vêlage si[^;()]*[;(]\s*sinon\s+(\d+)\s*(h|j)\s+après le traitement/i;
function deuxDelais(texte) {
  const m = RE_DEUX_DELAIS.exec(String(texte || ''));
  if (!m) return null;
  const h = (n, u) => Number(n) * (u.toLowerCase() === 'j' ? 24 : 1);
  return {velage: h(m[1], m[2]), traitement: h(m[3], m[4])};
}
const doseDe = l => canon([l.mode, l.ml_par_kg, l.ml_par_kg_max, l.dose_fixe, l.unite]);
const departLait = l => (l.delai.lait.depart === 'velage' ? 'velage' : 'derniere_administration');

/* cartes de la v7 (forme entière) → mêmes cartes avec les marques, la liste des marques et les preuves manquantes.
   reel : les cartes que l'ordre nomme doivent être là (une carte absente est un refus, jamais un oubli silencieux). */
function marquer(cartesV7, reel, reglesV7) {
  const cartes = S6.paquet.completer({arbres: {}, cartes: copie(cartesV7)}).cartes;
  const marques = [], erreurs = [];
  const carteDe = code => {
    if (cartes[code]) return cartes[code];
    if (reel) erreurs.push(`Carte ${code} absente de la v7 : sa marque ne peut pas être posée.`);
    return null;
  };
  const poser = (carte, ou, champ, avant, apres, preuve, origine) => marques.push({carte, ou, champ, v7: avant, paquet: apres, preuve, origine: origine || ''});

  /* tarissement : toujours les 4 quartiers */
  const aQuartiers = Object.keys(cartes).filter(code => PREUVE_QUARTIERS.test(((cartes[code].v7) || {}).note_encyclopedie || ''));
  CARTES_QUARTIERS.forEach(code => { const c = carteDe(code); if (c && aQuartiers.indexOf(code) < 0) erreurs.push(`${code} : la note « chacun des 4 quartiers » n'est pas retrouvée dans la v7.`); });
  aQuartiers.forEach(code => cartes[code].lignes.filter(l => l.mode === 'par_quartier').forEach(l => {
    poser(code, l.id, 'quartiers_tous', l.quartiers_tous, true, cartes[code].v7.note_encyclopedie);
    l.quartiers_tous = true;
  }));

  /* deux dates pour le lait */
  const faites = {};
  Object.keys(cartes).forEach(code => (cartes[code].besoins || []).forEach(b => (b.choix || []).forEach(ch => {
    const ls = (ch.lignes || []).map(id => cartes[code].lignes.filter(l => l.id === id)[0]).filter(Boolean);
    const velages = ls.filter(l => departLait(l) === 'velage' && !l.delai.lait.et);
    velages.forEach(v => {
      const autres = ls.filter(l => departLait(l) !== 'velage' && !l.delai.lait.et && l.produit === v.produit && doseDe(l) === doseDe(v) && l.delai.lait.h !== null &&
        ['sans_objet', 'interdit', 'a_completer'].indexOf(l.delai.lait.type) < 0);
      if (!autres.length) return;
      if (velages.length !== 1 || autres.length !== 1) { erreurs.push(`${ch.id} : plus de deux lignes à apparier pour les deux délais du lait.`); return; }
      const t = autres[0], paire = [v, t];
      const lus = paire.map(l => deuxDelais(l.texte_source));
      if (lus.some(x => !x || x.velage !== v.delai.lait.h || x.traitement !== t.delai.lait.h)) {
        erreurs.push(`${v.id} et ${t.id} : les deux délais du lait (${v.delai.lait.h} h après le vêlage, ${t.delai.lait.h} h après le traitement) ne sont pas retrouvés dans le texte source de la v7.`);
        return;
      }
      const et = [{depart: 'velage', h: v.delai.lait.h}, {depart: 'derniere_administration', h: t.delai.lait.h}];
      const texte = `${v.delai.lait.texte} ET ${t.delai.lait.texte} : la date la plus tardive`;
      paire.forEach(l => {
        const d = l.delai.lait, preuve = l.texte_source;
        poser(code, l.id, 'delai.lait.et', d.et, copie(et), preuve);
        poser(code, l.id, 'delai.lait.regle', d.regle, 'la_plus_tardive', preuve);
        poser(code, l.id, 'delai.lait.et_derive', d.et_derive, true, preuve);
        poser(code, l.id, 'delai.lait.texte', d.texte, texte, preuve);
        d.et = copie(et); d.regle = 'la_plus_tardive'; d.et_derive = true; d.texte = texte;
      });
      faites[code] = true;
    });
  })));
  CARTES_ET.forEach(code => { if (carteDe(code) && !faites[code]) erreurs.push(`${code} : les deux dates du lait (vêlage et traitement) n'ont pas pu être posées.`); });

  /* questions */
  const besoinDe = (code, id) => {
    const c = carteDe(code); if (!c) return null;
    const b = (c.besoins || []).filter(x => x.id === id)[0];
    if (!b) erreurs.push(`${code} : besoin « ${id} » absent de la v7.`);
    return b || null;
  };
  DEMANDES_BESOIN.forEach(d => {
    const b = besoinDe(d.carte, d.besoin); if (!b) return;
    const textes = d.preuve === 'titre' ? [b.titre] : (b.choix || []).map(ch => (ch.condition || {}).texte);
    const preuve = textes.filter(t => d.motif.test(String(t || '')))[0];
    if (!preuve) { erreurs.push(`${d.carte}/${d.besoin} : texte « ${d.motif.source} » non retrouvé dans la v7 : la question « ${d.question} » n'a pas de preuve.`); return; }
    const demande = {fait: nomFait(d.carte, d.besoin), question: d.question};
    poser(d.carte, d.carte + '/' + d.besoin, 'demande', b.demande, demande, preuve);
    b.demande = demande;
  });
  DEMANDES_CHOIX.forEach(d => {
    const b = besoinDe(d.carte, d.besoin); if (!b) return;
    const chs = (b.choix || []).filter(ch => d.produit_nom.test(String(ch.produit_nom || '')) && (ch.lignes || []).length);
    if (chs.length !== 1) { erreurs.push(`${d.carte}/${d.besoin} : choix à questionner introuvable (${chs.length}).`); return; }
    const ch = chs[0];
    const preuve = cartes[d.carte].lignes.filter(l => ch.lignes.indexOf(l.id) >= 0).map(l => (l.condition || {}).texte).filter(t => d.motif.test(String(t || '')))[0];
    if (!preuve) { erreurs.push(`${ch.id} : « ${d.motif.source} » non retrouvé dans la condition de la ligne : la question « ${d.question} » n'a pas de preuve.`); return; }
    const demande = {fait: nomFait(d.carte, d.besoin), question: d.question};
    poser(d.carte, ch.id, 'demande', ch.demande, demande, preuve);
    ch.demande = demande;
  });
  APPELER_AVANT.forEach(d => {
    const b = besoinDe(d.carte, d.besoin); if (!b) return;
    const chs = (b.choix || []).filter(ch => (ch.lignes || []).length);
    const qui = String(cartes[d.carte].qui_texte || ''), m = d.motif.exec(qui);
    if (chs.length !== 1) { erreurs.push(`${d.carte}/${d.besoin} : un seul choix avec une dose attendu (${chs.length}).`); return; }
    if (!m) { erreurs.push(`${d.carte} : la phrase « appeler avant » n'est pas retrouvée dans le texte « qui » de la carte.`); return; }
    const avant = {texte: m[1]};
    poser(d.carte, chs[0].id, 'appeler_avant', chs[0].appeler_avant, avant, qui);
    chs[0].appeler_avant = avant;
  });
  const regles = prudence(cartes, reglesV7, reel, poser, erreurs);
  return {cartes, regles, marques, erreurs};
}

/* ---------------------------------------------------------------- journal ---------------------------------------------------------------- */
function nouveauJournal() {
  const J = O6.nouveauJournal();
  return Object.assign(J, {qk_retires: [], marques: [], ecarts: [], identite: null, p1: [], p3: null});
}

/* ---------------------------------------------------------------- assemblage ---------------------------------------------------------------- */
function lignesDe(cartes) {
  const o = {};
  Object.keys(cartes || {}).forEach(code => (cartes[code].lignes || []).forEach(l => { o[l.id] = code; }));
  return o;
}
function casesCartesCitees(arbre) {
  const out = [];
  Object.keys((arbre && arbre.cases) || {}).forEach(id => (arbre.cases[id].cartes || []).forEach(c => out.push({case: id, carte: c})));
  return out;
}
/* --retouches : des arbres entiers, rien d'autre */
function lireRetouches(r, cartes, J) {
  const autres = r && typeof r === 'object' ? Object.keys(r).filter(k => k !== 'arbres') : [];
  if (!r || !r.arbres || typeof r.arbres !== 'object' || Array.isArray(r.arbres) || autres.length) {
    J.erreurs.push(`Retouches refusées : le fichier ne doit contenir que des arbres ({"arbres": {…}})${autres.length ? ' ; trouvé aussi : ' + autres.join(', ') : ''}.` +
      (r && r.format === 'arvorik-sante7-surcouche-1' ? ' Une surcouche se pose après, avec outils/sante7_surcouche.js --reponses ; ses arbres s\'obtiennent avec --arbres.' : ''));
    return {};
  }
  const out = {};
  Object.keys(r.arbres).forEach(id => {
    const a = r.arbres[id];
    if (!a || typeof a !== 'object' || !a.cases || !a.depart || Object.keys(a).some(k => ['cartes', 'lignes', 'produits', 'regles', 'besoins'].indexOf(k) >= 0)) {
      J.erreurs.push(`Retouches refusées : « ${id} » n'est pas un arbre entier.`); return;
    }
    const manquantes = casesCartesCitees(a).filter(x => !cartes[x.carte]);
    if (manquantes.length) { J.erreurs.push(`Retouches refusées : ${id} cite des cartes inexistantes (${manquantes.map(x => x.case + ' → ' + x.carte).join(', ')}).`); return; }
    out[id] = a;
  });
  return out;
}
/* effets des règles en attente qui réécriraient une valeur changée par la v7 : retirés et signalés */
function retirerEffets(paquet, change, carteDeLigne, J) {
  (paquet.reglages || []).forEach(q => {
    (q.options || []).forEach(o => {
      o.effets = (o.effets || []).filter(e => {
        const vise = e.cible === 'ligne' ? change.cartes[carteDeLigne[e.id]] : e.cible === 'carte' ? change.cartes[e.id]
          : e.cible === 'case' ? change.arbres[String(e.id).split('/')[0]] : e.cible === 'regle' ? change.regles[e.id] : e.cible === 'produit' ? change.produits[e.id] : false;
        if (vise) J.qk_retires.push({qk: q.id, option: String(o.code), en_vigueur: String(o.code) === String(q.en_vigueur), cible: e.cible, id: e.id, champs: copie(e.champs)});
        return !vise;
      });
    });
    const base = ((q.options || []).filter(o => String(o.code) === String(q.en_vigueur))[0] || {}).effets || [];
    (q.options || []).forEach(o => {
      if (o.effet === 'calcule' && (!o.effets.length || canon(o.effets) === canon(base))) {
        o.effet = 'a_venir';
        J.avertissements.push(`${q.id} = « ${o.code} » : plus aucun effet chiffré après la v7 : le choix serait seulement noté.`);
      }
    });
  });
}
/* tout effet restant qui vise quelque chose que la v7 a changé (contrôle d'un paquet déjà fabriqué) */
function effetsInterdits(paquet, v7) {
  const out = [], carteDeLigne = lignesDe(v7.cartes), changee = c => !!(c && v7.cartes[c] && (v7.cartes[c].v7 || {}).change);
  (paquet.reglages || []).forEach(q => (q.options || []).forEach(o => (o.effets || []).forEach(e => {
    if (e.cible === 'ligne' ? changee(carteDeLigne[e.id]) : e.cible === 'carte' ? changee(e.id) : e.cible === 'case' ? !!(v7.arbres || {})[String(e.id).split('/')[0]]
      : e.cible === 'regle' ? (v7.regles || []).some(r => r.id === e.id) : e.cible === 'produit' ? !!(v7.produits || {})[e.id] : false)
      out.push(`${q.id}=${o.code} : effet sur ${e.cible} ${e.id}, changé par la v7.`);
  })));
  return out;
}
/* pré-remplissages et déclencheurs : toute case citée existe ; réponses changées → avertissement avec les deux textes */
function controlerRenvois(paquet, base, J) {
  const cases = {};
  Object.keys(paquet.arbres).forEach(a => Object.keys(paquet.arbres[a].cases).forEach(id => { cases[id] = paquet.arbres[a].cases[id]; }));
  const avant = {};
  Object.keys((base && base.arbres) || {}).forEach(a => Object.keys(base.arbres[a].cases).forEach(id => { avant[id] = base.arbres[a].cases[id]; }));
  Object.keys(paquet.preremplissage || {}).forEach(id => {
    if (!cases[id]) { J.erreurs.push(`Pré-remplissage : la case ${id} n'existe plus.`); return; }
    const reps = c => ((c || {}).sorties || []).map(s => s.r).join(' / ');
    if (avant[id] && reps(avant[id]) !== reps(cases[id]))
      J.avertissements.push(`Pré-remplissage ${id} : les réponses de la case ont changé. Avant : « ${ligneLisible(avant[id].texte)} » (${reps(avant[id])}). Maintenant : « ${ligneLisible(cases[id].texte)} » (${reps(cases[id])}).`);
    else if (avant[id] && avant[id].texte !== cases[id].texte)
      J.avertissements.push(`Pré-remplissage ${id} : le texte de la case a changé. Avant : « ${ligneLisible(avant[id].texte)} ». Maintenant : « ${ligneLisible(cases[id].texte)} ».`);
  });
  (paquet.declencheurs || []).forEach(d => { if (!paquet.arbres[d.fiche]) J.erreurs.push(`Déclencheur ${d.id} : la fiche ${d.fiche} n'existe pas.`); });
}

function assembler(entrees, opts, J) {
  const {base, v7, cas, retouches} = entrees;
  const reel = !(estFaux(base.version) && estFaux(v7.base_paquet));
  if (base.version !== v7.base_paquet) J.erreurs.push(`Paquet de base « ${base.version} » : la v7 est écrite sur « ${v7.base_paquet} », exactement.`);
  if (reel && (Object.keys(base.arbres || {}).length !== 80 || Object.keys(base.cartes || {}).length !== 50))
    J.erreurs.push(`Paquet de base : ${Object.keys(base.arbres || {}).length} arbres et ${Object.keys(base.cartes || {}).length} cartes (attendu 80 et 50).`);
  const paquet = copie(base);
  const M = marquer(v7.cartes, reel, v7.regles);
  J.erreurs.push(...M.erreurs); J.marques = M.marques;
  Object.assign(paquet.cartes, M.cartes);
  Object.assign(paquet.arbres, copie(v7.arbres || {}));
  Object.assign(paquet.produits, copie(v7.produits || {}));
  M.regles.forEach(r => {
    const i = paquet.regles.findIndex(x => x.id === r.id);
    if (i >= 0) paquet.regles[i] = copie(r); else paquet.regles.push(copie(r));
  });
  const ret = retouches ? lireRetouches(retouches, paquet.cartes, J) : {};
  /* une retouche écrite sur un arbre de la v7 ne doit rien lui enlever */
  Object.keys(ret).forEach(a => {
    const ref = (v7.arbres || {})[a]; if (!ref) return;
    Object.keys(ref.cases).forEach(id => {
      const c = ret[a].cases[id];
      if (!c) J.erreurs.push(`Retouche ${a} : la case ${id} de la v7 a disparu.`);
      else if (c.texte !== ref.cases[id].texte) J.erreurs.push(`Retouche ${a} : le texte de la case ${id} n'est pas celui de la v7.`);
    });
  });
  Object.assign(paquet.arbres, copie(ret));
  J.retouches = Object.keys(ret);

  paquet.direction = paquet.direction || {};
  paquet.direction.v7 = {ordonnances_a_photographier: copie(v7.ordonnances_a_photographier || []), exceptions_s03: copie(v7.exceptions_s03 || []),
    accords_a_demander: copie(v7.accords_a_demander || []), cas_ouverts: copie((cas && cas.cas) || [])};
  if (!cas) J.avertissements.push('Sans --cas : la liste des cas ouverts du bloc direction est vide.');

  const change = {cartes: {}, arbres: {}, regles: {}, produits: {}};
  Object.keys(v7.cartes).forEach(c => { if ((v7.cartes[c].v7 || {}).change) change.cartes[c] = true; });
  Object.keys(v7.arbres || {}).concat(Object.keys(ret)).forEach(a => { change.arbres[a] = true; });
  (v7.regles || []).forEach(r => { change.regles[r.id] = true; });
  Object.keys(v7.produits || {}).forEach(p => { change.produits[p] = true; });
  retirerEffets(paquet, change, Object.assign(lignesDe(base.cartes), lignesDe(v7.cartes)), J);

  paquet.format = C.FORMAT_PAQUET_2;
  paquet.source = Object.assign({}, paquet.source, {base: base.version, v7: v7.version || '', construit_le: new Date().toISOString()});
  delete paquet.source.incomplet;
  S6.paquet.completer(paquet);
  paquet.version = '';
  const corps = canon(Object.assign({}, paquet, {source: Object.assign({}, paquet.source, {construit_le: ''})}));
  const date = (/(\d{4}-\d{2}-\d{2})/.exec(v7.version || '') || [])[1] || new Date().toISOString().slice(0, 10);
  paquet.version = opts.version || `v7.0-${date}-${empreinte(corps)}${reel ? '' : '-FAUX'}`;
  controlerRenvois(paquet, base, J);

  /* comptes attendus, calculés depuis les entrées (pas depuis le résultat) */
  const prods = Object.assign({}, base.produits, v7.produits);
  const arbres = Object.assign({}, base.arbres, v7.arbres, ret);
  const statut = s => Object.keys(prods).filter(k => prods[k].statut === s).length;
  const attendu = {cartes: Object.keys(Object.assign({}, base.cartes, v7.cartes)).length, produits: Object.keys(prods).length, gardes: statut('garde'), retires: statut('retire'), a_finir: statut('a_finir'),
    arbres_A: Object.keys(arbres).filter(a => arbres[a].type === 'A').length, fiches_T: Object.keys(arbres).filter(a => arbres[a].type === 'T').length,
    cases: Object.keys(arbres).reduce((n, a) => n + Object.keys(arbres[a].cases).length, 0), reglages_qk: (base.reglages || []).length};
  if (reel) Object.assign(attendu, {cartes: 50, arbres_A: 56, fiches_T: 24, regles: 12});
  return {paquet, attendu, reel};
}

/* --essai-sans-base : pour essayer l'outil sans le paquet de base (jamais pour la ferme) */
function assemblerSansBase(v7, opts, J) {
  const M = marquer(v7.cartes, !estFaux(v7.base_paquet), v7.regles);
  J.erreurs.push(...M.erreurs); J.marques = M.marques;
  const produits = copie(v7.produits || {});
  const creer = (id, nom) => { if (id && !produits[id]) produits[id] = {id, code: '', nom: nom || id, statut: 'garde', classes: [], remplace_par: null, ordonnance: {statut: 'recue', texte: 'ESSAI'}, noms_horizon: []}; };
  Object.keys(M.cartes).forEach(code => {
    M.cartes[code].lignes.forEach(l => creer(l.produit, l.produit_nom));
    (M.cartes[code].besoins || []).forEach(b => (b.choix || []).forEach(ch => creer(ch.produit, ch.produit_nom)));
  });
  Object.values(produits).forEach(p => { if (p.remplace_par) creer(p.remplace_par, p.remplace_par); });
  const paquet = {format: C.FORMAT_PAQUET_2, version: 'ESSAI-sans-base', source: {construit_le: new Date().toISOString(), v7: v7.version || ''}, formule_appel: O6.FORMULE,
    arbres: copie(v7.arbres || {}), cartes: M.cartes, produits, regles: M.regles, declencheurs: [], preremplissage: {}, reglages: [],
    direction: {a_completer: [], annexe_e: [], questions: [], ordonnances: [], relecture: [], v7: {ordonnances_a_photographier: copie(v7.ordonnances_a_photographier || []),
      exceptions_s03: copie(v7.exceptions_s03 || []), accords_a_demander: copie(v7.accords_a_demander || []), cas_ouverts: []}}};
  return {paquet: S6.paquet.completer(paquet), reel: false};
}

/* ---------------------------------------------------------------- contrôle 1 : identité avec la v7 ---------------------------------------------------------------- */
/* différences champ par champ entre deux objets ; les objets de délai sont ouverts jusqu'au champ */
function differences(a, b, chemin, out) {
  const objet = x => x && typeof x === 'object' && !Array.isArray(x);
  if (objet(a) && objet(b) && (chemin === '' || /^delai(\.(lait|viande))?$/.test(chemin))) {
    Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).forEach(k => differences(a[k], b[k], chemin ? chemin + '.' + k : k, out));
  } else if (!egal(a, b)) out.push({champ: chemin, v7: a, paquet: b});
  return out;
}
/* paquet préparé (sans réglage, puis avec) comparé à la v7 : les seules différences permises sont les marques */
function controlerIdentite(paquet, v7, reglages, marques, J, opts) {
  const ref = S6.paquet.completer({arbres: {}, cartes: copie(v7.cartes)}).cartes;
  const permise = new Map(marques.map(m => [m.ou + '|' + m.champ, m.paquet]));
  const ecarts = new Map(), differentes = new Set();
  let total = 0;
  const noter = (carte, ou, champ, a, b, etat) => {
    const k = [carte, ou, champ, montre(a), montre(b)].join('|');
    if (!ecarts.has(k)) ecarts.set(k, {carte, ou, champ, v7: a, paquet: b, etat, permis: permise.has(ou + '|' + champ) && egal(permise.get(ou + '|' + champ), b),
      origine: (marques.filter(m => m.ou === ou && m.champ === champ)[0] || {}).origine || ''});
    return ecarts.get(k).permis;
  };
  const etats = [['sans réglage', {}]];
  if (reglages && Object.keys(reglages).length) etats.push(['avec les réglages', reglages]);
  etats.forEach(([etat, r]) => {
    const p = S6.paquet.preparer(paquet, r);
    total = 0;
    Object.keys(ref).forEach(code => {
      const c = p.cartes[code];
      if (!c) { noter(code, code, 'carte', 'présente', undefined, etat); return; }
      const lignes = {};
      c.lignes.forEach(l => { lignes[l.id] = l; });
      ref[code].lignes.forEach(l => {
        total++;
        const autre = lignes[l.id];
        if (!autre) { noter(code, l.id, 'ligne', 'présente', undefined, etat); differentes.add(l.id); return; }
        differences(l, autre, '', []).forEach(d => { if (!noter(code, l.id, d.champ, d.v7, d.paquet, etat)) differentes.add(l.id); });
      });
      c.lignes.forEach(l => { if (!ref[code].lignes.some(x => x.id === l.id)) noter(code, l.id, 'ligne', undefined, 'ajoutée', etat); });
      /* besoins et choix : seules les questions posées par l'outil peuvent s'ajouter */
      const bs = c.besoins || [], br = ref[code].besoins || [];
      if (!egal(br.map(b => b.id), bs.map(b => b.id))) noter(code, code, 'besoins', br.map(b => b.id), bs.map(b => b.id), etat);
      br.forEach((b, i) => {
        const x = bs[i] || {};
        differences(b, x, '', []).filter(d => d.champ !== 'choix').forEach(d => noter(code, code + '/' + b.id, d.champ, d.v7, d.paquet, etat));
        const cx = x.choix || [];
        if (!egal(b.choix.map(y => y.id), cx.map(y => y.id))) noter(code, code + '/' + b.id, 'choix', b.choix.map(y => y.id), cx.map(y => y.id), etat);
        b.choix.forEach((ch, j) => differences(ch, cx[j] || {}, '', []).forEach(d => noter(code, ch.id, d.champ, d.v7, d.paquet, etat)));
      });
      differences(ref[code], c, '', []).filter(d => d.champ !== 'lignes' && d.champ !== 'besoins').forEach(d => noter(code, code, d.champ, d.v7, d.paquet, etat));
    });
    Object.keys(v7.produits || {}).forEach(id => { if (!egal(v7.produits[id], p.produits[id])) noter('', id, 'produit', v7.produits[id], p.produits[id], etat); });
    (v7.regles || []).forEach(x => {
      const y = p.regles.filter(z => z.id === x.id)[0];
      if (!y) noter('', x.id, 'regle', x, y, etat);
      else differences(x, y, '', []).forEach(d => noter('', x.id, d.champ, d.v7, d.paquet, etat));
    });
    const arbres = S6.paquet.completer({arbres: copie(v7.arbres || {}), cartes: {}}).arbres;
    Object.keys(arbres).forEach(a => {
      if (egal(arbres[a], p.arbres[a])) return;
      const cases = Object.keys(Object.assign({}, arbres[a].cases, (p.arbres[a] || {}).cases)).filter(id => !egal(arbres[a].cases[id], ((p.arbres[a] || {}).cases || {})[id]));
      if ((opts.retouches || []).indexOf(a) >= 0 || opts.retouches === null) J.avertissements.push(`Arbre ${a} différent de la v7 (retouche) : ${cases.join(', ') || 'entête'}.`);
      else noter('', a, 'arbre', 'celui de la v7', 'différent (' + cases.join(', ') + ')', etat);
    });
  });
  /* chaque marque attendue doit être dans le paquet */
  const p = S6.paquet.preparer(paquet, {});
  const trouver = m => {
    const c = p.cartes[m.carte] || {};
    let o = m.carte ? (c.lignes || []).filter(l => l.id === m.ou)[0] : p.regles.filter(r => r.id === m.ou)[0];
    (c.besoins || []).forEach(b => { if (m.carte + '/' + b.id === m.ou) o = b; (b.choix || []).forEach(ch => { if (ch.id === m.ou) o = ch; }); });
    return m.champ.split('.').reduce((x, k) => (x ? x[k] : undefined), o);
  };
  marques.forEach(m => { if (!egal(trouver(m), m.paquet)) J.erreurs.push(`${m.carte} ${m.ou} : marque « ${m.champ} » absente ou fausse dans le paquet (${montre(trouver(m))} au lieu de ${montre(m.paquet)}).`); });
  J.ecarts = Array.from(ecarts.values());
  J.avertissements = Array.from(new Set(J.avertissements));
  J.identite = {total, identiques: total - differentes.size};
  J.ecarts.filter(e => !e.permis).forEach(e => J.erreurs.push(`Écart avec la v7, ${e.carte || ''} ${e.ou}, champ « ${e.champ} » (${e.etat}) : v7 = ${montre(e.v7).slice(0, 160)} ; paquet = ${montre(e.paquet).slice(0, 160)}.`));
}

/* ---------------------------------------------------------------- contrôles 4 et 5 : délais, exceptions, veine ---------------------------------------------------------------- */
const plancherHorsNotice = n => (n === 0 ? 24 : Math.ceil(1.5 * n / 24 - 1e-9) * 24);
function controlerDelais(paquet, v7, J, reel) {
  const exceptions = v7.exceptions_s03 || [], vues = exceptions.map(() => 0);
  if (exceptions.length > 3 || (reel && exceptions.length !== 3)) J.erreurs.push(`${exceptions.length} exceptions à la règle S-03 (il en faut 3, pas une de plus).`);
  if (!egal(((paquet.direction || {}).v7 || {}).exceptions_s03 || [], exceptions)) J.erreurs.push('Les exceptions à S-03 du paquet ne sont pas celles de la v7.');
  Object.keys(paquet.cartes).forEach(code => paquet.cartes[code].lignes.forEach(l => {
    let excepte = false;
    if (l.exception_s03) {
      const i = exceptions.findIndex(e => e.produit === l.produit && (e.cartes || []).indexOf(code) >= 0);
      if (i < 0) J.erreurs.push(`${l.id} : exception à S-03 qui n'est pas dans la liste de la v7.`);
      else { vues[i]++; excepte = true; }
    }
    ['lait', 'viande'].forEach(k => {
      const d = (l.delai || {})[k]; if (!d) { J.erreurs.push(`${l.id} : délai ${k} absent.`); return; }
      const notice = O.num(d.notice_h);
      if (d.et) {
        const propre = d.et.filter(e => e.depart === (k === 'lait' ? departLait(l) : 'derniere_administration'))[0];
        if (!propre || propre.h !== d.h) J.erreurs.push(`${l.id} : les deux départs du délai ${k} ne reprennent pas le délai de la ligne.`);
        if (notice !== null && Math.max(...d.et.map(e => e.h)) < notice) J.erreurs.push(`${l.id} : délai ${k} sous la notice (${notice} h).`);
      }
      if (notice === null || O.num(d.h) === null) return;
      if (d.h < notice) J.erreurs.push(`${l.id} : délai ${k} de ${d.h} h, sous la notice (${notice} h).`);
      else if (d.type === 'hors_notice' && !excepte && d.h < plancherHorsNotice(notice)) J.erreurs.push(`${l.id} : délai ${k} hors notice de ${d.h} h, moins que 1,5 fois la notice (S-03), sans exception écrite.`);
    });
    if ((l.qui || []).indexOf(C.QUI.SALARIE_FORME) >= 0) {
      const ouvertes = Array.isArray(l.voies_salarie) ? l.voies_salarie : (Array.isArray(l.voies) && l.voies.length ? l.voies : [l.voie]);
      if (ouvertes.some(v => v && C.estVeine(v))) J.erreurs.push(`${l.id} : injection en veine ouverte au salarié.`);
    }
  }));
  exceptions.forEach((e, i) => { if (!vues[i]) J.erreurs.push(`Exception à S-03 (${e.produit}) sans aucune ligne.`); });
}

/* ---------------------------------------------------------------- contrôle 6 : P1, la fin du lait au vrai vêlage ---------------------------------------------------------------- */
const MAINTENANT = '2027-01-05T08:00:00+01:00';
const personne = direction => ({prenom: 'Essai', role: direction ? 'kevin' : 'salarie', direction});
const contexte = (animal, direction) => ({maintenant: MAINTENANT, animal: Object.assign({numero: '0000', poids_source: 'pese'}, animal), etat: {}, en_cours: [],
  utilisateur: personne(direction), reglages: {}, reponses_securite: {}});
function plusJours(iso, n) { const d = new Date(iso); d.setDate(d.getDate() + n); return S6.doses.iso(d); }
const joursEntre = (a, b) => Math.round((new Date(b.slice(0, 10)) - new Date(a.slice(0, 10))) / 86400000);
function controlerP1(paquet, J, reel) {
  const prep = S6.paquet.preparer(paquet, {});
  let nCepravin = 0;
  Object.keys(prep.cartes).forEach(code => prep.cartes[code].lignes.filter(l => l.delai && l.delai.lait && l.delai.lait.et).forEach(l => {
    const hv = l.delai.lait.et.filter(e => e.depart === 'velage')[0], ht = l.delai.lait.et.filter(e => e.depart !== 'velage')[0];
    if (!hv || !ht) { J.erreurs.push(`${l.id} : délai à deux départs illisible.`); return; }
    const cepravin = code === 'M-05A' && /cepravin/i.test(l.produit_nom || '');
    if (cepravin) nCepravin++;
    const ctx = contexte({categorie: 'vache', poids_kg: 700, gestante: true, gestation_j: 220}, true);
    /* les réponses qui rendent la ligne applicable (ex. vêlage prévu dans plus ou moins de 47 jours) */
    ((l.condition || {}).si || []).forEach(f => {
      if (f.op !== '=' && f.op !== 'vrai' && f.op !== 'faux') return;
      const v = f.op === 'vrai' ? true : f.op === 'faux' ? false : f.valeur;
      ctx.reponses_securite[f.fait] = v;
      if (f.fait.indexOf('etat.') === 0) ctx.etat[f.fait.slice(5)] = v;
    });
    const fin = velage => {
      const P = S6.doses.prescrire(prep, code, ctx, {brut: true, lignes: [l.id], debut: MAINTENANT, velage: velage || undefined});
      return S6.doses.delais(P, [{ligne: l.id, n: 1, fait_le: MAINTENANT}], MAINTENANT).lait;
    };
    const attente = fin(null);
    if (!attente || attente.attend !== 'velage' || attente.prevue) J.erreurs.push(`${l.id} : pas vêlée, le lait devrait attendre le vêlage (obtenu : ${montre(attente)}).`);
    (cepravin && reel ? [30, 44, 47, 60] : [5, 30, 44, 47, 60]).forEach(n => {
      const v = plusJours(MAINTENANT, n), f = fin(v);
      const parTraitement = new Date(MAINTENANT).getTime() + ht.h * 3600000, parVelage = new Date(v).getTime() + hv.h * 3600000;
      const mini = Math.max(parTraitement, parVelage), t = f && f.prevue ? new Date(f.prevue).getTime() : NaN;
      const jour = f && f.prevue ? joursEntre(MAINTENANT, f.prevue) : null;
      if (!(t >= mini && t - mini < 2 * 86400000)) J.erreurs.push(`${l.id} : vêlée au jour ${n}, fin du lait fausse (${montre(f && f.prevue)}).`);
      if (cepravin && reel) {
        const voulu = n === 60 ? 66 : 53;
        if (jour !== voulu) J.erreurs.push(`${l.id} : vêlée au jour ${n}, lait au jour ${jour} après le traitement (attendu ${voulu}).`);
      }
      J.p1.push({ligne: l.id, produit: l.produit_nom, velage_j: n, lait_j: jour});
    });
  }));
  if (reel && !nCepravin) J.erreurs.push('M-05A : aucune ligne Cepravin avec les deux départs du lait : P1 non vérifiable, M-05A doit rester fermée.');
}

/* ---------------------------------------------------------------- contrôle 7 : P3, un seul produit par besoin ---------------------------------------------------------------- */
const ANIMAUX = [
  {nom: 'vache vide', a: {categorie: 'vache', gestante: false, jours_lactation: 100}, poids: [500, 700]},
  {nom: 'vache pleine', a: {categorie: 'vache', gestante: true, gestation_j: 220, jours_lactation: 250}, poids: [500, 700]},
  {nom: 'génisse', a: {categorie: 'genisse', gestante: false, age_j: 500}, poids: [400]},
  {nom: 'veau', a: {categorie: 'veau', age_j: 30}, poids: [80]}
];
function stockDe(paquet, quantite) {
  const produits = {};
  Object.keys(paquet.produits).forEach(id => {
    const c = paquet.produits[id].conditionnement || {};
    produits[id] = {base_id: id, nom: paquet.produits[id].nom, stock: quantite, unite: c.unite || 'mL', contenance: c.contenance || null, unite_contenance: c.unite_contenance || null,
      suppose_present: true, perime_le: '2030-01-01', stock_perime: 0, ouvert_le: null, introuvable: null, non_converti: []};
  });
  return {calcule_le: MAINTENANT, paquet: paquet.version, produits};
}
function repondre(q, oui) {
  if (q.options && q.options.length) return (oui ? q.options[0] : q.options[q.options.length - 1]).v;
  if (q.type === 'nombre') return oui ? 2 : 0;
  return oui;
}
function controlerP3(paquet, J, reglages) {
  const prep = S6.paquet.preparer(paquet, reglages || {});
  const stocks = [['stock plein', stockDe(prep, 1000)], ['stock vide', stockDe(prep, 0)], ['stock jamais reçu', null]];
  const vus = new Set();
  let cas = 0;
  const dire = m => { if (!vus.has(m) && vus.size < 40) { vus.add(m); J.erreurs.push(m); } };
  Object.keys(prep.cartes).forEach(code => {
    const src = {};
    prep.cartes[code].lignes.forEach(l => { src[l.id] = l; });
    ANIMAUX.forEach(an => an.poids.forEach(poids => [false, true].forEach(direction => stocks.forEach(([ns, stock]) => [true, false].forEach(oui => {
      const ou = `${code}, ${an.nom} ${poids} kg, ${direction ? 'direction' : 'salarié'}, ${ns}, réponses ${oui ? 'oui' : 'non'}`;
      cas++;
      try {
        const ctx = contexte(Object.assign({poids_kg: poids}, an.a), direction);
        for (let tour = 0; tour < 12; tour++) {
          const r = S6.choix.choisir(prep, code, ctx, stock);
          if (!r.v7 || !r.questions.length) break;
          r.questions.forEach(q => { const v = repondre(q, oui); ctx.reponses_securite[q.fait] = v; if (q.fait.indexOf('etat.') === 0) ctx.etat[q.fait.slice(5)] = v; });
        }
        const P = S6.doses.prescrire(prep, code, ctx, {stock});
        S6.choix.verifier(prep, code, P, ctx, stock).forEach(e => { if (e.code !== 'APPELER_AVANT') dire(`P3 ${ou} : ${e.code} ${e.ligne} (${e.message}).`); });
        const parBesoin = {};
        (P.lignes || []).forEach(lp => {
          if (['ok', 'texte', 'reserve', 'a_completer'].indexOf(lp.etat) < 0) return;
          const x = S6.choix.choixDeLigne(prep, lp.ligne);
          if (x) (parBesoin[x.besoin.id] = parBesoin[x.besoin.id] || new Set()).add(x.choix.produit);
          const l = src[lp.ligne];
          if (!direction && l && (lp.etat === 'ok' || lp.etat === 'texte')) {
            const vs = S6.C.voiesSalarie(l);
            if (vs && (!vs.ouvertes.length || vs.ouvertes.some(v => C.estVeine(v)))) dire(`P3 ${ou} : ${lp.ligne} propose la veine à un salarié.`);
          }
        });
        Object.keys(parBesoin).forEach(b => { if (parBesoin[b].size > 1) dire(`P3 ${ou} : deux produits pour le besoin « ${b} ».`); });
      } catch (e) { dire(`P3 ${ou} : erreur ${e.message}.`); }
    })))));
  });
  J.p3 = cas;
}

/* mammite en cours : aucun produit de tarissement, pour personne, quel que soit le stock ; la question est posée */
function controlerMammite(paquet, J, reglages) {
  const prep = S6.paquet.preparer(paquet, reglages || {});
  const stocks = [stockDe(prep, 1000), stockDe(prep, 0), null];
  let cas = 0;
  CARTES_TARISSEMENT.filter(c => prep.cartes[c]).forEach(code => {
    let demandee = false;
    [false, true].forEach(direction => stocks.forEach((stock, is) => [true, false].forEach(oui => {
      const ctx = contexte({categorie: 'vache', poids_kg: 700, gestante: true, gestation_j: 220, jours_lactation: 300}, direction);
      const repondu = (fait, v) => { ctx.reponses_securite[fait] = v; if (fait.indexOf('etat.') === 0) ctx.etat[fait.slice(5)] = v; };
      let r = S6.choix.choisir(prep, code, ctx, stock);
      for (let tour = 0; tour < 12 && r.v7 && r.questions.length; tour++) {
        r.questions.forEach(q => { if (q.fait === FAIT_MAMMITE) { demandee = true; repondu(q.fait, true); } else repondu(q.fait, repondre(q, oui)); });
        r = S6.choix.choisir(prep, code, ctx, stock);
      }
      repondu(FAIT_MAMMITE, true);                       // mammite connue (par l'arbre, ou répondue) : rien ne sort
      r = S6.choix.choisir(prep, code, ctx, stock);
      const P = S6.doses.prescrire(prep, code, ctx, {stock});
      const proposes = (P.lignes || []).filter(l => ['ok', 'texte', 'reserve', 'a_completer'].indexOf(l.etat) >= 0).map(l => l.ligne).concat(r.lignes || []);
      cas++;
      if (proposes.length) J.erreurs.push(`${code}, mammite en cours, ${direction ? 'direction' : 'salarié'}, stock ${is + 1}, réponses ${oui ? 'oui' : 'non'} : produit encore proposé (${Array.from(new Set(proposes)).join(', ')}).`);
    })));
    if (!demandee) J.erreurs.push(`${code} : la question « mammite en cours » n'est jamais posée.`);
  });
  J.mammite = cas;
}

/* ---------------------------------------------------------------- tous les contrôles ---------------------------------------------------------------- */
/* paquet : forme entière, tel qu'il sera relu depuis le fichier. marques et références viennent de la v7. */
function controlerTout(paquet, v7, opts, J) {
  const reel = opts.reel, noms = opts.noms;
  if (paquet.format !== C.FORMAT_PAQUET_2) J.erreurs.push(`format « ${paquet.format} » ≠ ${C.FORMAT_PAQUET_2}.`);
  let comptes = {};
  if (opts.essai) {
    /* sans base : les arbres ne sont pas complets ; les contrôles propres à la v7 seulement */
    O6.controlerBesoins(paquet, J.erreurs, comptes);
    const texte = JSON.stringify(paquet);
    JSON.stringify(paquet, (k, v) => { if ((typeof v === 'string' && O6.MOTS_PRIX.test(v)) || O6.MOTS_PRIX.test(k)) J.erreurs.push(`mot de prix : « ${String(v).slice(0, 120)} ».`); return v; });
    O6.chercherNoms(texte, noms).forEach(n => J.erreurs.push(`nom interdit trouvé dans le paquet : « ${n} ».`));
    comptes.taille = Buffer.byteLength(JSON.stringify(S6.paquet.compacter(paquet)), 'utf8');
  } else comptes = O6.controler(paquet, J, {reel, noms, regle_iv: true, attendu: opts.attendu});
  comptes.lignes = Object.keys(paquet.cartes).reduce((n, c) => n + paquet.cartes[c].lignes.length, 0);
  const marques = opts.marques || (() => { const M = marquer(v7.cartes, reel, v7.regles); J.erreurs.push(...M.erreurs); J.marques = M.marques; return M.marques; })();
  controlerIdentite(paquet, v7, opts.reglages, marques, J, opts);
  J.erreurs.push(...effetsInterdits(paquet, v7));
  /* forme compacte : exactement la même chose après l'aller-retour */
  const rond = S6.paquet.completer(JSON.parse(JSON.stringify(S6.paquet.compacter(paquet))));
  if (canon(rond) !== canon(paquet)) J.erreurs.push('compacter puis completer ne redonne pas le même paquet.');
  controlerDelais(paquet, v7, J, reel);
  controlerP1(paquet, J, reel);
  controlerP3(paquet, J, opts.reglages);
  if (!opts.essai) controlerMammite(paquet, J, opts.reglages);
  J.erreurs = Array.from(new Set(J.erreurs));
  /* paquet du salarié : rien de réservé à la direction */
  const sal = S6.paquet.filtrer(paquet, 'salarie', opts.reglages || {});
  if (sal.direction) J.erreurs.push('version salarié : bloc direction présent.');
  const interne = /"(note_direction|note_dose|exception_s03|mention)"\s*:/.exec(JSON.stringify(sal));
  if (interne) J.erreurs.push(`version salarié : champ « ${interne[1]} » présent.`);
  return comptes;
}

/* ---------------------------------------------------------------- rapport ---------------------------------------------------------------- */
function rapport(paquet, comptes, J, sortie) {
  const L = [], id = J.identite || {total: 0, identiques: 0};
  const liste = (titre, t) => { L.push('', '## ' + titre + ' (' + t.length + ')', ''); if (!t.length) L.push('Aucun.'); else t.forEach(x => L.push('- ' + ligneLisible(x))); };
  L.push('# Contrôle du paquet santé v7', '');
  L.push(J.erreurs.length ? '**REFUSÉ : ne pas déposer ce paquet.**' : '**Conforme.**');
  L.push('', `- Version : ${paquet.version} (format ${paquet.format})`, `- Fichier : ${sortie}`,
    `- **${id.identiques} lignes sur ${id.total} identiques à la v7** (hors les ajouts de l'outil, listés plus bas)`,
    `- Taille : ${comptes.taille} octets (au plus ${O6.TAILLE_MAX_V2})`,
    `- Comptes : ${Object.keys(comptes).filter(k => k !== 'taille').map(k => k + ' ' + comptes[k]).join(', ')}`,
    `- Essais « un seul produit par besoin » : ${J.p3 || 0} situations`);
  liste('Erreurs', J.erreurs);
  const ligneEcart = e => `carte ${e.carte || '—'}, ${e.ou}, champ « ${e.champ} » : v7 = ${montre(e.v7)} → paquet = ${montre(e.paquet)}`;
  liste('Écarts non permis avec la v7', J.ecarts.filter(e => !e.permis).map(ligneEcart));
  liste('Écarts voulus : ' + ORIGINE_PRUDENCE + ' (mammite en cours → aucun produit de tarissement)', J.ecarts.filter(e => e.permis && e.origine).map(ligneEcart));
  L.push('', `Essais « mammite en cours » sur les cartes de tarissement : ${J.mammite || 0} situations.`);
  liste('Écarts voulus : marques de l\'outil', J.ecarts.filter(e => e.permis && !e.origine).map(ligneEcart));
  L.push('', 'Preuve de chaque ajout (texte de la v7) :', '');
  const preuves = new Map();
  J.marques.forEach(m => { const k = m.preuve; if (!preuves.has(k)) preuves.set(k, new Set()); preuves.get(k).add(`${m.ou} (${m.champ})`); });
  preuves.forEach((ou, texte) => L.push(`- ${Array.from(ou).join(', ')} : « ${ligneLisible(texte)} »`));
  liste('Effets des règles en attente (QK) retirés : ils auraient réécrit une valeur de la v7', J.qk_retires.map(e =>
    `${e.qk}, option « ${e.option} »${e.en_vigueur ? ' (en vigueur)' : ''} : ${e.cible} ${e.id} → ${JSON.stringify(e.champs)}`));
  liste('Avertissements', J.avertissements);
  if (J.manques.length) liste('Contrôles non faits', J.manques);
  liste('Fin du lait au vrai vêlage (jours après le traitement)', J.p1.map(x => `${x.ligne} (${x.produit}), vêlée au jour ${x.velage_j} : lait au jour ${x.lait_j}`));
  return L.join('\n') + '\n';
}

/* ---------------------------------------------------------------- ligne de commande ---------------------------------------------------------------- */
function lireArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--essai-sans-base') o.essai = true;
    else if (/^--(base|v7|cas|retouches|reglages|version|noms|sortie|verifier|rapport)$/.test(a)) {
      if (argv[i + 1] === undefined || /^--/.test(argv[i + 1])) throw new Error('Valeur manquante après ' + a);
      o[a.slice(2)] = argv[++i];
    } else if (a === '--aide' || a === '-h' || a === '--help') o.aide = true;
    else throw new Error('Argument inconnu : ' + a);
  }
  return o;
}
/* vrai si le fichier serait écrit dans un dépôt git (celui-ci ou un autre), liens suivis */
function dansUnDepot(fichier) {
  let d = path.resolve(fichier);
  const reste = [];
  while (!fs.existsSync(d) && path.dirname(d) !== d) { reste.unshift(path.basename(d)); d = path.dirname(d); }
  d = path.join(fs.realpathSync(d), ...reste);
  const racine = fs.realpathSync(RACINE);
  if (d === racine || d.startsWith(racine + path.sep)) return true;
  for (let p = path.dirname(d); ; p = path.dirname(p)) {
    if (fs.existsSync(path.join(p, '.git'))) return true;
    if (path.dirname(p) === p) return false;
  }
}
function principal(argv) {
  let o;
  try { o = lireArgs(argv); } catch (e) { console.error(e.message + ' (voir --aide).'); return 2; }
  if (o.aide) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); return 0; }
  if (!o.v7 || (!o.verifier && !o.sortie) || (!o.verifier && !o.essai && !o.base) || (o.essai && o.base)) { console.error('Arguments incomplets (voir --aide).'); return 2; }
  if (o.sortie && !o.verifier) {
    if (!/\.json$/.test(o.sortie)) { console.error('La sortie doit finir par .json.'); return 2; }
    if (dansUnDepot(o.sortie)) { console.error('Refus : la sortie est dans un dépôt. Le paquet est une donnée de la ferme, il n\'entre jamais dans le dépôt.'); return 2; }
    if ([o.base, o.v7, o.cas, o.retouches, o.reglages].some(f => f && path.resolve(f) === path.resolve(o.sortie))) { console.error('Refus : la sortie écraserait un fichier d\'entrée.'); return 2; }
    if (o.essai && !/ESSAI/.test(path.basename(o.sortie))) { console.error('Sans base, le nom du fichier doit contenir ESSAI.'); return 2; }
  }
  const J = nouveauJournal();
  const v7 = lireJson(o.v7), reglages = o.reglages ? lireJson(o.reglages) : null;
  const noms = O6.listeNoms({noms: o.noms}, J);

  if (o.verifier) {
    const paquet = S6.paquet.completer(lireJson(o.verifier));
    if (/ESSAI/.test(paquet.version)) { console.log('ERREUR paquet d\'essai (sans base) : jamais pour la ferme.'); return 1; }
    if (paquet.source && paquet.source.base !== v7.base_paquet) J.erreurs.push(`Paquet fabriqué sur « ${paquet.source.base} » : la v7 est écrite sur « ${v7.base_paquet} ».`);
    const reel = !(estFaux(paquet.version) && estFaux(v7.base_paquet));
    const comptes = controlerTout(paquet, v7, {reel, noms, reglages, retouches: null}, J);
    if (o.rapport) {
      if (!/\.md$/.test(o.rapport) || dansUnDepot(o.rapport)) { console.error('Refus : le rapport est un fichier .md, hors de tout dépôt.'); return 2; }
      fs.writeFileSync(o.rapport, rapport(paquet, comptes, J, o.verifier));
    }
    console.log(JSON.stringify(comptes));
    J.avertissements.forEach(e => console.log('AVERTISSEMENT ' + e));
    J.erreurs.forEach(e => console.log('ERREUR ' + e));
    console.log(`${J.erreurs.length ? 'NON CONFORME' : 'CONFORME'} · ${J.identite.identiques} lignes sur ${J.identite.total} identiques à la v7 · ${J.erreurs.length} erreur(s)`);
    return J.erreurs.length ? 1 : 0;
  }

  let res;
  if (o.essai) res = assemblerSansBase(v7, o, J);
  else res = assembler({base: S6.paquet.completer(lireJson(o.base)), v7, cas: o.cas ? lireJson(o.cas) : null, retouches: o.retouches ? lireJson(o.retouches) : null}, o, J);
  /* ce qui est contrôlé est ce qui sera relu depuis le fichier */
  const texte = JSON.stringify(S6.paquet.compacter(res.paquet));
  const relu = S6.paquet.completer(JSON.parse(texte));
  if (o.essai) J.manques.push('Essai sans base : arbres incomplets, contrôles des arbres, du moteur et des comptes non faits.');
  const comptes = controlerTout(relu, v7, {reel: res.reel, noms, reglages, essai: o.essai, attendu: res.attendu, marques: J.marques, retouches: J.retouches || []}, J);
  const conforme = !J.erreurs.length;
  const refuse = o.sortie.replace(/\.json$/, '') + '.NON_CONFORME.json';
  const sortie = conforme ? o.sortie : refuse;
  fs.mkdirSync(path.dirname(path.resolve(sortie)), {recursive: true});
  fs.writeFileSync(sortie, texte);
  if (conforme && fs.existsSync(refuse)) fs.unlinkSync(refuse);
  if (!conforme && fs.existsSync(o.sortie)) J.avertissements.push(`Un ancien paquet est resté sous ${o.sortie} : il ne vient pas de cet essai.`);
  const ctrl = path.join(path.dirname(path.resolve(o.sortie)), 'controle_paquet_v7.md');
  fs.writeFileSync(ctrl, rapport(relu, comptes, J, sortie));
  console.log(`${conforme ? 'CONFORME' : 'NON CONFORME'} · ${relu.version} · ${J.identite.identiques} lignes sur ${J.identite.total} identiques à la v7 · ${comptes.taille} octets · ` +
    `${J.erreurs.length} erreur(s), ${J.avertissements.length} avertissement(s), ${J.qk_retires.length} effet(s) QK retiré(s)`);
  console.log('Paquet : ' + sortie + '\nContrôle : ' + ctrl);
  J.erreurs.slice(0, 40).forEach(e => console.log('ERREUR ' + e));
  return conforme ? 0 : 1;
}

module.exports = {principal, marquer, assembler, assemblerSansBase, controlerTout, deuxDelais, nomFait, dansUnDepot};
if (require.main === module) {
  try { process.exitCode = principal(process.argv.slice(2)); }
  catch (e) { console.error('Échec : ' + (e && e.stack || e)); process.exitCode = 2; }
}
