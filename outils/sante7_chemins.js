#!/usr/bin/env node
/* Santé – LA PREUVE : parcourt les chemins des arbres avec le vrai moteur et vérifie que chaque fin dit TRAITER, ATTENDRE ou APPELER.
     node outils/sante7_chemins.js --paquet <paquet.json> [--v7 <v7.json>] [--surcouche <s.json>] [--sortie <rapport.txt>]
   --v7 : assemblage simple base + v7 (pour la preuve seulement, pas pour la mise en ligne).
   Toutes les combinaisons de suites en attente sont trop nombreuses : on les REGROUPE. Une suite mise en attente est parcourue
   à part, comme un nouveau départ, puis oubliée par la branche en cours (le moteur ne la reprend qu'au bout d'une branche, et elle
   s'y joue de la même façon). Un « état » = (case, « une suite attend », écoute des flancs sautée, guérison vue), par catégorie
   d'animal, avec la pause et sans. Code 1 s'il reste un chemin fautif.
   Le paquet vient d'un dossier hors du dépôt ; le rapport aussi (il cite le texte des cases). */
'use strict';
const fs = require('fs'), path = require('path');
const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
['paquet.js', 'moteur.js', 'horizon.js', 'doses.js', 'controles.js', 'reponse.js', 'choix.js'].forEach(f => {
  const p = path.join(RACINE, 'sante6', f);
  if (fs.existsSync(p)) require(p);
});
const surcoucheOutil = require('./sante7_surcouche.js');
const M = S6.moteur, R = S6.reponse;
const CATEGORIES = ['vache', 'genisse', 'veau'], MAINTENANT = '2027-01-03T08:00:00';
const copie = o => JSON.parse(JSON.stringify(o));

function contexteDe(cat, pause, plus) {
  return Object.assign({animal: {categorie: cat, numero: '9801'}, utilisateur: {prenom: 'Essai', direction: false},
    reglages: {'sante.gestes.pause_fin': pause ? '2027-01-16' : '2000-01-01'}, maintenant: MAINTENANT, etat: {}}, plus || {});
}
function fauteDe(res) {
  if (!res || ['TRAITER', 'ATTENDRE', 'APPELER'].indexOf(res.reponse) < 0) return 'réponse absente';
  if (!String(res.raison || '').trim()) return 'raison vide';
  if (res.reponse === 'ATTENDRE' && !(res.revoir_h > 0)) return 'ATTENDRE sans date';
  return '';
}

/* → résultat du parcours (fonction pure sur le paquet : les essais l'appellent avec un arbre FAUX) */
function parcourir(P, opt) {
  opt = opt || {};
  const out = {etats: 0, fins: 0, reponses: {TRAITER: 0, ATTENDRE: 0, APPELER: 0}, fautes: [], defaut: {}, sansRegle: {}, cartes: {}, visitees: {}, horsEntree: []};
  const faute = (quoi, chemin, ctxNom) => { if (out.fautes.length < 200) out.fautes.push({quoi, contexte: ctxNom, chemin}); };
  const vus = new Set();

  /* une réponse qui mène à une case absente est ignorée par le moteur : l'impasse se voit ici */
  M.verifier(P).forEach(e => faute(e, [], 'arbres'));

  function juger(res, id, chemin, nom) {
    out.fins++;
    const f = fauteDe(res);
    if (f) return faute(f + ' à ' + id, chemin, nom);
    out.reponses[res.reponse]++;
    if (res.source === 'defaut') out.defaut[id] = 1;
  }

  function explorer(depart, cat, pause) {
    const ctx = contexteDe(cat, pause), nom = cat + (pause ? ', pause' : ', sans pause');
    const pile = [{s: depart, chemin: [], attend: false}];
    /* les suites en attente deviennent des départs à part */
    const detacher = (n, chemin) => {
      const a = n.reprises;
      n.reprises = [];
      a.forEach(id => { const x = copie(n); x.case = id; x.statut = 'en_cours'; pile.push({s: x, chemin: chemin.concat('[suite reprise]'), attend: false}); });
      return a.length > 0;
    };
    while (pile.length) {
      if (out.etats > (opt.max || 400000)) return faute('trop d\'états : parcours arrêté, rien n\'est prouvé', [], nom);
      let {s, chemin, attend} = pile.pop();
      let res = null;
      try {
        /* les cases en pause sont sautées dès l'arrivée, comme à l'écran */
        const sautees = {};
        for (;;) {
          out.visitees[s.case] = 1;
          const p = R.pause(P, s.case, ctx);
          if (!p) break;
          if (p.res) { res = p.res; break; }
          if (sautees[s.case]) throw new Error('les sauts de la pause tournent en rond');
          sautees[s.case] = 1;
          chemin.push(s.case + ' [pause]');
          M.sauter(P, s, p.vers, {src: 'pause', dit: p.dit, t: MAINTENANT});
        }
      } catch (e) { faute('erreur à ' + s.case + ' : ' + e.message, chemin, nom); continue; }
      const etapes = s.etapes.filter(e => !e.annule);
      const saut = etapes.some(e => e.src === 'pause' && ((P.reponses || {}).pause || {})[e.case] && P.reponses.pause[e.case].geste === 'flancs');
      const guerie = etapes.some(e => { const a = P.arbres[String(e.vers).split('/')[0]], c = a && a.cases[e.vers]; return c && c.t === 'fin' && /gu[ée]rie/i.test(c.texte); });
      attend = detacher(s, chemin) || attend;
      const cle = [cat, pause, s.mode, s.case, attend, saut, guerie].join('|');
      if (vus.has(cle)) continue;
      vus.add(cle);
      out.etats++;
      const id = s.case;
      if (res) { juger(res, id, chemin.concat(id), nom); continue; }
      let k, fin;
      try { k = M.courant(P, s, ctx); fin = k.fin; } catch (e) { faute('erreur à ' + id + ' : ' + e.message, chemin, nom); continue; }
      const mobiles = k.options.filter(o => o.action !== 'ouvrir');
      if (fin) {
        /* une « fin » avec une suite proposée n'est qu'un passage (renvoi à lire) : le diagnostic continue */
        if (!(fin.suite && mobiles.length)) juger(R.conclure(P, s, fin, ctx), id, chemin.concat(id), nom);
        (fin.cartes || []).forEach(c => { out.cartes[c] = out.cartes[c] || {}; out.cartes[c][cat] = chemin.concat(id); });
      }
      if (!fin && !mobiles.length && !attend) juger(R.conclure(P, s, null, ctx), id, chemin.concat(id), nom);
      const suivre = (etiquette, fait) => {
        const n = copie(s);
        try { fait(n); pile.push({s: n, chemin: chemin.concat(id + etiquette), attend: detacher(n, chemin.concat(id + etiquette)) || attend}); } catch (e) { faute('erreur à ' + id + etiquette + ' : ' + e.message, chemin, nom); }
      };
      mobiles.forEach(o => suivre(o.r ? ' « ' + o.r + ' »' : '', n => {
        if (o.action === 'repondre') M.repondre(P, n, {r: o.r, t: MAINTENANT});
        else M.choisir(P, n, o.vers, {t: MAINTENANT});
      }));
      const c = k.case;
      if (c.t === 'question' || (c.mesures || []).length) {
        const ns = R.neSaitPas(P, id, ctx);
        const ecrite = ((P.reponses || {}).ne_sait_pas || {})[id] || (c.sorties || []).some(x => /je ne sais pas/i.test(x.r));
        if (!ecrite) out.sansRegle[id] = ns.res ? ns.res.reponse : 'vers ' + ns.vers;
        if (ns.vers) suivre(' [ne sait pas]', n => M.sauter(P, n, ns.vers, {src: 'ne_sait_pas', t: MAINTENANT}));
        else juger(ns.res, id, chemin.concat(id + ' [ne sait pas]'), nom);
      }
    }
  }

  const demarrer = (o, cat, pause) => M.demarrer(P, Object.assign({animal: {numero: '9801', categorie: cat}, prerempli: 'confirmer',
    utilisateur: {prenom: 'Essai'}, reglages: contexteDe(cat, pause).reglages, maintenant: MAINTENANT}, o));
  const entree = (S6.C && S6.C.ARBRE_ENTREE) || 'A-0';
  CATEGORIES.forEach(cat => [true, false].forEach(pause => {
    if (P.arbres[entree]) explorer(demarrer({mode: 'A'}, cat, pause), cat, pause);
    Object.keys(P.arbres).filter(a => P.arbres[a].type === 'T').forEach(a => explorer(demarrer({mode: 'T', arbre: a}, cat, pause), cat, pause));
  }));
  /* cases qu'aucun chemin d'entrée n'atteint (ouvertes par les hypothèses, ou sautées par la pause) : parcourues aussi */
  Object.keys(P.arbres).forEach(a => Object.keys(P.arbres[a].cases).forEach(id => {
    if (out.visitees[id]) return;
    out.horsEntree.push(id);
    CATEGORIES.forEach(cat => [true, false].forEach(pause => {
      const s = demarrer(P.arbres[a].type === 'T' ? {mode: 'T', arbre: a} : {mode: 'A'}, cat, pause);
      s.case = id; s.depart = id; s.pile = [a]; s.etapes = []; s.reprises = [];
      explorer(s, cat, pause);
    }));
  }));
  return out;
}

/* chaque carte atteinte, essayée dans les cas difficiles, pour un salarié */
function cartes(P, atteintes) {
  const out = {essais: 0, reponses: {TRAITER: 0, ATTENDRE: 0, APPELER: 0}, fautes: [], parCarte: {}, choix: !!S6.choix};
  Object.keys(atteintes).sort().forEach(code => Object.keys(atteintes[code]).forEach(cat => {
    const carte = (P.cartes || {})[code];
    const base = () => contexteDe(cat, true, {animal: {categorie: cat, numero: '9801', poids_kg: cat === 'veau' ? 80 : cat === 'genisse' ? 350 : 500, gestante: false},
      etat: {deshydrate: false, choc: false, antibiotique_prevu: true, bhb: 1.5, debout_avale: true}});
    const dejaTout = ((carte && carte.lignes) || []).filter(l => l.produit).map(l => ({produit: l.produit, date: MAINTENANT.slice(0, 10), heure: '07:00'}));
    const variantes = {
      normale: base(),
      pleine: Object.assign(base(), {animal: Object.assign(base().animal, {gestante: true, gestation_j: 200})}),
      'à réformer': Object.assign(base(), {reforme: true}),
      couchée: Object.assign(base(), {etat: Object.assign(base().etat, {couchee: true})}),
      'sans poids': Object.assign(base(), {animal: Object.assign(base().animal, {poids_kg: null})}),
      'déjà soignée': Object.assign(base(), {donnes: dejaTout})
    };
    Object.keys(variantes).forEach(v => {
      const ctx = variantes[v];
      let res, detail = '';
      try {
        let pr = null, verdict = null;
        if (carte && S6.doses) {
          pr = S6.doses.prescrire(P, code, ctx, {debut: MAINTENANT, quartiers: ['ARD'], onglons: 1});
          try { verdict = S6.controles.evaluer(P, pr, ctx); } catch (e) { verdict = null; detail = ' (contrôles : ' + e.message + ')'; }
        }
        res = R.conclureCarte(P, code, {pr, verdict, contexte: ctx});
      } catch (e) { out.fautes.push(code + ' ' + cat + ' ' + v + ' : erreur ' + e.message); return; }
      out.essais++;
      let f = fauteDe(res);
      if (!f && (v === 'à réformer' || v === 'couchée' || (v === 'déjà soignée' && dejaTout.length)) && res.reponse === 'TRAITER') f = 'TRAITER alors qu\'il faut appeler';
      if (f) out.fautes.push(code + ' ' + cat + ' ' + v + ' : ' + f + detail);
      else out.reponses[res.reponse]++;
      (out.parCarte[code + ' ' + cat] = out.parCarte[code + ' ' + cat] || []).push(v + ' → ' + (res ? res.reponse : '?'));
    });
  }));
  return out;
}

function rapport(P, r, c, secondes) {
  const L = ['Paquet ' + P.version + (P.reponses ? ', surcouche ' + P.reponses.version : ', sans surcouche'),
    Object.keys(P.arbres).length + ' arbres ; ' + r.etats + ' états parcourus ; ' + r.fins + ' fins jugées (' + secondes + ' s)',
    'TRAITER ' + r.reponses.TRAITER + ' ; ATTENDRE ' + r.reponses.ATTENDRE + ' ; APPELER ' + r.reponses.APPELER,
    'Regroupement : les suites en attente sont parcourues à part (toutes leurs combinaisons ne sont PAS jouées une à une). État = catégorie, pause, case, « une suite attend », flancs sautés, guérison vue.',
    'Dans les chemins d\'arbre, les cartes sont jugées sans les faits de l\'animal (poids, gestation…) ; les cas difficiles sont essayés plus bas.',
    'Chemins fautifs : ' + r.fautes.length];
  r.fautes.forEach(f => L.push('- ' + f.quoi + ' [' + f.contexte + ']\n    ' + f.chemin.join(' > ')));
  L.push('', 'Cases jamais atteintes depuis une entrée, parcourues à part : ' + (r.horsEntree.join(', ') || 'aucune'));
  L.push('Fins par défaut (APPELER faute de consigne écrite) : ' + (Object.keys(r.defaut).sort().join(', ') || 'aucune'));
  const arbres = {};
  Object.keys(r.sansRegle).sort().forEach(id => { const a = id.split('/')[0]; (arbres[a] = arbres[a] || []).push(id.split('/')[1] + '=' + r.sansRegle[id]); });
  L.push('', '« Je ne sais pas » sans règle écrite (règle par défaut appliquée), arbre par arbre : ' + Object.keys(r.sansRegle).length + ' cases');
  Object.keys(arbres).forEach(a => L.push('  ' + a + ' : ' + arbres[a].join(', ')));
  L.push('', 'CARTES atteintes : ' + Object.keys(r.cartes).length + ' ; ' + c.essais + ' essais pour un salarié : TRAITER ' + c.reponses.TRAITER +
    ', ATTENDRE ' + c.reponses.ATTENDRE + ', APPELER ' + c.reponses.APPELER + ' ; fautes : ' + c.fautes.length);
  if (!c.choix) L.push('CHOIX DU PRODUIT (dont « produit à zéro ») : SAUTÉE, S6.choix pas encore fusionné. À relancer après.');
  c.fautes.forEach(f => L.push('- ' + f));
  Object.keys(c.parCarte).sort().forEach(k => L.push('  ' + k + ' : ' + c.parCarte[k].join(' ; ')));
  return L.join('\n') + '\n';
}

function charger(o) {
  const lire = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  let P = lire(o.paquet);
  P = o.v7 ? surcoucheOutil.assembler(P, lire(o.v7)) : S6.paquet.completer(P);
  if (o.surcouche) P = surcoucheOutil.appliquer(P, lire(o.surcouche)).paquet;
  return S6.paquet.preparer(P, o.reglages ? lire(o.reglages) : {});
}

module.exports = {parcourir, cartes, rapport, charger};
if (require.main === module) {
  const o = {};
  for (let i = 2; i < process.argv.length; i += 2) o[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  if (!o.paquet) { console.error('usage : node outils/sante7_chemins.js --paquet X [--v7 V] [--surcouche Y] [--sortie rapport.txt]'); process.exit(2); }
  try {
    const t = Date.now(), P = charger(o), r = parcourir(P), c = cartes(P, r.cartes);
    const texte = rapport(P, r, c, Math.round((Date.now() - t) / 100) / 10);
    if (o.sortie) { surcoucheOutil.horsDepot(o.sortie); fs.writeFileSync(o.sortie, texte); }
    console.log(texte.split('\nCases jamais')[0]);
    console.log('Cartes : ' + c.essais + ' essais, ' + c.fautes.length + ' faute(s).' + (c.choix ? '' : ' Choix du produit : SAUTÉE.'));
    process.exit(r.fautes.length || c.fautes.length ? 1 : 0);
  } catch (e) { console.error('REFUSÉ : ' + e.message); process.exit(1); }
}
