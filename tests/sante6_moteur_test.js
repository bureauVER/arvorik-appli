/* v0.6.0 – Test du lot 1 : moteur d'arbre (sante6/moteur.js) et Horizon (sante6/horizon.js).
   1. Données inventées « FAUX » (tests/donnees/sante6_paquet_FAUX.json + un arbre de forme FAUX ajouté ici) : tous les types de
      case, question à 3 sorties, deux suites, renvoi multiple, renvoi vers une fiche T, retour arrière exact, reprise après
      sérialisation, trace sans trou, le robot qui répond (décision G1 de Kevin du 20/12 et ses exceptions), la piste, la vitesse.
   2. Vraies données : ARVORIK_V6_DIR=/home/claude/travail_v6 (hors dépôt) : 80 arbres, 863 cases, verifier sans erreur, chaque
      case atteignable, les 10 chemins de donnees/cas_attendus.json, la table donnees/preremplissage.json (seuils écrits), la vitesse.
      Sans cette variable, cette partie est SAUTÉE proprement. Aucune donnée de la ferme dans ce fichier.
   Usage : node tests/sante6_moteur_test.js            ARVORIK_V6_DIR=/home/claude/travail_v6 node tests/sante6_moteur_test.js */
'use strict';
const fs = require('fs'), path = require('path');
const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
require(path.join(RACINE, 'sante6', 'moteur.js'));
require(path.join(RACINE, 'sante6', 'horizon.js'));
const M = S6.moteur, H = S6.horizon;
let nOk = 0, nKo = 0, nSaut = 0;
const echecs = [];
function ok(c, m, d) { if (c) nOk++; else { nKo++; echecs.push(m + (d ? ' → ' + d : '')); } console.log((c ? 'OK   ' : 'ECHEC ') + m + (!c && d ? ' → ' + d : '')); return !!c; }
function essai(m, f) { try { return f(); } catch (e) { ok(false, m, 'exception : ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)); return undefined; } }
function jette(f) { try { f(); return null; } catch (e) { return e.message || String(e); } }
const copie = o => JSON.parse(JSON.stringify(o));
const T0 = '2026-12-20T08:00:00+01:00';
const heure = (min, base) => new Date(new Date(base || T0).getTime() + min * 60000).toISOString();
/* générateur pseudo-aléatoire fixe (mêmes parcours à chaque lancement) */
function alea(graine) { let a = graine >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/* l'état visible d'une session (ce que le retour arrière doit remettre à l'identique) */
const etat = s => JSON.stringify({case: s.case, pile: s.pile, reprises: s.reprises || [], cartes: s.cartes, mesures: s.mesures, statut: s.statut, fiches_T: s.fiches_T || []});
const ecran = (P, s) => { const c = M.courant(P, s); return JSON.stringify({c: c.case.id, a: c.arbre.id, o: c.options.map(o => [o.genre, o.r, o.vers, o.cas, o.action]), p: c.propose, f: c.fin, r: c.peutRevenir, n: c.profondeur, i: c.indice}); };
/* aucune case sautée sans trace : chaque étape part de la case où la précédente est arrivée */
function traceContinue(s) {
  const e = s.etapes.filter(x => !x.annule);
  let ici = s.depart;
  for (let i = 0; i < e.length; i++) { if (e[i].case !== ici) return 'étape ' + i + ' part de ' + e[i].case + ' au lieu de ' + ici; ici = e[i].vers; }
  return ici === s.case ? null : 'la dernière étape arrive à ' + ici + ', la session est à ' + s.case;
}
/* un pas au hasard parmi les options qui avancent ; rend la session (copie) ou null s'il n'y a rien à faire */
function pasAuHasard(P, s, r, t) {
  const c = M.courant(P, s), mob = c.options.filter(o => o.action !== 'ouvrir');
  if (!mob.length) return null;
  const o = mob[Math.floor(r() * mob.length)];
  const v = (c.case.mesures || []).length ? {} : undefined;
  if (v) (c.case.mesures || []).forEach(k => { const d = S6.C.MESURES[k]; v[k] = Math.round((d.min + (d.max - d.min) * (0.6 + 0.1 * r())) * 10) / 10; });
  if (o.genre === 'reponse') return M.repondre(P, s, {r: o.r, src: 'salarie', v, t});
  if (r() < 0.5 && o.genre === 'suite' && M._plan(P, s).suites[0] === o) return M.repondre(P, s, {r: '', src: 'auto', v, t});
  return M.choisir(P, s, o.vers, {src: 'salarie', t});
}

/* =====================================================================================================================
   1. DONNÉES INVENTÉES (FAUX)
   ===================================================================================================================== */
const FAUX = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees', 'sante6_paquet_FAUX.json'), 'utf8'));
const cs = (id, t, texte, x) => Object.assign({id, n: /\/S\d+$/.test(id) ? null : String(Number(id.split('/')[1])), t, texte, sorties: [], cartes: [], arbres: [], cases_cibles: [], appel: null, urgent: false, photo: false, photos: []}, x || {});
function paquetForme() {
  const P = copie(FAUX);
  /* A-3.2/S2 devient un renvoi à deux arbres (choix) ; A-9.9 et A-9.8 : arbres de forme FAUX */
  P.arbres['A-3.2'].cases['A-3.2/S2'].arbres = ['A-0.1', 'A-9.9'];
  const a99 = {id: 'A-9.9', type: 'A', titre: 'FAUX · cas de forme', pour: 'FAUX', quand: 'FAUX', encadre: '', depart: 'A-9.9/01', cases: {}};
  [cs('A-9.9/01', 'action', 'FAUX : soigner selon la carte.', {sorties: [{r: '', vers: 'A-9.9/S1'}, {r: '', vers: 'A-9.9/02'}]}),
    cs('A-9.9/S1', 'protocole', 'FAUX : carte du malade', {cartes: ['X-01']}),
    cs('A-9.9/02', 'observation', 'FAUX : ponction.', {sorties: [{r: 'Sang', vers: 'A-9.9/03'}, {r: 'Pus', vers: 'A-9.9/04'}]}),
    cs('A-9.9/03', 'urgence', 'FAUX : appeler Kevin ou Xavier ; s\'ils sont absents, demander conseil au vétérinaire par téléphone.', {appel: 'formule', sorties: [{r: '', vers: 'A-9.9/S2'}, {r: 'Puis', vers: 'A-9.9/05'}]}),
    cs('A-9.9/S2', 'renvoi', 'FAUX : suivre en même temps A-9.8', {arbres: ['A-9.8'], sorties: [{r: '', vers: 'A-9.9/06'}]}),
    cs('A-9.9/04', 'fin', 'FAUX : noter.', {sorties: [{r: 'Si elle boite', vers: 'A-9.9/05'}]}),
    cs('A-9.9/05', 'question', 'FAUX : plusieurs vaches ?', {sorties: [{r: 'Oui', vers: 'A-9.9/S3'}, {r: 'Non', vers: 'A-9.9/06'}]}),
    cs('A-9.9/S3', 'renvoi', 'FAUX : flambée', {arbres: ['T-7.1']}),
    cs('A-9.9/06', 'action', 'FAUX : surveiller.', {sorties: [{r: '', vers: 'A-9.9/S4'}]}),
    cs('A-9.9/S4', 'protocole', 'FAUX : cétose', {cartes: ['X-03']})].forEach(c => { a99.cases[c.id] = c; });
  const a98 = {id: 'A-9.8', type: 'A', titre: 'FAUX · branche', pour: 'FAUX', quand: 'FAUX', encadre: '', depart: 'A-9.8/01', cases: {}};
  [cs('A-9.8/01', 'question', 'FAUX : pleine ?', {sorties: [{r: 'Oui', vers: 'A-9.8/S1'}, {r: 'Non', vers: 'A-9.8/02'}]}),
    cs('A-9.8/S1', 'protocole', 'FAUX : carte grave', {cartes: ['X-02']}),
    cs('A-9.8/02', 'action', 'FAUX : puis revenir.', {sorties: [{r: '', vers: 'A-9.9'}]})].forEach(c => { a98.cases[c.id] = c; });
  P.arbres['A-9.9'] = a99; P.arbres['A-9.8'] = a98;
  /* fiche T qui passe par un arbre A et revient (mode T) */
  P.arbres['T-7.1'].cases['T-7.1/03'] = cs('T-7.1/03', 'renvoi', 'FAUX : vache par vache', {arbres: ['A-9.8'], sorties: [{r: '', vers: 'T-7.1/04'}]});
  P.arbres['T-7.1'].cases['T-7.1/04'] = cs('T-7.1/04', 'fin', 'FAUX : pas de flambée.');
  /* table de pré-remplissage FAUX, mêmes formes que la vraie (lot 1) */
  P.preremplissage = {
    'A-0/02': {usage: 'jamais', texte_case: 'FAUX'},
    'A-0/05': {cas: [{si: {fait: 'animal.categorie', op: '=', valeur: 'veau'}, r: 'Génisse ou veau', dit: "c'est un veau"},
      {si: {fait: 'animal.categorie', op: '=', valeur: 'vache'}, r: 'Vache', dit: "c'est une vache", confirmer: true}], origine: 'horizon', genre: 'categorie', texte_case: 'FAUX'},
    'A-0.1/02': {usage: 'piste', si: {fait: 'animal.quartier_alerte', op: 'connu'}, oui: 'Oui', dit: 'conductivité {animal.quartier_alerte} en alerte', texte_case: 'FAUX'},
    'A-0.1/03': {donnee: 'animal.jours_lactation', op: '<', valeur: 30, oui: 'Oui', non: 'Non', dit: 'vêlée il y a {v} jour{s}', origine: 'horizon', genre: 'calendrier', texte_case: 'FAUX'},
    'A-3.2/02': {si: {fait: 'etat.bhb', op: '>=', valeur: 1.2}, oui: 'Oui', non: 'Non', dit: 'BHB mesuré : {v}', origine: 'mesure', genre: 'mesure', texte_case: 'FAUX'},
    'A-9.8/01': {cas: [{si: {fait: 'animal.gestante', op: 'vrai'}, r: 'Oui', dit: 'pleine'}, {si: {fait: 'animal.inseminee', op: 'vrai'}, r: 'Oui', dit: 'inséminée : pleine possible'},
      {si: [{fait: 'animal.gestante', op: 'faux'}, {fait: 'animal.inseminee', op: 'faux'}], r: 'Non', dit: 'ni pleine ni inséminée'}], robot_seul: ['Oui'], securite: true, origine: 'horizon', genre: 'etat', texte_case: 'FAUX'},
    'A-9.9/05': {si: {fait: 'animal.lot', op: '=', valeur: 'FAUX-lot'}, oui: 'Oui', non: 'Non', dit: 'lot {v}', origine: 'horizon', genre: 'etat', texte_case: 'FAUX'}
  };
  return P;
}
const PX = paquetForme();
const VACHE = {numero: '9901', categorie: 'vache', lactation: 2, jours_lactation: 12, gestante: false, gestation_j: 0, donnees_le: heure(-120)};

console.log('--- 1. contrat et intégrité (FAUX)');
['demarrer', 'courant', 'repondre', 'choisir', 'revenir', 'fin', 'verifier'].forEach(f => ok(typeof M[f] === 'function', 'S6.moteur.' + f + ' existe'));
['animal', 'propose', 'piste'].forEach(f => ok(typeof H[f] === 'function', 'S6.horizon.' + f + ' existe'));
ok(M.verifier(FAUX).length === 0, 'verifier : paquet FAUX sans erreur', M.verifier(FAUX).join(' ; '));
ok(M.verifier(PX).length === 0, 'verifier : paquet de forme FAUX sans erreur', M.verifier(PX).join(' ; '));
essai('verifier repère les défauts', () => {
  const casse = (f) => { const P = paquetForme(); f(P); return M.verifier(P).join(' | '); };
  ok(/inexistante/.test(casse(P => { P.arbres['A-9.9'].cases['A-9.9/06'].sorties[0].vers = 'A-9.9/99'; })), 'verifier : sortie vers une case absente');
  ok(/inexistant/.test(casse(P => { P.arbres['A-9.9'].cases['A-9.9/S3'].arbres = ['T-99']; })), 'verifier : renvoi vers un arbre absent');
  ok(/impasse/.test(casse(P => { P.arbres['A-9.9'].cases['A-9.9/06'].sorties = []; })), 'verifier : impasse (action sans suite)');
  ok(/inatteignable/.test(casse(P => { P.arbres['A-9.9'].cases['A-9.9/07'] = cs('A-9.9/07', 'fin', 'FAUX : seule'); })), 'verifier : case inatteignable');
  ok(/boucle sans issue/.test(casse(P => { const a = P.arbres['A-9.8']; a.cases['A-9.8/02'].sorties = [{r: '', vers: 'A-9.8/03'}]; a.cases['A-9.8/03'] = cs('A-9.8/03', 'action', 'FAUX', {sorties: [{r: '', vers: 'A-9.8/02'}]}); })), 'verifier : boucle sans issue');
  ok(/carte X-99 inexistante/.test(casse(P => { P.arbres['A-9.9'].cases['A-9.9/S4'].cartes = ['X-99']; })), 'verifier : carte absente');
  ok(/moins de 2 réponses/.test(casse(P => { P.arbres['A-9.9'].cases['A-9.9/05'].sorties.pop(); })), 'verifier : question à une seule réponse');
  ok(/absente des sorties/.test(casse(P => { P.preremplissage['A-0.1/03'].oui = 'Peut-être'; })), 'verifier : pré-remplissage avec une réponse qui n\'existe pas');
  ok(/hors contrat/.test(casse(P => { P.preremplissage['A-0.1/03'].donnee = 'vache.jours'; })), 'verifier : pré-remplissage avec un fait hors contrat');
});

console.log('--- 2. démarrer, A-0 d\'abord, formes');
let s = M.demarrer(PX, {arbre: 'A-0', mode: 'A', animal: {numero: '9901', categorie: 'vache'}, maintenant: T0});
ok(/^d_/.test(s.id) && s.v === 1 && s.paquet === PX.version && s.debut === T0 && s.maj === T0 && s.mode === 'A', 'session : id, v, paquet, debut, maj, mode');
ok(JSON.stringify(s.animal) === JSON.stringify({numero: '9901', categorie: 'vache'}) && JSON.stringify(s.pile) === '["A-0"]' && s.case === 'A-0/01', 'session : animal, pile, case de départ A-0/01');
ok(Array.isArray(s.etapes) && !s.etapes.length && JSON.stringify(s.mesures) === '{}' && Array.isArray(s.cartes) && s.statut === 'en_cours', 'session : etapes, mesures, cartes, statut');
let c = M.courant(PX, s);
ok(c.arbre.id === 'A-0' && c.case.id === 'A-0/01' && c.propose === null && c.peutRevenir === false && c.profondeur === 0, 'courant : {arbre, case, propose, peutRevenir, profondeur}');
ok(/A-0/.test(jette(() => M.demarrer(PX, {arbre: 'A-0.1', mode: 'A'})) || ''), 'mode A : refuse de commencer ailleurs qu\'en A-0 (urgence d\'abord)');
ok(!!jette(() => M.demarrer(PX, {arbre: 'A-0.1', mode: 'T'})), 'mode T : refuse un arbre qui n\'est pas une fiche T');
ok(!!jette(() => M.demarrer(PX, {arbre: 'T-99', mode: 'T'})), 'arbre inconnu : refusé');
ok(M.demarrer(PX, {animal: VACHE, maintenant: T0}).case === 'A-0/01', 'sans arbre ni mode : diagnostic individuel en A-0');
const sT = M.demarrer(PX, {arbre: 'T-1', mode: 'T', maintenant: T0, alerte: 'T-1/d1|2026-12-20'});
ok(sT.mode === 'T' && sT.case === 'T-1/01' && sT.animal === null && sT.alerte === 'T-1/d1|2026-12-20', 'mode T : départ de la fiche, alerte gardée');
/* ordre de la mission : urgence, puis plusieurs animaux, puis quel animal */
s = M.repondre(PX, s, {r: '', src: 'auto', t: heure(1)});
c = M.courant(PX, s);
ok(c.case.id === 'A-0/02' && /urgence/i.test(c.case.texte) && c.propose === null, 'A-0 : 1re question = urgence, jamais proposée');
ok(!!jette(() => M.repondre(PX, s, {r: ''})), 'question : « Continuer » sans réponse refusé');
ok(/inconnue/.test(jette(() => M.repondre(PX, s, {r: 'Peut-être'})) || ''), 'question : réponse inconnue refusée (la session ne change pas)');
ok(s.etapes.length === 1 && s.case === 'A-0/02', 'après un refus, la session est intacte');
s = M.repondre(PX, s, {r: 'non', src: 'salarie', t: heure(2)});
ok(s.case === 'A-0/04' && /plusieurs/i.test(M.courant(PX, s).case.texte), 'A-0 : 2e question = plusieurs animaux (réponse sans tenir compte des majuscules)');
s = M.repondre(PX, s, {r: 'Non', src: 'salarie', t: heure(3)});
c = M.courant(PX, s);
ok(c.case.id === 'A-0/05' && c.options.filter(o => o.genre === 'reponse').length === 3, 'A-0 : 3e question = quel animal, 3 réponses');
ok(c.propose && c.propose.r === 'Vache' && /vache/.test(c.propose.dit), '« Quel animal ? » pré-rempli par la catégorie');
ok(JSON.stringify(s.etapes[1]) === JSON.stringify({case: 'A-0/02', r: 'Non', src: 'salarie', v: null, t: heure(2), vers: 'A-0/04'}), 'trace : {case, r, src, v, t} + vers, réponse avec le libellé exact de la sortie');

console.log('--- 3. types de case (FAUX)');
/* plusieurs animaux → fiche T : en mode A, la fiche s'ouvre à part, la session de l'animal reste (« Et chaque animal malade : case 5 ») */
let s2 = M.demarrer(PX, {animal: VACHE, maintenant: T0});
s2 = M.repondre(PX, s2, {r: '', t: heure(1)}); s2 = M.repondre(PX, s2, {r: 'Non', t: heure(2)}); s2 = M.repondre(PX, s2, {r: 'Oui', t: heure(3)});
let f = M.fin(PX, s2); c = M.courant(PX, s2);
ok(f && f.type === 'renvoi_T' && JSON.stringify(f.arbres) === '["T-1"]' && f.suite === true && f.case === 'A-0/S2', 'renvoi vers une fiche T en mode A : fin.type = renvoi_T, la suite reste');
ok(c.options.some(o => o.action === 'ouvrir' && o.arbre === 'T-1') && c.options.some(o => o.vers === 'A-0/05' && o.ecrit && /chaque animal/i.test(o.r)), 'options : « ouvrir T-1 » + « Et chaque animal malade » (case 5 écrite dans le texte)');
s2 = M.choisir(PX, s2, 'T-1', {t: heure(4)});
ok(s2.case === 'A-0/S2' && JSON.stringify(s2.fiches_T) === '["T-1"]' && s2.etapes[s2.etapes.length - 1].ouvre === 'T-1', 'choisir la fiche T : noté dans la trace, l\'animal reste sur sa case');
s2 = M.repondre(PX, s2, {r: '', t: heure(5)});
ok(s2.case === 'A-0/05', '« Continuer » : chaque animal malade → case 5');
/* urgence avec une suite ; renvoi multiple (choix) */
let s3 = M.demarrer(PX, {animal: VACHE, maintenant: T0});
s3 = M.repondre(PX, s3, {r: '', t: heure(1)}); s3 = M.repondre(PX, s3, {r: 'Oui', t: heure(2)});
f = M.fin(PX, s3);
ok(f && f.type === 'appel' && f.appel === 'formule' && f.suite === true, 'urgence avec une suite : type appel, formule, suite');
s3 = M.repondre(PX, s3, {r: 'Puis', t: heure(3)});
c = M.courant(PX, s3);
ok(s3.case === 'A-0/S1' && c.options.filter(o => o.genre === 'renvoi').length === 2 && M.fin(PX, s3) === null, 'renvoi à 2 cibles : 2 options, pas une fin');
ok(!!jette(() => M.repondre(PX, s3, {r: ''})), 'renvoi à plusieurs cibles : « Continuer » refusé, il faut choisir');
s3 = M.choisir(PX, s3, 'A-0.2', {t: heure(4)});
ok(s3.case === 'A-0.2/01' && JSON.stringify(s3.pile) === '["A-0","A-0.2"]', 'choisir un arbre : sa case de départ, pile des arbres');
s3 = M.repondre(PX, s3, {r: '', t: heure(5)});
f = M.fin(PX, s3);
ok(f.type === 'carte' && JSON.stringify(f.cartes) === '["X-02"]' && f.suite === false && s3.statut === 'fini' && JSON.stringify(s3.cartes) === '["X-02"]', 'carte sans suite : fin carte, session finie, carte gardée');
ok(!!jette(() => M.repondre(PX, s3, {r: ''})), 'au bout : « Continuer » refusé (rien après)');
/* deux réponses qui mènent à la même case (« Grade 1 » et « Grade 2 » → A-1.1/S1) : toutes proposées (bug signalé par le lot 6) */
essai('réponses vers la même case', () => {
  let x = M.demarrer(FAUX, {animal: {numero: '9902', categorie: 'vache'}, maintenant: T0, prerempli: 'confirmer'});
  [['', 1], ['Non', 2], ['Non', 3], ['Vache', 4]].forEach(([r, m]) => { x = M.repondre(FAUX, x, {r, t: heure(m)}); });
  x = M.choisir(FAUX, x, 'A-0.1', {t: heure(5)});
  x = M.repondre(FAUX, x, {r: '', v: {temperature_rectale: 39.6, temperature_vaginale: 39.7}, t: heure(6)});
  x = M.choisir(FAUX, M.repondre(FAUX, x, {r: 'Oui', t: heure(7)}), 'A-1.1', {t: heure(8)});
  const rs = M.courant(FAUX, x).options.filter(o => o.genre === 'reponse').map(o => o.r + '>' + o.cas).join(', ');
  ok(x.case === 'A-1.1/01' && rs === 'Grade 1>A-1.1/S1, Grade 2>A-1.1/S1, Grade 3>A-1.1/02', 'deux réponses vers la même case : les 3 grades sont proposés', rs);
  x = M.repondre(FAUX, x, {r: 'Grade 2', t: heure(9)});
  const e = x.etapes[x.etapes.length - 1];
  ok(x.case === 'A-1.1/S1' && e.r === 'Grade 2' && e.vers === 'A-1.1/S1', 'répondre « Grade 2 » : accepté, la trace garde « Grade 2 »');
  M.revenir(FAUX, x, {t: heure(10)});
  ok(x.case === 'A-1.1/01' && M.courant(FAUX, x).derniere.r === 'Grade 2', 'retour : la réponse « Grade 2 » est gardée');
});
function toutesReponses(P) {
  const ix = M._index(P), pb = []; let n = 0;
  Object.keys(ix.cases).forEach(id => {
    const c2 = ix.cases[id], so = c2.sorties || [];
    if (new Set(so.map(x => x.vers)).size !== so.length) n++;
    if (c2.t !== 'question') return;
    const sx = {mode: P.arbres[ix.arbreDe[id]].type, reprises: [], case: id, depart: id, pile: [ix.arbreDe[id]], etapes: []};
    const rs = M._plan(P, sx).rep.map(o => o.r);
    if (rs.length !== so.length || so.some(x => rs.indexOf(x.r) < 0)) pb.push(id + ' : ' + rs.join('/') + ' au lieu de ' + so.map(x => x.r).join('/'));
  });
  return {n, pb};
}
const tr = toutesReponses(PX);
ok(tr.n >= 1 && tr.pb.length === 0, 'FAUX : chaque question propose toutes ses réponses (' + tr.n + ' case(s) dont deux sorties vont à la même cible)', tr.pb.join(' ; '));
/* chemin vers l'arbre de forme : vache → A-0.1 → fraîche vêlée → A-3.2 → renvoi à 2 arbres → A-9.9 */
function versForme() {
  let x = M.demarrer(PX, {animal: Object.assign({}, VACHE, {donnees_le: null}), maintenant: T0, prerempli: 'confirmer'});
  [['', 1], ['Non', 2], ['Non', 3], ['Vache', 4]].forEach(([r, m]) => { x = M.repondre(PX, x, {r, t: heure(m)}); });
  x = M.choisir(PX, x, 'A-0.1', {t: heure(5)});
  x = M.repondre(PX, x, {r: '', v: {temperature_rectale: 38.9, temperature_vaginale: '39,0'}, t: heure(6)});
  x = M.repondre(PX, x, {r: 'Non', t: heure(7)}); x = M.repondre(PX, x, {r: 'Oui', t: heure(8)});
  x = M.choisir(PX, x, 'A-3.2', {t: heure(9)});
  x = M.repondre(PX, x, {r: '', v: {bhb: 0.8}, t: heure(10)});
  x = M.repondre(PX, x, {r: 'Non', t: heure(11)});
  return M.choisir(PX, x, 'A-9.9', {t: heure(12)});
}
let s4 = versForme();
ok(s4.case === 'A-9.9/01' && s4.mesures.temperature_rectale === 38.9 && s4.mesures.temperature_vaginale === 39 && s4.mesures.bhb === 0.8, 'mesures : températures et BHB gardés (virgule acceptée)');
ok(s4.etapes.filter(e => e.case === 'A-0.1/01')[0].src === 'mesure', 'mesures : src « mesure » dans la trace');
/* deux suites : la carte (feuille) se montre sur la case, « Continuer » suit l'autre */
f = M.fin(PX, s4);
ok(f && f.type === 'carte' && JSON.stringify(f.cartes) === '["X-01"]' && JSON.stringify(f.feuilles) === '["A-9.9/S1"]' && f.suite === true, 'deux suites : la carte de la feuille est montrée sur la case');
ok(s4.cartes.indexOf('X-01') >= 0, 'deux suites : la carte montrée est gardée dans session.cartes');
s4 = M.repondre(PX, s4, {r: '', t: heure(13)});
ok(s4.case === 'A-9.9/02' && JSON.stringify(s4.etapes[s4.etapes.length - 1].vus) === '["A-9.9/S1"]', '« Continuer » suit l\'autre suite ; la trace note la carte vue');
/* observation à 2 sorties nommées = réponses */
c = M.courant(PX, s4);
ok(c.options.map(o => o.genre + ':' + o.r).join(',') === 'reponse:Sang,reponse:Pus', 'observation à 2 sorties nommées : deux réponses');
const s4b = M.repondre(PX, copie(s4), {r: 'Pus', t: heure(14)});
f = M.fin(PX, s4b);
ok(s4b.case === 'A-9.9/04' && f.type === 'fin' && f.suite === true && M.courant(PX, s4b).options[0].r === 'Si elle boite', 'fin avec une suite nommée (« Si elle boite ») : fin + suite');
s4 = M.repondre(PX, s4, {r: 'Sang', t: heure(14)});
/* urgence à deux suites non feuilles : renvoi d'abord, l'autre attend */
c = M.courant(PX, s4);
ok(c.options[0].vers === 'A-9.9/S2' && c.options[1].vers === 'A-9.9/05', 'deux suites : le renvoi est proposé en premier');
s4 = M.repondre(PX, s4, {r: '', t: heure(15)});
ok(s4.case === 'A-9.9/S2' && JSON.stringify(s4.reprises) === '["A-9.9/05"]', '« Continuer » : renvoi d\'abord, l\'autre suite est mise en attente');
/* renvoi mixte : choisir l'arbre met la suite du renvoi en attente */
s4 = M.choisir(PX, s4, 'A-9.8', {t: heure(16)});
ok(s4.case === 'A-9.8/01' && JSON.stringify(s4.reprises) === '["A-9.9/05","A-9.9/06"]', 'renvoi mixte : on suit l\'arbre, la suite du renvoi attend');
s4 = M.repondre(PX, s4, {r: 'Non', t: heure(17)});
c = M.courant(PX, s4);
ok(c.options.length === 1 && c.options[0].vers === 'A-9.9' && c.options[0].cas === 'A-9.9/06' && c.options[0].reprise, 'sortie vers un arbre entier avec une suite en attente : on y revient (pas son départ)');
s4 = M.repondre(PX, s4, {r: '', t: heure(18)});
ok(s4.case === 'A-9.9/06' && JSON.stringify(s4.reprises) === '["A-9.9/05"]', 'retour dans l\'arbre là où on l\'avait laissé');
s4 = M.repondre(PX, s4, {r: '', t: heure(19)});
f = M.fin(PX, s4);
ok(s4.case === 'A-9.9/S4' && f.type === 'carte' && f.suite === true && s4.statut === 'en_cours', 'au bout d\'une branche : la carte, et une suite en attente');
c = M.courant(PX, s4);
ok(c.options.length === 1 && c.options[0].genre === 'reprise' && c.options[0].vers === 'A-9.9/05', 'option « reprise » : la dernière suite en attente');
s4 = M.repondre(PX, s4, {r: '', t: heure(20)});
ok(s4.case === 'A-9.9/05' && s4.reprises.length === 0, '« Continuer » reprend la suite en attente');
s4 = M.repondre(PX, s4, {r: 'Oui', t: heure(21)});
f = M.fin(PX, s4);
ok(f.type === 'renvoi_T' && JSON.stringify(f.arbres) === '["T-7.1"]' && f.suite === false && s4.statut === 'fini', 'renvoi vers une fiche T sans suite : renvoi_T, diagnostic de l\'animal fini');
ok(JSON.stringify(s4.cartes) === '["X-01","X-03"]', 'cartes du diagnostic : celles montrées, dans l\'ordre');
ok(traceContinue(s4) === null, 'trace continue : aucune case sautée sans trace', traceContinue(s4));
/* mode T : la fiche passe par un arbre A et revient */
let s5 = M.demarrer(PX, {arbre: 'T-7.1', mode: 'T', maintenant: T0});
s5 = M.repondre(PX, s5, {r: 'Non', t: heure(1)});
s5 = M.choisir(PX, s5, 'A-9.8', {t: heure(2)});
s5 = M.repondre(PX, s5, {r: 'Oui', t: heure(3)});
f = M.fin(PX, s5);
ok(s5.case === 'A-9.8/S1' && f.type === 'carte' && f.suite === true, 'mode T : la fiche suit un arbre A, carte, suite en attente');
s5 = M.repondre(PX, s5, {r: '', t: heure(4)});
ok(s5.case === 'T-7.1/04' && M.fin(PX, s5).type === 'fin' && s5.statut === 'fini' && JSON.stringify(s5.pile) === '["T-7.1","A-9.8","T-7.1"]', 'mode T : retour dans la fiche, fin');

console.log('--- 4. retour arrière, trace, reprise après sérialisation (FAUX)');
let s6 = versForme();
const avant = etat(s6), ecranAvant = ecran(PX, s6), nEtapes = s6.etapes.length;
s6 = M.repondre(PX, s6, {r: '', t: heure(13)});
s6 = M.revenir(PX, s6, {t: heure(14)});
ok(etat(s6) === avant && ecran(PX, s6) === ecranAvant, 'retour arrière : même état et même écran qu\'avant la réponse');
ok(s6.etapes.length === nEtapes + 1 && s6.etapes[nEtapes].annule === true, 'retour arrière : l\'étape est gardée, marquée « annule » (rien n\'est effacé)');
ok(s6.dernieres && s6.dernieres['A-9.9/01'] && s6.dernieres['A-9.9/01'].r === '' && M.courant(PX, s6).derniere, 'retour arrière : la réponse donnée est gardée (session.dernieres)');
let sR = M.demarrer(PX, {animal: VACHE, maintenant: T0});
ok(M.revenir(PX, sR).etapes.length === 0, 'retour arrière au départ : rien ne bouge');
/* parcours au hasard : retour exact à chaque pas, recalcul = état pas à pas, sérialisation = même écran */
essai('parcours au hasard FAUX', () => {
  const r = alea(42); let pb = null, nPas = 0, nRet = 0, nSer = 0;
  for (let k = 0; k < 150 && !pb; k++) {
    let x = M.demarrer(PX, {animal: Object.assign({}, VACHE, {donnees_le: null}), maintenant: T0});
    const pile = [];
    for (let i = 0; i < 40 && !pb; i++) {
      const t = heure(i + 1);
      if (pile.length && r() < 0.25) { x = M.revenir(PX, x, {t}); const e = pile.pop(); nRet++; if (etat(x) !== e) pb = 'retour inexact à ' + x.case; continue; }
      pile.push(etat(x));
      const y = pasAuHasard(PX, x, r, t); if (!y) break; x = y; nPas++;
      const tr = traceContinue(x); if (tr) pb = tr;
      if (i % 5 === 0) { const z = M.recalculer(PX, copie(x)); if (etat(z) !== etat(x)) pb = 'recalcul différent à ' + x.case; }
      if (i % 7 === 0) { const z = JSON.parse(JSON.stringify(x)); nSer++; if (ecran(PX, z) !== ecran(PX, x)) pb = 'écran différent après sérialisation à ' + x.case; x = z; }
    }
  }
  ok(!pb && nPas > 500 && nRet > 100, 'parcours au hasard (FAUX) : ' + nPas + ' pas, ' + nRet + ' retours exacts, ' + nSer + ' reprises après sérialisation', pb);
});

console.log('--- 5. le robot répond (G1 du 20/12) et ses exceptions (FAUX)');
function jusquA0105(P, animal, prerempli, t0) {
  let x = M.demarrer(P, {animal, maintenant: t0 || T0, prerempli});
  [['', 1], ['Non', 2], ['Non', 3]].forEach(([r, m]) => { x = M.repondre(P, x, {r, t: heure(m, t0)}); });
  return x;
}
let g = jusquA0105(PX, VACHE, 'sauter');
c = M.courant(PX, g);
ok(g.case === 'A-0/05' && c.propose && c.propose.frais === true, 'A-0/05 (confirmer dans les données) : proposé, jamais sauté');
g = M.repondre(PX, g, {r: 'Vache', src: 'horizon_confirme', t: heure(4)});
g = M.choisir(PX, g, 'A-0.1', {t: heure(5)});
ok(g.case === 'A-0.1/01', 'prise des températures : jamais sautée');
g = M.repondre(PX, g, {r: '', v: {temperature_rectale: 39, temperature_vaginale: 39.1}, t: heure(6)});
c = M.courant(PX, g);
ok(g.case === 'A-0.1/02' && c.propose === null && c.indice === null, 'usage « piste » : la question n\'est jamais répondue par le robot (pas d\'indice sans quartier en alerte)');
const gq = copie(g); gq.donnees['animal.quartier_alerte'] = 'AVG';
ok(M.courant(PX, gq).propose === null && M.courant(PX, gq).indice.dit === 'conductivité avant gauche en alerte', 'usage « piste » : quartier en alerte → indice « Le robot dit », jamais une réponse');
g = M.repondre(PX, g, {r: 'Non', t: heure(7)});
let eR = g.etapes[g.etapes.length - 1];
ok(g.case === 'A-0.1/S2' && eR.case === 'A-0.1/03' && eR.src === 'robot' && eR.r === 'Oui' && eR.v === 12 && eR.donnee_le === VACHE.donnees_le && /12 jours/.test(eR.dit) && eR.t === heure(7), 'donnée de moins de 24 h : la case est sautée, trace = case, valeur, heure de la donnée, « robot »');
ok(M.robot(g).length === 1 && M.robot(g)[0].case === 'A-0.1/03', 'S6.moteur.robot : ce que le robot a répondu (bouton « Revoir »)');
g = M.revenir(PX, g, {t: heure(8)});
c = M.courant(PX, g);
ok(g.case === 'A-0.1/03' && c.propose && c.propose.r === 'Oui' && g.dernieres['A-0.1/03'].src === 'robot', 'retour arrière : on revient sur la case sautée, elle est montrée (pas resautée)');
g = M.repondre(PX, g, {r: 'Non', src: 'horizon_corrige', t: heure(9)});
ok(g.case === 'A-0.1/04', 'le salarié peut corriger la réponse du robot');
const g2 = jusquA0105(PX, Object.assign({}, VACHE, {donnees_le: heure(-25 * 60)}), 'sauter');
let x2 = M.choisir(PX, M.repondre(PX, g2, {r: 'Vache', t: heure(4)}), 'A-0.1', {t: heure(5)});
x2 = M.repondre(PX, M.repondre(PX, x2, {r: '', v: {temperature_rectale: 39, temperature_vaginale: 39}, t: heure(6)}), {r: 'Non', t: heure(7)});
c = M.courant(PX, x2);
ok(x2.case === 'A-0.1/03' && c.propose && c.propose.frais === false, 'donnée de plus de 24 h : la question est posée (proposition marquée « pas fraîche »)');
function auRobot(prerempli, animal) {
  let x = jusquA0105(PX, animal || VACHE, prerempli);
  x = M.choisir(PX, M.repondre(PX, x, {r: 'Vache', t: heure(4)}), 'A-0.1', {t: heure(5)});
  return M.repondre(PX, M.repondre(PX, x, {r: '', v: {temperature_rectale: 39, temperature_vaginale: 39}, t: heure(6)}), {r: 'Non', t: heure(7)});
}
ok(auRobot('sauter', Object.assign({}, VACHE, {donnees_le: null})).case === 'A-0.1/03', 'heure de la donnée inconnue : la question est posée');
ok(auRobot('confirmer').case === 'A-0.1/03', 'réglage « confirmer » : jamais sauté');
ok(auRobot('calendrier').case === 'A-0.1/S2', 'réglage « calendrier » : la question de jours de lait est sautée');
ok(auRobot(undefined).prerempli === ((S6.C.REGLAGES['sante.v6.prerempli'] === 'sauter') ? 'sauter' : S6.C.REGLAGES['sante.v6.prerempli'] || 'confirmer'), 'sans mode donné : le défaut du contrat (S6.C.REGLAGES)');
/* mesure prise dans le diagnostic : BHB → la question du BHB est sautée en mode « sauter », pas en mode « calendrier » */
function auBhb(prerempli) {
  let x = auRobot(prerempli, Object.assign({}, VACHE, {donnees_le: null}));
  x = M.repondre(PX, x, {r: 'Oui', t: heure(8)});
  x = M.choisir(PX, x, 'A-3.2', {t: heure(9)});
  return M.repondre(PX, x, {r: '', v: {bhb: 1.6}, t: heure(10)});
}
let gb = auBhb('sauter');
ok(gb.case === 'A-3.2/S1' && gb.etapes[gb.etapes.length - 1].origine === 'mesure' && gb.etapes[gb.etapes.length - 1].src === 'robot', 'mesure du diagnostic (BHB 1,6) : question sautée, origine « mesure »');
ok(auBhb('calendrier').case === 'A-3.2/02', 'mode « calendrier » : la question du BHB est posée');
/* robot_seul : le robot ne répond seul que dans le sens qui bloque */
function versPleine(gestante, inseminee) {
  let x = versForme(); x.donnees = {'animal.gestante': gestante, 'animal.categorie': 'vache'}; x.donnees_le = heure(-60); x.prerempli = 'sauter';
  if (inseminee !== undefined) x.donnees['animal.inseminee'] = inseminee;
  x = M.repondre(PX, x, {r: '', t: heure(13)}); x = M.repondre(PX, x, {r: 'Sang', t: heure(14)}); x = M.repondre(PX, x, {r: '', t: heure(15)});
  return M.choisir(PX, x, 'A-9.8', {t: heure(16)});
}
ok(versPleine(true).case === 'A-9.8/S1', 'sécurité, sens qui bloque (« pleine ») : le robot répond seul');
c = M.courant(PX, versPleine(false, false));
ok(c.case.id === 'A-9.8/01' && c.propose && c.propose.r === 'Non', 'sécurité, sens qui débloque (« ni pleine ni inséminée ») : seulement proposé, la question est posée');
ok(versPleine(false, true).case === 'A-9.8/S1', 'inséminée = pleine possible (décision de Kevin) : le robot répond « Oui », le sens qui bloque');
c = M.courant(PX, versPleine(false));
ok(c.case.id === 'A-9.8/01' && c.propose === null, 'pas pleine mais insémination inconnue : rien de proposé, la question est posée');
/* filet : jamais seul sur une case d'urgence ou d'appel */
function vers0905(P) {
  const x = copie(versForme()); x.donnees = {'animal.lot': 'FAUX-lot'}; x.donnees_le = heure(-60); x.prerempli = 'sauter';
  return M.repondre(P, M.repondre(P, M.repondre(P, x, {r: '', t: heure(13)}), {r: 'Sang', t: heure(14)}), {r: 'Puis', t: heure(15)});
}
ok(vers0905(PX).case === 'A-9.9/S3', 'témoin : sans appel sur la case, le robot répond (lot connu)');
const PU = paquetForme(); PU.arbres['A-9.9'].cases['A-9.9/05'].appel = 'formule';
ok(vers0905(PU).case === 'A-9.9/05', 'case avec un appel : le robot ne répond jamais seul');

console.log('--- 6. Horizon : animal, propose, piste (FAUX)');
const ligne = {numero: 4521, nom: 'Démo', categorie: 'vache en lactation', lactation: 3, jours: 12, robot: '102', criteres: ['Conductivité AvG', 'Chute de lait'],
  pourquoi: ['Conductivité avant gauche en alerte'], mesures: {dernieres_24h: {rumination: 350, lait: 25, ingestion: 100}}, normale: {rumination: 560, lait: 34, ingestion: 200},
  v6: {poids_kg: 700, poids_date: '2026-12-01', gestante: false, gestation_j: null, tarie: false, au_robot: true, cellules: 250000, quartiers: {AVG: {conductivite: 5.1, temperature: null, alerte: true}, AVD: null, ARG: null, ARD: null}}};
const an = H.animal(ligne, {genere: '2026-12-20T05:10:00+01:00'});
ok(an.numero === '4521' && an.categorie === 'vache' && an.jours_lactation === 12 && an.lactation === 3 && an.tarie === false, 'animal : numéro, catégorie, jours de lait, lactation, tarie');
ok(an.poids_kg === 700 && an.poids_source === 'horizon' && an.au_robot === true && an.gestante === false && an.cellules === 250000, 'animal : bloc v6 (poids, robot, gestation, cellules)');
ok(an.quartier_alerte === 'AVG' && an.donnees_le === '2026-12-20T05:10:00+01:00' && an.source === 'horizon', 'animal : quartier en alerte, heure de la donnée, source');
ok(an.rumination_baisse_pct === 38 && an.lait_baisse_pct === 26 && an.ingestion_baisse_pct === 50, 'animal : baisses par rapport à la normale de la vache');
const an2 = H.animal({numero: '3987', categorie: '', lactation: 2, jours: 140, criteres: ['Conductivité ArD']});
ok(an2.categorie === 'vache' && an2.quartier_alerte === 'ARD' && an2.poids_kg === null && an2.gestante === null && an2.donnees_le === null, 'animal sans bloc v6 : quartier lu dans les critères, le reste inconnu (null)');
const veau = H.animal({numero: 'V12', naissance: '2026-12-12'}, {categorie: 'veau', source: 'veau', maintenant: '2026-12-20T09:00:00+01:00'});
ok(veau.categorie === 'veau' && veau.age_j === 8 && veau.source === 'veau' && veau.au_robot === false, 'veau : catégorie, âge calculé avec l\'heure donnée');
ok(H.animal({numero: '1', categorie: 'vache', reproduction: 'Inséminée'}).inseminee === true && H.animal({numero: '1', categorie: 'vache', v6: {inseminee: false}}).inseminee === false && H.animal({numero: '1', categorie: 'vache'}).inseminee === null && H.animal({numero: '1', v6: {gestante: true}}).inseminee === true, 'animal : inséminée (bloc v6, état de reproduction, ou gestante) ; sinon inconnu');
ok(H.animal({animal: '5555', categorie: 'génisse', motifs: ['boite']}).categorie === 'genisse' && H.animal({animal: '5555', motifs: ['x']}).source === 'signale', 'bovin signalé : génisse, source « signale »');
let p = H.propose(PX, 'A-0.1/03', {animal: an, etat: {}, maintenant: '2026-12-20T08:00:00+01:00'});
ok(p && p.r === 'Oui' && p.dit === 'vêlée il y a 12 jours' && p.frais === true && p.genre === 'calendrier', 'propose : {r, dit} + fraîcheur');
ok(H.propose(PX, 'A-0.1/03', {animal: {jours_lactation: null}, etat: {}}) === null, 'propose : fait inconnu → rien');
ok(H.propose(PX, 'A-0.1/03', {animal: {jours_lactation: 1}, etat: {}}).dit === 'vêlée il y a 1 jour', 'propose : singulier');
ok(H.propose(PX, 'A-0/02', {animal: an}) === null && H.propose(PX, 'A-0.1/02', {animal: an}) === null, 'propose : rien pour « jamais » et « piste »');
ok(H.indice(PX, 'A-0.1/02', {animal: an}).dit === 'conductivité avant gauche en alerte', 'indice : « conductivité avant gauche en alerte »');
ok(H.evaluer({accord: [{fait: 'etat.a', op: '>=', valeur: 39.5}, {fait: 'etat.b', op: '>=', valeur: 39.5}]}, {etat: {a: 39.6, b: 39.4}}) === null, 'deux températures qui ne disent pas la même chose : inconnu');
ok(H.evaluer({un: [{fait: 'etat.a', op: '>', valeur: 1}, {fait: 'etat.b', op: '>', valeur: 1}]}, {etat: {a: 0, b: null}}) === null && H.evaluer({tous: [{fait: 'etat.a', op: '>', valeur: 1}, {fait: 'etat.b', op: '>', valeur: 1}]}, {etat: {a: 0, b: null}}) === false, 'expressions à trois valeurs (« un », « tous »)');
let pi = H.piste(PX, an);
ok(pi && pi.arbre === 'A-1.1' && /conductivité avant gauche/.test(pi.dit[0]), 'piste : alerte de conductivité → Mamelle (A-1.1)', JSON.stringify(pi));
pi = H.piste(PX, Object.assign({}, an, {quartier_alerte: null}));
ok(pi && pi.arbre === 'A-3.2' && pi.dit[0] === 'vêlée il y a 12 jours', 'piste : vêlée il y a 12 jours → fraîche vêlée', JSON.stringify(pi));
ok(H.piste(PX, Object.assign({}, an, {quartier_alerte: null, jours_lactation: 200})) === null, 'piste : rien de connu → null (« Diagnostic complet »)');
ok(H.piste(PX, {numero: 'x', categorie: null}) === null, 'piste : catégorie inconnue → null');

console.log('--- 6b. décisions de Kevin du 20/12 après-midi (FAUX) : Mastigram+ selon la personne, « sous 75 % de sa normale »');
/* arbre de forme FAUX : 01 « test possible ? » (Oui : test ; Non : carte sans test) puis 03 « mange moins ? » */
function paquetKevin() {
  const P = paquetForme();
  P.arbres['A-0'].cases['A-0/S3'].arbres = ['A-9.7'];
  const a97 = {id: 'A-9.7', type: 'A', titre: 'FAUX · test et appétit', pour: 'FAUX', quand: 'FAUX', encadre: '', depart: 'A-9.7/01', cases: {}};
  [cs('A-9.7/01', 'question', 'FAUX : test possible ?', {sorties: [{r: 'Oui', vers: 'A-9.7/02'}, {r: 'Non', vers: 'A-9.7/S1'}]}),
    cs('A-9.7/02', 'action', 'FAUX : faire le test.', {sorties: [{r: '', vers: 'A-9.7/03'}]}),
    cs('A-9.7/S1', 'protocole', 'FAUX : sans test', {cartes: ['X-01'], sorties: [{r: '', vers: 'A-9.7/03'}]}),
    cs('A-9.7/03', 'question', 'FAUX : mange moins, rumine moins ?', {sorties: [{r: 'Oui', vers: 'A-9.7/S2'}, {r: 'Non', vers: 'A-9.7/04'}]}),
    cs('A-9.7/S2', 'protocole', 'FAUX : appétit', {cartes: ['X-03']}),
    cs('A-9.7/04', 'fin', 'FAUX : rien.')].forEach(c => { a97.cases[c.id] = c; });
  P.arbres['A-9.7'] = a97;
  P.preremplissage['A-9.7/01'] = {usage: 'regle', reglage: 'sante.v6.mastigram_pour', non: 'Non', dit: 'Mastigram+ : seulement {liste} (décision de Kevin du 20/12)', origine: 'regle', texte_case: 'FAUX'};
  P.preremplissage['A-9.7/03'] = {cas: [{si: {fait: 'animal.rumination_pct_normale', op: '<', valeur: 75}, r: 'Oui', dit: 'rumination à {animal.rumination_pct_normale} % de sa normale'},
    {si: {fait: 'animal.ingestion_pct_normale', op: '<', valeur: 75}, r: 'Oui', dit: 'ingestion à {animal.ingestion_pct_normale} % de sa normale'}], origine: 'horizon', genre: 'etat', texte_case: 'FAUX'};
  return P;
}
const PK = paquetKevin();
ok(M.verifier(PK).length === 0, 'verifier : arbre FAUX avec une règle selon la personne, sans erreur', M.verifier(PK).join(' ; '));
const vacheK = (rum, ing) => H.animal({numero: '9907', categorie: 'vache en lactation', lactation: 2, jours: 80,
  mesures: {dernieres_24h: {rumination: rum, ingestion: ing}}, normale: {rumination: 500, ingestion: 60}}, {genere: heure(-90)});
/* jusqu'à A-9.7 : urgence non, plusieurs non, « vêlage en cours » (renvoi FAUX vers A-9.7) */
function versK(o) {
  const x = M.demarrer(PK, Object.assign({animal: vacheK(450, 60), maintenant: T0, prerempli: 'sauter'}, o || {}));
  M.repondre(PK, x, {r: '', t: heure(1)}); M.repondre(PK, x, {r: 'Non', t: heure(2)}); M.repondre(PK, x, {r: 'Non', t: heure(3)});
  M.repondre(PK, x, {r: 'Vêlage en cours', t: heure(4)}); M.choisir(PK, x, 'A-9.7', {t: heure(5)});
  return x;
}
const PHRASE = 'Mastigram+ : seulement Xavier (décision de Kevin du 20/12)';
ok(S6.C.REGLAGES['sante.v6.mastigram_pour'] === 'Xavier' && S6.C.SRC.REGLE === 'regle', 'contrat : réglage sante.v6.mastigram_pour = Xavier par défaut ; src « regle »');
let k1 = versK({utilisateur: {prenom: 'Matteo'}});
let eK = k1.etapes.filter(e => e.case === 'A-9.7/01' && !e.annule)[0];
ok(k1.case === 'A-9.7/S1' && eK && eK.r === 'Non' && eK.src === 'regle' && eK.dit === PHRASE && eK.reglage === 'sante.v6.mastigram_pour' && eK.origine === 'regle',
  'salarié (Matteo) : « test possible ? » répondu d\'office « Non » (sans test), trace src « regle » + « ' + PHRASE + ' »', JSON.stringify(eK));
ok(JSON.stringify(k1.cartes).indexOf('X-01') >= 0 && M.robot(k1).every(e => e.case !== 'A-9.7/01'), 'salarié : carte « sans test » montrée ; la règle n\'est pas une réponse du robot');
ok(versK({utilisateur: {prenom: 'Matteo'}, prerempli: 'confirmer'}).case === 'A-9.7/S1', 'la règle s\'applique quel que soit sante.v6.prerempli (ici « confirmer »)');
ok(versK({utilisateur: {prenom: 'Kevin'}}).case === 'A-9.7/S1', 'Kevin (pas dans la liste « Xavier ») : sans test aussi (décision de Kevin : seulement Xavier)');
let k2 = versK({utilisateur: {prenom: 'Xavier'}});
let cK = M.courant(PK, k2);
ok(k2.case === 'A-9.7/01' && cK.regle === null && cK.options.filter(o => o.genre === 'reponse').map(o => o.r).join('/') === 'Oui/Non', 'Xavier : la question est posée (Oui / Non)');
ok(versK({utilisateur: {prenom: 'xavier'}}).case === 'A-9.7/01', 'prénom sans majuscule : reconnu');
ok(versK({utilisateur: {prenom: 'Kevin'}, reglages: {'sante.v6.mastigram_pour': 'Xavier ; Kevin'}}).case === 'A-9.7/01', 'réglage « Xavier ; Kevin » : Kevin a la question');
ok(versK({utilisateur: {prenom: 'Matteo'}, reglages: {'sante.v6.mastigram_pour': 'tous'}}).case === 'A-9.7/01', 'réglage « tous » : tout le monde a la question');
let k3 = versK({utilisateur: {prenom: 'Xavier'}, reglages: {'sante.v6.mastigram_pour': 'non'}});
ok(k3.case === 'A-9.7/S1' && /seulement personne/.test(k3.etapes.filter(e => e.case === 'A-9.7/01')[0].dit), 'réglage « non » : personne, sans test pour tous');
ok(versK({utilisateur: {prenom: 'Matteo'}, reglages: {'sante.v6.mastigram_pour': ''}}).case === 'A-9.7/S1', 'réglage vide : défaut du contrat (Xavier)');
ok(versK({}).case === 'A-9.7/01', 'personne inconnue (pas d\'utilisateur donné) : la question est posée');
/* retour arrière : la case revient, mais seule la réponse de la règle est permise */
let k4 = versK({utilisateur: {prenom: 'Alexis'}});
M.revenir(PK, k4, {t: heure(6)});
cK = M.courant(PK, k4);
ok(k4.case === 'A-9.7/01' && cK.regle && cK.regle.r === 'Non' && cK.regle.dit === PHRASE && cK.options.filter(o => o.genre === 'reponse').map(o => o.r).join('/') === 'Non' && cK.propose === null,
  'retour arrière sur la case : seule « Non » est proposée, avec la phrase de la règle');
ok(/seulement Xavier/.test(jette(() => M.repondre(PK, k4, {r: 'Oui', t: heure(7)})) || '') && /seulement Xavier/.test(jette(() => M.choisir(PK, k4, 'A-9.7/02', {t: heure(7)})) || ''),
  'retour arrière : « Oui » refusé (repondre et choisir) pour un salarié');
M.repondre(PK, k4, {r: 'Non', t: heure(8)});
ok(k4.case === 'A-9.7/S1' && k4.etapes[k4.etapes.length - 1].src === 'regle', 'puis « Non » : on repart, noté src « regle »');
const k5 = JSON.parse(JSON.stringify(k4));
ok(k5.personne === 'Alexis' && JSON.stringify(k5.regles) === '{}' && ecran(PK, k5) === ecran(PK, k4) && etat(M.recalculer(PK, copie(k4))) === etat(k4), 'session sérialisée : personne et réglages gardés, même écran, recalcul identique');
ok(traceContinue(k1) === null && traceContinue(k4) === null, 'trace continue avec les cases répondues par la règle');
ok(/hors contrat/.test((() => { const P = paquetKevin(); P.preremplissage['A-9.7/01'].reglage = 'sante.v6.inconnu'; return M.verifier(P).join(' '); })())
  && /absente des sorties/.test((() => { const P = paquetKevin(); P.preremplissage['A-9.7/01'].non = 'Peut-être'; return M.verifier(P).join(' '); })()), 'verifier : règle avec un réglage hors contrat ou une réponse absente → erreur');
ok(H.propose(PK, 'A-9.7/01', {animal: {}, utilisateur: {prenom: 'Matteo'}, maintenant: T0}) === null && H.indice(PK, 'A-9.7/01', {}) === null, 'une entrée « regle » n\'est jamais une proposition du robot');
const rg = H.regle(PK, 'A-9.7/01', {utilisateur: {prenom: 'Elise'}, reglages: {}});
ok(rg && rg.r === 'Non' && rg.dit === PHRASE && H.regle(PK, 'A-9.7/01', {utilisateur: {prenom: 'Xavier'}}) === null && H.regle(PK, 'A-9.7/03', {utilisateur: {prenom: 'Elise'}}) === null, 'S6.horizon.regle : Elise → « Non » + phrase ; Xavier → rien ; case sans règle → rien');
/* « mange moins, rumine moins » : rumination OU ingestion des dernières 24 h sous 75 % de la normale (médiane J-14 à J-7) */
const pct = (rum, ing) => vacheK(rum, ing);
ok(pct(370, 60).rumination_pct_normale === 74 && pct(380, 60).rumination_pct_normale === 76 && pct(374.5, 60).rumination_pct_normale === 74.9 && pct(450, 44.4).ingestion_pct_normale === 74,
  'S6.horizon.animal : dernières 24 h en % de la normale (74 ; 76 ; 74,9 sans arrondi à l\'entier ; ingestion 74)');
ok(H.animal({numero: 'x', mesures: {dernieres_24h: {rumination: 300}}, normale: {rumination: 0}}).rumination_pct_normale === null && H.animal({numero: 'x'}).ingestion_pct_normale === null, 'normale nulle ou absente : inconnu (null)');
const propK = (rum, ing) => H.propose(PK, 'A-9.7/03', {animal: pct(rum, ing), etat: {}, maintenant: T0});
let pK = propK(370, 60);
ok(pK && pK.r === 'Oui' && pK.frais && /rumination à 74 % de sa normale/.test(pK.dit), 'rumination à 74 % → « Oui »', JSON.stringify(pK));
ok(propK(380, 60) === null, 'rumination à 76 %, ingestion à 100 % → rien (la question est posée ; jamais « Non » d\'office)');
ok(propK(375, 60) === null && propK(374.5, 60).r === 'Oui', '75 % pile → rien ; 74,9 % → « Oui » (« sous 75 % »)');
pK = propK(450, 44.4);
ok(pK && pK.r === 'Oui' && /ingestion à 74 %/.test(pK.dit), 'ingestion à 74 % (rumination 90 %) → « Oui »');
ok(propK(450, 45.6) === null, 'ingestion à 76 % (rumination 90 %) → rien');
ok(H.propose(PK, 'A-9.7/03', {animal: H.animal({numero: 'x', categorie: 'vache'}, {genere: heure(-90)}), etat: {}, maintenant: T0}) === null, 'pas de mesures → rien');
let k6 = versK({utilisateur: {prenom: 'Matteo'}, animal: pct(370, 60)});
M.repondre(PK, k6, {r: '', t: heure(6)});
eK = k6.etapes[k6.etapes.length - 1];
ok(k6.case === 'A-9.7/S2' && eK.case === 'A-9.7/03' && eK.src === 'robot' && eK.v['animal.rumination_pct_normale'] === 74 && eK.v['animal.ingestion_pct_normale'] === 100 && /74 %/.test(eK.dit), 'moteur : rumination à 74 % (donnée de moins de 24 h) → case sautée, « Oui » noté src robot', JSON.stringify(eK));
let k7 = versK({utilisateur: {prenom: 'Matteo'}, animal: pct(380, 60)});
M.repondre(PK, k7, {r: '', t: heure(6)});
ok(k7.case === 'A-9.7/03' && M.courant(PK, k7).propose === null, 'moteur : rumination à 76 % → la question est posée');
let k8 = versK({utilisateur: {prenom: 'Matteo'}, animal: Object.assign(pct(370, 60), {donnees_le: heure(-26 * 60)})});
M.repondre(PK, k8, {r: '', t: heure(6)});
ok(k8.case === 'A-9.7/03' && M.courant(PK, k8).propose.r === 'Oui', 'moteur : donnée de plus de 24 h → proposée, pas sautée');

console.log('--- 7. vitesse (FAUX)');
function vitesse(P, animal, graine) {
  let meilleur = Infinity;
  for (let essaiN = 0; essaiN < 3; essaiN++) {
    const r = alea(graine + essaiN); let n = 0, x = M.demarrer(P, {animal, maintenant: T0}), i = 0;
    const d = process.hrtime.bigint();
    while (n < 1000) {
      const y = pasAuHasard(P, x, r, T0);
      if (!y || ++i > 60) { x = M.demarrer(P, {animal, maintenant: T0}); i = 0; continue; }
      x = y; n++;
    }
    meilleur = Math.min(meilleur, Number(process.hrtime.bigint() - d) / 1e6);
  }
  return meilleur;
}
const vF = vitesse(PX, VACHE, 7);
ok(vF < 50, '1 000 réponses en moins de 50 ms (FAUX) : ' + vF.toFixed(1) + ' ms');

/* =====================================================================================================================
   2. VRAIES DONNÉES (hors dépôt)
   ===================================================================================================================== */
const DIR = process.env.ARVORIK_V6_DIR;
function paquetReel() {
  const fp = process.env.ARVORIK_V6_PAQUET || path.join(DIR, 'paquet', 'sante_v6_paquet.json');
  let brut = null, origine = '';
  if (fs.existsSync(fp)) { brut = JSON.parse(fs.readFileSync(fp, 'utf8')); origine = fp; }
  else if (fs.existsSync(path.join(DIR, 'sources', 'encyclopedie_v6_logiciel.json'))) {
    brut = require(path.join(RACINE, 'outils', 'sante6_paquet.js')).construire({sources: path.join(DIR, 'sources'), donnees: path.join(DIR, 'donnees')}).paquet;
    origine = 'outils/sante6_paquet.js (construit à la volée)';
  }
  if (!brut) return null;
  if (!S6.paquet) { try { require(path.join(RACINE, 'sante6', 'paquet.js')); } catch (e) { /* pas encore livré */ } }
  const P = S6.paquet && typeof S6.paquet.preparer === 'function' ? S6.paquet.preparer(brut, {}) : brut;
  /* la table de pré-remplissage du lot 1 (la plus récente) */
  const fpr = path.join(DIR, 'donnees', 'preremplissage.json');
  if (fs.existsSync(fpr)) {
    const t = JSON.parse(fs.readFileSync(fpr, 'utf8')).preremplissage || {};
    P.preremplissage = {}; Object.keys(t).forEach(k => { P.preremplissage[k] = t[k]; });
  }
  return {P, origine};
}
const reel = DIR && fs.existsSync(DIR) ? paquetReel() : null;
if (!reel) { nSaut++; console.log('SAUTE vraies données : ' + (DIR ? 'paquet ou sources absents dans ' + DIR : 'ARVORIK_V6_DIR absent')); }
else {
  const P = reel.P, ix = M._index(P);
  console.log('--- 8. vraies données : ' + reel.origine);
  const ids = Object.keys(P.arbres), cases = Object.keys(ix.cases);
  ok(ids.filter(a => P.arbres[a].type === 'A').length === 56 && ids.filter(a => P.arbres[a].type === 'T').length === 24, '80 arbres : 56 A et 24 fiches T');
  const ajoutees = cases.filter(id => ix.cases[id].ajoutee);
  ok(cases.length - ajoutees.length === 863, '863 cases du PDF (+ ' + ajoutees.length + ' case(s) d\'entrée ajoutée(s) par l\'outil : ' + ajoutees.join(', ') + ')');
  const err = M.verifier(P);
  ok(err.length === 0, 'S6.moteur.verifier sans erreur sur les vraies données', err.slice(0, 8).join(' ; '));
  /* chaque case atteignable depuis le départ de son arbre, par les gestes du moteur (réponses, choix, reprises) */
  essai('atteignabilité', () => {
    const manque = [];
    ids.forEach(aid => {
      const ar = P.arbres[aid], vus = {}, cles = {}, file = [];
      const s0 = M.demarrer(P, {arbre: ar.type === 'T' ? aid : 'A-0', mode: ar.type, maintenant: T0, prerempli: 'confirmer'});
      if (ar.type === 'A') { s0.case = ar.depart; s0.depart = ar.depart; s0.pile = [aid]; M.recalculer(P, s0); }
      file.push(s0);
      while (file.length) {
        const x = file.shift(); const k = x.case + '|' + (x.reprises || []).join(',');
        if (cles[k] || Object.keys(cles).length > 4000) continue;
        cles[k] = 1; vus[x.case] = 1;
        M.courant(P, x).options.filter(o => o.action !== 'ouvrir').forEach(o => {
          if (ix.arbreDe[o.cas] !== aid) return;                                      // on reste dans l'arbre
          const y = copie(x);
          try { if (o.genre === 'reponse') M.repondre(P, y, {r: o.r, t: T0}); else M.choisir(P, y, o.vers, {t: T0}); } catch (e) { manque.push(x.case + ' → ' + o.vers + ' : ' + e.message); return; }
          file.push(y);
        });
      }
      Object.keys(ar.cases).forEach(id => { if (!vus[id]) manque.push(id); });
    });
    ok(manque.length === 0, 'chaque case (' + cases.length + ') atteignable depuis le départ de son arbre avec le moteur', manque.slice(0, 10).join(' ; '));
  });
  const trR = toutesReponses(P);
  ok(trR.pb.length === 0, 'vraies données : chaque question propose toutes ses réponses (' + trR.n + ' case(s) dont deux sorties vont à la même cible)', trR.pb.slice(0, 5).join(' ; '));
  /* les 10 chemins de l'oracle */
  const fcas = path.join(DIR, 'donnees', 'cas_attendus.json');
  if (!fs.existsSync(fcas)) { nSaut++; console.log('SAUTE chemins : ' + fcas + ' absent'); }
  else {
    const oracle = JSON.parse(fs.readFileSync(fcas, 'utf8'));
    (oracle.cas || []).forEach(k => essai('chemin ' + k.id, () => {
      const ch = k.chemin, depart = ch[0].case.split('/')[0], modeT = /^T-/.test(depart), cat = /veau/i.test(k.animal.categorie) ? 'veau' : 'vache';
      let x = M.demarrer(P, {arbre: modeT ? depart : 'A-0', mode: modeT ? 'T' : 'A', animal: {numero: 'TEST', categorie: cat}, maintenant: T0});
      const cartes = [], fins = []; let pb = null;
      for (let i = 0; i < ch.length && !pb; i++) {
        const t = heure(i + 1);
        if (x.case !== ch[i].case) { pb = 'attendu ' + ch[i].case + ', le moteur est à ' + x.case; break; }
        const f = M.fin(P, x); if (f) { fins.push(f.type); f.cartes.forEach(c2 => { if (cartes.indexOf(c2) < 0) cartes.push(c2); }); }
        if (i === ch.length - 1) break;
        const suiv = ch[i + 1].case, cur = M.courant(P, x);
        const o = cur.options.filter(y => y.action !== 'ouvrir' && (y.cas === suiv || y.vers === suiv))[0];
        if (!o) { pb = 'de ' + x.case + ' : aucune option vers ' + suiv; break; }
        /* « puis T-11a » (revue du 20/12) : la sortie vers l'arbre entier reprend la case où la fiche attendait, qui existe */
        if (x.case === 'A-7.2/S2') ok(o.vers === 'T-11a' && o.cas === 'T-11a/08' && !!ix.cases[o.cas] && o.reprise === true, k.id + ' : A-7.2/S2 « puis T-11a » mène à T-11a/08 (case qui existe, là où la fiche attendait)', JSON.stringify(o));
        const v = (cur.case.mesures || []).length ? {temperature_rectale: 38.8, temperature_vaginale: 38.9} : undefined;
        if (o.genre === 'reponse') M.repondre(P, x, {r: o.r, v, t});
        else if (o.genre === 'suite' && M._plan(P, x).suites[0] === o) M.repondre(P, x, {r: '', v, t});
        else M.choisir(P, x, o.vers, {t});
      }
      x.cartes.forEach(c2 => { if (cartes.indexOf(c2) < 0) cartes.push(c2); });
      const attendues = [k.carte].concat((k.autres_cartes || []).map(a => (String(a).match(/^[A-Z]{1,2}-\d+[A-Z]?/) || [])[0])).filter(Boolean);
      const bon = !pb && (k.carte ? attendues.every(a => cartes.indexOf(a) >= 0) : cartes.length === 0 && fins[fins.length - 1] === 'fin');
      ok(bon, k.id + ' (' + k.titre + ') : ' + ch.length + ' cases jouées → ' + (k.carte ? 'cartes ' + attendues.join(' + ') : 'fiche finie sans carte'), pb || ('cartes vues : ' + cartes.join(', ') + ' ; fins : ' + fins.join(', ')));
      ok(traceContinue(x) === null && x.etapes.every(e => e.case && e.src && e.t), k.id + ' : trace continue, chaque étape a case, src et heure', traceContinue(x));
      ok(ecran(P, JSON.parse(JSON.stringify(x))) === ecran(P, x), k.id + ' : session sérialisée puis reprise = même écran');
    }));
  }
  /* Mastigram+ seulement pour Xavier, sur un chemin réel de l'oracle qui passe par la question « test possible ? » */
  essai('Mastigram+ réel', () => {
    const fc = path.join(DIR, 'donnees', 'cas_attendus.json');
    const regleIds = Object.keys(P.preremplissage || {}).filter(id => P.preremplissage[id].usage === 'regle');
    const k = fs.existsSync(fc) ? (JSON.parse(fs.readFileSync(fc, 'utf8')).cas || []).filter(kk => (kk.chemin || []).some(e => regleIds.indexOf(e.case) >= 0))[0] : null;
    if (!k) { nSaut++; console.log('SAUTE Mastigram+ réel : aucun chemin de l\'oracle par ' + regleIds.join(', ')); return; }
    const idR = k.chemin.filter(e => regleIds.indexOf(e.case) >= 0)[0].case, ent = P.preremplissage[idR];
    const jouer = prenom => {
      let x = M.demarrer(P, {arbre: 'A-0', mode: 'A', animal: {numero: 'TEST', categorie: 'vache'}, maintenant: T0, utilisateur: prenom ? {prenom} : undefined, reglages: {}});
      for (let i = 0; i < k.chemin.length - 1 && x.case === k.chemin[i].case && x.case !== idR; i++) {
        const suiv = k.chemin[i + 1].case, cur = M.courant(P, x), o = cur.options.filter(y => y.action !== 'ouvrir' && (y.cas === suiv || y.vers === suiv))[0];
        if (!o) break;
        const v = (cur.case.mesures || []).length ? {temperature_rectale: 38.8, temperature_vaginale: 38.9} : undefined;
        if (o.genre === 'reponse') M.repondre(P, x, {r: o.r, v, t: heure(i + 1)});
        else if (o.genre === 'suite' && M._plan(P, x).suites[0] === o) M.repondre(P, x, {r: '', v, t: heure(i + 1)});
        else M.choisir(P, x, o.vers, {t: heure(i + 1)});
      }
      return x;
    };
    const xX = jouer('Xavier'), xS = jouer('Alexis'), xI = jouer(null);
    const cible = ix.cases[idR].sorties.filter(so => so.r === ent.non)[0].vers, eS = xS.etapes.filter(e => e.case === idR && !e.annule)[0];
    ok(xX.case === idR && M.courant(P, xX).regle === null, k.id + ' : Xavier arrive à ' + idR + ', la question est posée');
    ok(xI.case === idR, k.id + ' : personne inconnue → la question est posée');
    ok(xS.case === cible && eS && eS.src === 'regle' && eS.r === ent.non && eS.dit === 'Mastigram+ : seulement Xavier (décision de Kevin du 20/12)',
      k.id + ' : salarié (Alexis) → ' + idR + ' répondu d\'office « ' + ent.non + ' », mène à ' + cible + ' (sans test), trace src « regle »', JSON.stringify(eS));
    ok(xS.cartes.some(c2 => (ix.cases[cible].cartes || []).indexOf(c2) >= 0), k.id + ' : salarié → la carte « sans test » est montrée');
  });

  /* retour arrière et reprise sur les vraies données */
  essai('parcours au hasard réel', () => {
    const r = alea(2026); let pb = null, nPas = 0, nRet = 0, nSer = 0, nRobot = 0;
    const vaches = [{numero: 'R1', categorie: 'vache', jours_lactation: 12, lactation: 1, donnees_le: heure(-60)}, {numero: 'R2', categorie: 'veau', age_j: 8, donnees_le: heure(-60)}, {numero: 'R3', categorie: 'vache', jours_lactation: 150, gestation_j: 130, gestante: true, donnees_le: heure(-60)}];
    for (let k = 0; k < 240 && !pb; k++) {
      const T = /^T/.test(ids[k % ids.length]) && k % 3 === 0 ? ids[k % ids.length] : null;
      let x = T ? M.demarrer(P, {arbre: T, mode: 'T', maintenant: T0}) : M.demarrer(P, {animal: vaches[k % 3], maintenant: T0, prerempli: ['sauter', 'confirmer', 'calendrier'][k % 3]});
      const pile = [];
      for (let i = 0; i < 50 && !pb; i++) {
        const t = heure(i + 1);
        if (pile.length && r() < 0.2) {
          /* un pas du salarié peut être suivi de cases répondues par le robot : chaque retour revient d'une case (on peut
             revenir sur une case sautée) ; après autant de retours que d'étapes, l'état est celui d'avant le pas */
          const [e0, n0] = pile.pop();
          for (let j = 0; j < n0; j++) {
            const der = x.etapes.filter(z => !z.annule).slice(-1)[0];
            x = M.revenir(P, x, {t}); nRet++;
            if (j < n0 - 1 && (der.src !== 'robot' || x.case !== der.case)) pb = 'retour sur une case sautée : attendu ' + der.case + ', moteur à ' + x.case;
            if (j < n0 - 1) nRobot++;
          }
          if (etat(x) !== e0) pb = 'retour inexact à ' + x.case;
          continue;
        }
        const e0 = etat(x), n1 = x.etapes.length;
        const y = pasAuHasard(P, x, r, t); if (!y) break; x = y; nPas++;
        pile.push([e0, x.etapes.length - n1]);
        const tr = traceContinue(x); if (tr) pb = tr;
        if (i % 6 === 0) { const z = M.recalculer(P, copie(x)); if (etat(z) !== etat(x)) pb = 'recalcul différent à ' + x.case; }
        if (i % 9 === 0) { const z = JSON.parse(JSON.stringify(x)); nSer++; if (ecran(P, z) !== ecran(P, x)) pb = 'écran différent après sérialisation à ' + x.case; x = z; }
      }
    }
    ok(!pb && nPas > 2000 && nRobot > 0, 'parcours au hasard (vraies données) : ' + nPas + ' pas, ' + nRet + ' retours exacts (dont ' + nRobot + ' sur des cases sautées par le robot), ' + nSer + ' reprises après sérialisation, trace sans trou', pb);
  });
  /* le robot répond (G1) sur les vrais arbres */
  essai('G1 réel', () => {
    const v = {numero: 'G1', categorie: 'vache', lactation: 3, jours_lactation: 12, donnees_le: heure(-90)};
    let x = M.demarrer(P, {animal: v, maintenant: T0, prerempli: 'sauter'});
    ok(x.case === 'A-0/01', 'A-0/01 : rien de sauté au départ');
    M.repondre(P, x, {r: '', t: heure(1)});
    if (ix.cases['A-0/06']) {                        // paquet du 25/12 : quel animal d'abord, puis ses urgences à elle
      ok(x.case === 'A-0/05' && M.courant(P, x).propose.r === 'Vache', '« Quel animal ? » : proposé « Vache », pas sauté (jours de lait sans « tarie » : à confirmer)');
      M.repondre(P, x, {r: 'Vache', src: 'horizon_confirme', t: heure(2)});
      ok(x.case === 'A-0/06' && M.courant(P, x).propose === null, '« Couchée ? » : demandée quand la dernière traite est inconnue');
      M.repondre(P, x, {r: 'Non', t: heure(3)});
      ok(x.case === 'A-0/02' && M.courant(P, x).propose === null, 'A-0 case 2 (urgence) : toujours demandée');
      M.repondre(P, x, {r: 'Non', t: heure(4)}); M.repondre(P, x, {r: 'Non', t: heure(4)}); M.choisir(P, x, 'A-0.1', {t: heure(5)});
    } else {
      ok(x.case === 'A-0/02' && M.courant(P, x).propose === null, 'A-0 case 2 (urgence) : toujours demandée');
      M.repondre(P, x, {r: 'Non', t: heure(2)}); M.repondre(P, x, {r: 'Non', t: heure(3)});
      ok(x.case === 'A-0/05' && M.courant(P, x).propose.r === 'Vache', '« Quel animal ? » : proposé « Vache », pas sauté (vêlage en cours possible)');
      M.repondre(P, x, {r: 'Vache', src: 'horizon_confirme', t: heure(4)}); M.choisir(P, x, 'A-0.1', {t: heure(5)});
    }
    ok(x.case === 'A-0.1/01' && (M.courant(P, x).mesures || []).length === 2, 'A-0.1/01 : les deux températures demandées');
    M.repondre(P, x, {r: '', v: {temperature_rectale: 38.7, temperature_vaginale: 38.8}, t: heure(6)});
    M.repondre(P, x, {r: 'Non', t: heure(7)});
    const e = x.etapes[x.etapes.length - 1];
    ok(x.case === 'A-0.1/S2' && e.case === 'A-0.1/03' && e.src === 'robot' && e.v === 12 && e.donnee_le === v.donnees_le, 'A-0.1/03 (jours de lait connus par Horizon) : répondu par le robot, noté dans la trace');
    M.revenir(P, x, {t: heure(8)});
    ok(x.case === 'A-0.1/03', 'retour arrière sur la case sautée');
  });
  /* la table de pré-remplissage : seuils écrits, textes recopiés, réponses existantes */
  const fpr = path.join(DIR, 'donnees', 'preremplissage.json');
  if (!fs.existsSync(fpr)) { nSaut++; console.log('SAUTE table : ' + fpr + ' absente'); }
  else essai('table de pré-remplissage', () => {
    const T = JSON.parse(fs.readFileSync(fpr, 'utf8')), t = T.preremplissage, pb = [];
    const nTexte = s2x => S6.outils.norm(String(s2x).replace(/[’]/g, "'")).replace(/\s+/g, '');
    const nombresDe = s2x => (String(s2x).match(/\d+(?:[ \u00a0\u202f]\d{3})*(?:,\d+)?(?:\s*million)?/g) || []).map(m => /million/.test(m) ? Number(m.replace(/\D/g, '')) * 1e6 : S6.outils.num(m.replace(/[ \u00a0\u202f](?=\d{3})/g, '')));
    const valeursDe = (x, out) => { if (Array.isArray(x)) x.forEach(y => valeursDe(y, out)); else if (x && typeof x === 'object') { if ((x.fait || x.donnee) && typeof x.valeur === 'number') out.push(x.valeur); Object.keys(x).forEach(kk => { if (kk !== 'valeur' && typeof x[kk] === 'object') valeursDe(x[kk], out); }); } return out; };
    Object.keys(t).forEach(id => {
      const e = t[id], c2 = ix.cases[id];
      if (!c2) { pb.push(id + ' : case absente du paquet'); return; }
      if (e.texte_case !== c2.texte) pb.push(id + ' : texte_case différent du texte de la case');
      if (e.usage === 'jamais') return;
      /* règle selon la personne (décision de Kevin) : un réglage du contrat, une réponse d'office qui existe, la source */
      if (e.usage === 'regle') {
        if (!Object.prototype.hasOwnProperty.call(S6.C.REGLAGES, e.reglage)) pb.push(id + ' : réglage ' + e.reglage + ' hors contrat');
        if (!c2.sorties.some(so => so.r === e.non)) pb.push(id + ' : réponse d\'office « ' + e.non + ' » absente');
        if (!/décision de Kevin du 20\/12/.test(e.source || '') || !e.dit) pb.push(id + ' : règle sans source (décision de Kevin) ou sans phrase');
        return;
      }
      /* seuil choisi par Kevin quand la case n'en écrit pas : la source le dit, la valeur est écrite dans seuil_kevin */
      if (e.seuil_kevin) { if (!/décision de Kevin du 20\/12/.test(e.source || '')) pb.push(id + ' : seuil de Kevin sans source'); }
      else if (!e.seuil_ecrit || nTexte(c2.texte).indexOf(nTexte(e.seuil_ecrit)) < 0) pb.push(id + ' : seuil_ecrit absent du texte de la case');
      const ns = nombresDe([e.seuil_ecrit || '', e.seuil_kevin || '', e.definition || ''].concat(c2.sorties.map(so => so.r)).join(' ; '));
      valeursDe(e, []).forEach(vv => { if (ns.indexOf(vv) < 0) pb.push(id + ' : valeur ' + vv + ' non écrite dans « ' + e.seuil_ecrit + ' »'); });
      [e.oui, e.non].concat((e.cas || []).map(kk => kk.r)).filter(Boolean).forEach(r2 => { if (!c2.sorties.some(so => so.r === r2)) pb.push(id + ' : réponse « ' + r2 + ' » absente'); });
      if (!e.texte_case || !e.dit && !e.dit_oui && !(e.cas || []).some(kk => kk.dit)) pb.push(id + ' : texte_case ou dit manquant');
    });
    ok(pb.length === 0, 'table de pré-remplissage : ' + Object.keys(t).length + ' entrées, chaque seuil écrit dans la case, chaque valeur écrite, chaque réponse existe', pb.slice(0, 6).join(' ; '));
    ok(t['A-0/02'] && t['A-0/02'].usage === 'jamais' && Object.keys(ix.cases).filter(id => (ix.cases[id].mesures || []).length).every(id => t[id] && t[id].usage === 'jamais'), 'exceptions en données : urgence A-0 case 2 et prises de température « jamais » par le robot');
    ok(!!(t['A-5.6/03'] && JSON.stringify(t['A-5.6/03'].robot_seul) === '["Oui"]'), 'exception en données : A-5.6/03 (question de gestation), le robot ne répond seul que dans le sens qui bloque');
    /* décision de Kevin du 20/12 (n° 3) : inséminée = gestante possible ; jamais seul dans le sens qui débloque */
    const gest = Object.keys(t).filter(id => /animal\.(gestante|gestation_j|inseminee)/.test(JSON.stringify(t[id])));
    ok(gest.length >= 2 && gest.every(id => t[id].securite === true && JSON.stringify(t[id].robot_seul) === '["Oui"]'), 'gestation : chaque entrée (' + gest.join(', ') + ') marquée sécurité, le robot ne répond seul que « Oui »');
    const PP = {arbres: P.arbres, preremplissage: t}, pbG = [];
    gest.forEach(id => [{gestante: false, inseminee: true}, {gestante: false, inseminee: null}, {gestante: null, inseminee: true, gestation_j: null}].forEach(a2 => {
      const pr2 = H.propose(PP, id, {animal: Object.assign({categorie: 'vache', donnees_le: heure(-30)}, a2), etat: {}, maintenant: T0});
      if (pr2 && pr2.r === 'Non') pbG.push(id + ' propose « Non » pour ' + JSON.stringify(a2));
    }));
    ok(pbG.length === 0, 'inséminée ou insémination inconnue : jamais « Non » proposé à une question de gestation', pbG.join(' ; '));
    const iA = H.propose(PP, 'A-8.1/04', {animal: {categorie: 'vache', gestante: false, inseminee: true, donnees_le: heure(-30)}, etat: {}, maintenant: T0});
    ok(!!iA && iA.r === 'Oui' && /inséminée/.test(iA.dit), 'A-8.1/04 : une vache inséminée → « Oui » (gestante possible)', JSON.stringify(iA));
    /* décisions de Kevin du 20/12 après-midi */
    const mm = t['A-0.1/06'];
    ok(!!mm && /75 %/.test(mm.seuil_kevin || '') && /J-14 à J-7/.test(mm.seuil_kevin || '') && !mm.non && JSON.stringify(mm).indexOf('"valeur":75') >= 0,
      'A-0.1/06 « mange moins, rumine moins » : seuil de Kevin « sous 75 % de sa normale » (médiane J-14 à J-7), jamais « Non » d\'office');
    const vMM = (rum, ing) => H.animal({numero: 'MM', categorie: 'vache en lactation', lactation: 2, jours: 80, mesures: {dernieres_24h: {rumination: rum, ingestion: ing}},
      normale: {rumination: 500, ingestion: 60}}, {genere: heure(-30)});
    const pMM = (rum, ing) => H.propose(PP, 'A-0.1/06', {animal: vMM(rum, ing), etat: {}, maintenant: T0});
    ok(pMM(370, 60) && pMM(370, 60).r === 'Oui' && pMM(380, 60) === null && pMM(450, 44.4) && pMM(450, 44.4).r === 'Oui' && pMM(450, 45.6) === null && pMM(375, 45) === null,
      'A-0.1/06 réel : rumination 74 % → « Oui » ; 76 % → question ; ingestion 74 % → « Oui » ; 76 % → question ; 75 % pile → question');
    const regles = Object.keys(t).filter(id => t[id].usage === 'regle');
    ok((regles.length >= 1 || !!ix.cases['A-0/06']) && regles.every(id => t[id].reglage === 'sante.v6.mastigram_pour' && /Mastigram\+/.test(ix.cases[id].texte) && /sans test/i.test((ix.cases[(ix.cases[id].sorties.filter(so => so.r === t[id].non)[0] || {}).vers] || {}).texte || '')),
      'Règle par personne (paquet d\'avant le 25/12 ; 0 ensuite) : ' + regles.join(', ') + ' → réglage sante.v6.mastigram_pour, réponse d\'office vers la branche « sans test »');
    ok(Object.keys(ix.cases).filter(id => ix.cases[id].t === 'question' && /test mastigram\+? possible/i.test(ix.cases[id].texte)).every(id => regles.indexOf(id) >= 0),
      'Mastigram+ : chaque question « test possible ? » de l\'arbre est marquée');
    regles.forEach(id => {
      const rS = H.regle(PP, id, {utilisateur: {prenom: 'Matteo'}, reglages: {}}), rX = H.regle(PP, id, {utilisateur: {prenom: 'Xavier'}, reglages: {}});
      ok(rS && rS.dit === 'Mastigram+ : seulement Xavier (décision de Kevin du 20/12)' && rX === null, id + ' : salarié → « ' + (rS && rS.r) + ' » d\'office avec la phrase ; Xavier → question posée');
    });
  });
  /* piste sur les vrais arbres */
  essai('piste réelle', () => {
    let pr = H.piste(P, H.animal({numero: 'P1', categorie: 'vache en lactation', lactation: 2, jours: 12}));
    ok(pr && pr.arbre === 'A-2.1' && /12 jours/.test(pr.dit[0]), 'piste : vêlée il y a 12 jours → ' + (pr && pr.arbre + ' ' + pr.titre), JSON.stringify(pr));
    pr = H.piste(P, H.animal({numero: 'P2', categorie: 'vache en lactation', lactation: 2, jours: 140, criteres: ['Conductivité AvG']}));
    ok(pr && pr.arbre === 'A-1.1' && /avant gauche/.test(pr.dit[0]), 'piste : conductivité avant gauche → ' + (pr && pr.arbre + ' ' + pr.titre), JSON.stringify(pr));
    ok(H.piste(P, H.animal({numero: 'P3', categorie: 'vache en lactation', lactation: 2, jours: 140})) === null, 'piste : rien de connu → null');
  });
  const vR = vitesse(P, {numero: 'V', categorie: 'vache', jours_lactation: 12, donnees_le: heure(-60)}, 11);
  ok(vR < 50, '1 000 réponses en moins de 50 ms (vraies données) : ' + vR.toFixed(1) + ' ms');
  const d0 = process.hrtime.bigint(); for (let i = 0; i < 20; i++) M.courant(P, M.demarrer(P, {animal: {numero: 'x', categorie: 'vache'}, maintenant: T0}));
  const dC = Number(process.hrtime.bigint() - d0) / 1e6 / 20;
  ok(dC < 5, 'démarrer + 1er écran : ' + dC.toFixed(2) + ' ms (objectif d\'affichage < 200 ms)');
}

console.log('\nsante6_moteur_test : ' + nOk + ' OK, ' + nKo + ' échec(s), ' + nSaut + ' partie(s) sautée(s)');
if (nKo) { console.log(echecs.map(e => ' - ' + e).join('\n')); process.exit(1); }
