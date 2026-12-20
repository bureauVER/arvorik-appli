/* v0.6.0 – Test du lot 3 : contrôles de sécurité (sante6/controles.js, S6.controles.evaluer / questions).
   1. Données inventées « FAUX » : une règle de chaque type (interdit, fenêtre, réservé, association, plafond, ordonnance, rappel,
      calcul, avertissement), les contrôles de base (produit inconnu ou retiré, à compléter, geste réservé), fait inconnu → question,
      levée par la direction, consigne d'appel toujours présente. Paquet : tests/donnees/sante6_paquet_FAUX.json + règles FAUX.
   2. Vraies règles (hors dépôt) avec ARVORIK_V6_DIR=/home/claude/travail_v6 : donnees/regles_S.json, donnees/classes_produits.json,
      et les produits du paquet réel (paquet/sante_v6_paquet.json, ou construit en mémoire par outils/sante6_paquet.js, ou à défaut
      la liste du JSON v6). Chaque interdit de la mission § 3.3 : un cas qui bloque ET le cas voisin qui passe (119 / 120 j de
      gestation, veau de 6 / 7 j, 24 / 25 h de diarrhée, 600 / 601 mL de propylène, robot 300 / 301 mL…).
      Aucune donnée de la ferme ici : les produits sont retrouvés par leur classe ou par la règle qui les vise.
   Usage : node tests/sante6_controles_test.js   (ARVORIK_V6_DIR=… pour la partie 2) */
'use strict';
const fs = require('fs'), path = require('path');
const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
require(path.join(RACINE, 'sante6', 'controles.js'));
const C = S6.controles, O = S6.outils;
let nOk = 0, nKo = 0;
const ok = (c, m, d) => { if (c) nOk++; else nKo++; if (!c || process.env.BAVARD) console.log((c ? 'OK   ' : 'ECHEC ') + m + (!c && d !== undefined ? ' → ' + (typeof d === 'string' ? d : JSON.stringify(d)) : '')); };
const copie = o => JSON.parse(JSON.stringify(o));
const FORMULE = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone";
const MAINTENANT = '2026-12-20T08:00:00+01:00';

/* ---------- outils de test ---------- */
function contexte(o) {
  o = o || {};
  const direction = !!o.direction;
  return {animal: Object.assign({numero: 'FAUX-1', categorie: 'vache', gestante: false, gestation_j: 0, poids_kg: 700, poids_source: 'horizon',
    au_robot: true, propylene_robot: false, tarie: false, jours_lactation: 60, age_j: 1500}, o.animal || {}),
  etat: Object.assign({}, o.etat || {}), en_cours: 'en_cours' in o ? o.en_cours : [], maintenant: o.maintenant || MAINTENANT,
  utilisateur: {prenom: direction ? 'Kevin' : 'Salarié', role: direction ? 'kevin' : 'salarie', direction: direction, forme: {injection: true, intramammaire: true, voie_orale: true}},
  reglages: Object.assign({}, o.reglages || {}), reponses_securite: Object.assign({}, o.reponses || {})};
}
/* une ligne prescrite (forme de S6.doses.prescrire) */
function ligne(id, produit, o) {
  return Object.assign({ligne: id, produit: produit, produit_nom: produit, choix: 1, voie: 'IM', etat: 'ok', reserve: false, attend: [],
    dose_ml: 10, dose_ml_max: null, quantite: 10, unite: 'mL', nb: 1, intervalle_h: null, administrations: [{n: 1, prevu: MAINTENANT}],
    qui: ['salarie_forme'], qui_texte: 'salarié formé'}, o || {});
}
function prescription(lignes, o) { return Object.assign({carte: 'X-TEST', statut_carte: 'complet', lignes: lignes, manque: [], complet: true}, o || {}); }
const bloq = (v, regle, produit) => (v.bloquants || []).filter(b => (!regle || b.regle === regle || b.regle_id === regle) && (!produit || b.produit === produit));
function formeVerdict(v, quoi) {
  ok(v && typeof v.ok === 'boolean' && ['bloquants', 'avertissements', 'rappels', 'ajuste', 'a_demander'].every(k => Array.isArray(v[k])), quoi + ' : forme du verdict (contrat D.6)', v);
  ok(v.ok === (v.bloquants.length === 0 && v.a_demander.length === 0), quoi + ' : ok = aucun bloquant et rien à demander', v);
  (v.bloquants || []).forEach(b => {
    ok(String(b.message || '').trim().length > 5 && String(b.texte_regle || '').trim().length > 3, quoi + ' : le blocage ' + b.regle + ' dit pourquoi', b);
    ok((b.appel === 'formule' || b.appel === 'direct') && (b.appel !== 'formule' || b.appel_texte === v.__formule), quoi + ' : le blocage ' + b.regle + " donne la consigne d'appel exacte", b);
    ok(b.levee === null || b.levee === 'direction', quoi + ' : levee null ou direction', b.levee);
  });
}
function evaluer(paquet, P, ctx, quoi) {
  const v = C.evaluer(paquet, P, ctx);
  v.__formule = paquet.formule_appel || FORMULE;
  formeVerdict(v, quoi);
  const q = C.questions(paquet, P, ctx);
  ok(q.length === v.a_demander.length && q.every(x => v.a_demander.indexOf(x.fait) >= 0 && String(x.question).length > 3 && ['oui_non', 'nombre', 'choix'].indexOf(x.type) >= 0),
    quoi + ' : une question lisible par fait à demander', q);
  delete v.__formule;
  return v;
}
/* répond aux questions comme l'écran (réponses données) et réévalue */
function repondre(paquet, P, ctx, reponses, quoi) {
  Object.keys(reponses).forEach(k => { ctx.reponses_securite[k] = reponses[k]; });
  return evaluer(paquet, P, ctx, quoi);
}

/* ---------- 0. le code : générique, pur ---------- */
const CODE = fs.readFileSync(path.join(RACINE, 'sante6', 'controles.js'), 'utf8');
ok(!/P-\d{3}/.test(CODE), 'aucun id de produit dans sante6/controles.js');
ok(!/Date\.now\(\)|new Date\(\)\s*[;,)]/.test(CODE), 'aucune date cachée (Date.now) : la date vient du contexte');
ok(!/\bdocument\b|\bwindow\.(?!ARVORIK)|\brequire\(|\bimport\s/.test(CODE.replace(/typeof window !== 'undefined'\) \(window\.ARVORIK/g, '')), 'JS pur : pas de DOM, pas d\'import');
ok(!/€|\bprix\b|\btarif/i.test(CODE), 'aucun mot de prix dans le code');
ok(typeof C.evaluer === 'function' && typeof C.questions === 'function', 'S6.controles.evaluer et questions exposés (contrat D.6)');

/* ---------- 1. FAUX : une règle inventée de chaque type ---------- */
const FAUX = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees', 'sante6_paquet_FAUX.json'), 'utf8'));
ok(FAUX.formule_appel === FORMULE, 'paquet FAUX : formule d\'appel exacte');
/* le paquet FAUX tel quel (règles de la démo) : aucun plantage, réponses sensées */
(function () {
  const p = copie(FAUX);
  let v = evaluer(p, prescription([ligne('X-02#1', 'P-903')]), contexte({animal: {gestante: true}}), 'FAUX tel quel · produit C, vache pleine');
  ok(bloq(v, 'S-07', 'P-903').length === 1 && !v.ok, 'FAUX tel quel : S-07 bloque le produit C chez la vache pleine', v.bloquants);
  v = evaluer(p, prescription([ligne('X-03#1', 'P-906', {etat: 'a_completer'})]), contexte(), 'FAUX tel quel · produit F');
  ok(bloq(v, 'S-02', 'P-906').length === 1, 'FAUX tel quel : S-02 bloque un antibiotique dont l\'ordonnance est à photographier', v.bloquants);
  ok(bloq(v, 'A_COMPLETER').length === 1 && bloq(v, 'A_COMPLETER')[0].levee === 'direction', 'FAUX tel quel : ligne à compléter → blocage levable par la direction');
})();

const PF = copie(FAUX);
PF.produits['P-907'] = Object.assign(copie(PF.produits['P-902']), {id: 'P-907', nom: 'Produit G (démo, corticoïde)', classes: ['corticoide']});
PF.produits['P-908'] = Object.assign(copie(PF.produits['P-902']), {id: 'P-908', nom: 'Produit H (démo, vaccin)', classes: ['vaccin']});
PF.produits['P-909'] = Object.assign(copie(PF.produits['P-902']), {id: 'P-909', nom: 'Produit I (démo, bolus)', classes: ['bolus']});
PF.produits['P-910'] = Object.assign(copie(PF.produits['P-902']), {id: 'P-910', nom: 'Produit J (démo, matériel par la bouche)', classes: []});
const F = (fait, op, valeur) => valeur === undefined ? {fait, op} : {fait, op, valeur};
const Q = (fait, question, type, extra) => Object.assign({fait, question, type: type || 'oui_non'}, extra || {});
PF.regles = [
  {id: 'S-01', texte: 'FAUX · formule', type: 'rappel', niveau: 'rappel', quand: {}, si: [], demander: [], message: 'Dans le doute : ' + FORMULE + '.', appel: 'formule', levee: null},
  {id: 'S-02', texte: 'FAUX · ordonnance', type: 'ordonnance', niveau: 'bloquant', quand: {classes: ['antibiotique']}, si: [], demander: [], statuts_ok: ['recue', 'protocole_de_soins'], message: 'FAUX : pas d\'ordonnance.', appel: 'formule', levee: null},
  {id: 'S-03', texte: 'FAUX · délais', type: 'calcul', niveau: 'rappel', quand: {}, si: [], demander: [], message: 'FAUX : délais', appel: null, levee: null},
  {id: 'S-04', texte: 'FAUX · vache couchée', type: 'reserve', niveau: 'bloquant', quand: {classes: ['bolus', 'drench'], voies: ['bolus', 'drench']},
    si: [F('etat.debout_avale', '=', false)], reponse_obligatoire: true,
    demander: [Q('etat.debout_avale', 'FAUX : debout et avale ?'), Q('etat.sur_sternum', 'FAUX : sternum ?'), Q('etat.avale', 'FAUX : avale ?')],
    levee: 'direction', si_levee: [F('etat.sur_sternum', '=', true), F('etat.avale', '=', true)],
    message: 'FAUX : réservé à Kevin ou Xavier.', message_direction: 'FAUX : sternum et avale.', message_refus: 'FAUX : pas sur une vache à plat.', appel: 'formule'},
  {id: 'S-04b', groupe: 'S-04', texte: 'FAUX · matériel par la bouche : même règle que le bolus', type: 'reserve', niveau: 'bloquant', quand: {produits: ['P-910']},
    si: [F('etat.debout_avale', '=', false)], reponse_obligatoire: true,
    demander: [Q('etat.debout_avale', 'FAUX : debout et avale ?'), Q('etat.sur_sternum', 'FAUX : sternum ?'), Q('etat.avale', 'FAUX : avale ?')],
    levee: 'direction', si_levee: [F('etat.sur_sternum', '=', true), F('etat.avale', '=', true)],
    message: 'FAUX : pas sur une vache couchée par un salarié.', message_direction: 'FAUX : sternum et avale.', message_refus: 'FAUX : pas sur une vache à plat.', appel: 'formule'},
  {id: 'S-05', texte: 'FAUX · un seul AINS', type: 'association', niveau: 'bloquant', quand: {classes: ['ains']}, si: [],
    demander: [Q('etat.ains_aujourdhui', 'FAUX : AINS aujourd\'hui ?')],
    avec: {classes: ['ains'], fenetre_h: 24, faits: ['etat.ains_aujourdhui'], faits_quand: ['etat.ains_aujourdhui']}, message: 'FAUX : un seul AINS.', appel: 'formule', levee: null},
  {id: 'S-05b', groupe: 'S-05', texte: 'FAUX · D jamais avec un corticoïde', type: 'association', niveau: 'bloquant', quand: {produits: ['P-904']}, si: [],
    demander: [Q('etat.corticoide_aujourdhui', 'FAUX : corticoïde ?')], avec: {classes: ['corticoide'], fenetre_h: 24, faits: ['etat.corticoide_aujourdhui']},
    message: 'FAUX : D jamais avec un corticoïde.', appel: 'formule', levee: null},
  {id: 'S-05d', groupe: 'S-05', texte: 'FAUX · ulcère', type: 'interdit', niveau: 'avertissement', quand: {classes: ['ains']}, si: [], demander: [], message: 'FAUX : à lire.', appel: 'formule', levee: null},
  {id: 'S-06c', groupe: 'S-06', texte: 'FAUX · pas le jour d\'un vaccin', type: 'association', niveau: 'bloquant', quand: {produits: ['P-907']}, si: [],
    demander: [Q('etat.vaccin_aujourdhui', 'FAUX : vacciné ?')], avec: {classes: ['vaccin'], meme_jour: true, faits: ['etat.vaccin_aujourdhui']}, message: 'FAUX : pas le jour d\'un vaccin.', appel: 'formule', levee: null},
  {id: 'S-07', texte: 'FAUX · interdit pleine', type: 'interdit', niveau: 'bloquant', quand: {classes: ['sulfamide_tmp']}, si: [F('animal.gestante', '=', true)],
    demander: [Q('animal.gestante', 'FAUX : pleine ?', 'oui_non', {confirmer: true})], message: 'FAUX : interdit pleine.', appel: 'formule', levee: null},
  {id: 'S-08', texte: 'FAUX · veau < 7 j', type: 'interdit', niveau: 'bloquant', quand: {produits: ['P-902']}, si: [F('animal.categorie', '=', 'veau'), F('animal.age_j', '<', 7)],
    demander: [Q('animal.age_j', 'FAUX : âge ?', 'nombre')], message: 'FAUX : veau de moins de 7 jours.', appel: 'formule', levee: null},
  {id: 'S-09', texte: 'FAUX · 120 j', type: 'interdit', niveau: 'bloquant', quand: {produits: ['P-904']}, si: [F('animal.gestante', '=', true), F('animal.gestation_j', '>=', 120)],
    demander: [Q('animal.gestante', 'FAUX : pleine ?', 'oui_non', {confirmer: true}), Q('animal.gestation_j', 'FAUX : jours ?', 'nombre', {confirmer: true})], message: 'FAUX : 120 j.', appel: 'formule', levee: null},
  {id: 'S-10', texte: 'FAUX · plafond', type: 'plafond', niveau: 'bloquant', quand: {classes: ['propylene']}, si: [],
    demander: [Q('animal.propylene_robot', 'FAUX : robot ?'), Q('etat.propylene_aujourdhui_ml', 'FAUX : déjà ?', 'nombre')],
    plafond: {classe: 'propylene', max_ml_jour: 600, si_robot_ml: 300, reglage: 'sante.v6.propylene_max_ml', fait_robot: 'animal.propylene_robot', fait_au_robot: 'animal.au_robot', fait_deja: 'etat.propylene_aujourdhui_ml'},
    message: 'FAUX : {limite} mL par jour au plus ; aujourd\'hui {reste} mL.', message_sans_chiffre: 'FAUX : plafond.', appel: 'formule', levee: null},
  {id: 'S-11', texte: 'FAUX · Horizon', type: 'rappel', niveau: 'rappel', quand: {}, si: [F('animal.au_robot', '=', true)], demander: [], message: 'FAUX : Horizon avant.', appel: null, levee: null},
  {id: 'S-12', texte: 'FAUX · 24 h', type: 'fenetre', niveau: 'bloquant', quand: {produits: ['P-906']}, si: [F('etat.diarrhee_depuis_h', '>', 24)],
    demander: [Q('etat.diarrhee_depuis_h', 'FAUX : depuis ?', 'nombre')], message: 'FAUX : trop tard.', appel: 'formule', levee: null},
  {id: 'S-12e', groupe: 'S-12', texte: 'FAUX · peser', type: 'interdit', niveau: 'bloquant', quand: {produits: ['P-906']}, si: [F('animal.poids_source', '!=', 'pese'), F('animal.poids_source', '!=', 'horizon')],
    demander: [Q('animal.poids_source', 'FAUX : pesé ?', 'choix', {options: [{v: 'pese', texte: 'pesé'}, {v: 'estime', texte: 'estimé'}]})], message: 'FAUX : peser.', appel: 'formule', levee: null},
  {id: 'K-IV', texte: 'FAUX · pas d\'IV par un salarié', type: 'reserve', niveau: 'bloquant', quand: {voies: ['IV']}, si: [], demander: [], levee: 'direction', avertir_direction: false,
    message: 'FAUX : pas d\'IV par un salarié.', message_alternative: 'FAUX : IM ou SC seulement.', appel: 'formule'},
  {id: 'I-X', texte: 'FAUX · génisse proche du vêlage', type: 'interdit', niveau: 'bloquant', quand: {produits: ['P-903']}, si: [F('animal.categorie', '=', 'genisse'), F('etat.vele_moins_2_mois', '=', true)],
    sauf: [F('animal.gestante', '=', false)], demander: [Q('etat.vele_moins_2_mois', 'FAUX : vêle bientôt ?')], message: 'FAUX : génisse proche du vêlage.', appel: 'formule', levee: null}
];
const AINS1 = 'P-902', AINS2 = 'P-904', SULFA = 'P-903', PROP = 'P-905', ANTIBIO_SANS_ORD = 'P-906', CORTICO = 'P-907', VACCIN = 'P-908', BOLUS = 'P-909';
const rien = {'etat.debout_avale': true};
let v, P;

/* interdit + fait inconnu → question, jamais « ça passe » */
P = prescription([ligne('L1', SULFA)]);
v = evaluer(PF, P, contexte({animal: {gestante: null, gestation_j: null}}), 'FAUX S-07 inconnu');
ok(!v.ok && v.a_demander.indexOf('animal.gestante') >= 0 && !bloq(v, 'S-07').length, 'FAUX S-07 : pleine inconnu → question, pas de « ça passe »', v);
ok(C.questions(PF, P, contexte({animal: {gestante: null, gestation_j: null}}))[0].question === 'FAUX : pleine ?', 'FAUX : le texte de la question vient de la règle');
v = repondre(PF, P, contexte({animal: {gestante: null, gestation_j: null}}), {'animal.gestante': true}, 'FAUX S-07 réponse oui');
ok(bloq(v, 'S-07', SULFA).length === 1 && !v.ok, 'FAUX S-07 : réponse « pleine » → bloqué');
v = repondre(PF, P, contexte({animal: {gestante: null, gestation_j: null}}), {'animal.gestante': false}, 'FAUX S-07 réponse non');
ok(v.ok, 'FAUX S-07 : réponse « pas pleine » → passe', v);
v = evaluer(PF, P, contexte({animal: {gestante: null, gestation_j: 45}}), 'FAUX S-07 jours connus');
ok(bloq(v, 'S-07').length === 1, 'FAUX : des jours de gestation (> 0) disent qu\'elle est pleine → bloqué sans question', v);
v = evaluer(PF, P, contexte({animal: {gestante: true}, direction: true}), 'FAUX S-07 direction');
ok(bloq(v, 'S-07').length === 1 && bloq(v, 'S-07')[0].levee === null && !v.ok, 'FAUX S-07 : un interdit ne se lève pas, même pour Kevin ou Xavier');

/* le robot ne débloque jamais seul (décision de Kevin n° 3, défaut) ; « sauter » seulement par réglage */
v = evaluer(PF, P, contexte({animal: {gestante: false}}), 'FAUX robot vide (défaut)');
ok(!v.ok && v.a_demander.indexOf('animal.gestante') >= 0 && !v.bloquants.length, 'FAUX défaut : « pas pleine » du robot → à confirmer à l\'écran (jamais débloqué seul)', v);
v = evaluer(PF, P, contexte({animal: {gestante: false}, reglages: {'sante.v6.securite_robot': 'sauter'}}), 'FAUX robot vide (sauter)');
ok(v.ok, 'FAUX réglage « sauter » : la donnée du robot compte dans les deux sens', v);
ok(S6.C.REGLAGES['sante.v6.securite_robot'] === 'confirmer', 'contrat : défaut du réglage sante.v6.securite_robot = confirmer');
[undefined, {}, {'sante.v6.securite_robot': ''}, {'sante.v6.securite_robot': null}].forEach(function (rg, i) {
  const c0 = contexte({animal: {gestante: false}}); c0.reglages = rg;
  const v0 = C.evaluer(PF, P, c0);
  ok(!v0.ok && v0.a_demander.indexOf('animal.gestante') >= 0, 'FAUX : aucun réglage transmis (' + ['absent', '{}', 'vide', 'null'][i] + ') → défaut du contrat : confirmer', v0);
});
/* inséminée = gestante possible */
v = evaluer(PF, P, contexte({animal: {gestante: false, gestation_j: null, inseminee: true}}), 'FAUX inséminée');
ok(bloq(v, 'S-07', SULFA).length === 1 && v.a_demander.indexOf('animal.gestante') < 0, 'FAUX : vache inséminée non confirmée → interdit de gestation, sans question', v);
v = evaluer(PF, P, contexte({animal: {gestante: false, inseminee: true}, reponses: {'animal.gestante': false}}), 'FAUX inséminée réponse non');
ok(bloq(v, 'S-07', SULFA).length === 1, 'FAUX : inséminée → bloqué même si l\'écran répond « pas pleine »');
v = evaluer(PF, P, contexte({animal: {gestante: false, inseminee: false}, reponses: {'animal.gestante': false}}), 'FAUX pas inséminée');
ok(v.ok, 'FAUX : pas inséminée, « pas pleine » confirmé → passe', v);
v = evaluer(PF, P, contexte({animal: {gestante: false, inseminee: false}}), 'FAUX pas inséminée robot');
ok(!v.ok && !v.bloquants.length && v.a_demander.indexOf('animal.gestante') >= 0, 'FAUX : pas inséminée selon le robot, « pas pleine » → encore à confirmer (le robot ne débloque pas)', v);
v = evaluer(PF, P, contexte({animal: {gestante: false, gestation_j: null, inseminee: null}}), 'FAUX inséminée inconnu');
ok(!v.ok && !v.bloquants.length && v.a_demander.indexOf('animal.gestante') >= 0, 'FAUX : inséminée inconnu → question « pleine ? », jamais « ça passe »', v);
v = evaluer(PF, P, contexte({animal: {gestante: null, gestation_j: null, inseminee: true}, reglages: {'sante.v6.securite_robot': 'sauter'}}), 'FAUX inséminée sauter');
ok(bloq(v, 'S-07').length === 1, 'FAUX : inséminée bloque aussi avec le réglage « sauter » (bloquer n\'est jamais sauté)');
v = evaluer(PF, prescription([ligne('L1', AINS2)]), contexte({animal: {gestante: false, gestation_j: 130, inseminee: true}}), 'FAUX inséminée S-09');
ok(bloq(v, 'S-09', AINS2).length === 1, 'FAUX : inséminée à 130 j → S-09 bloque comme une vache pleine');
v = evaluer(PF, P, contexte({animal: {gestante: false}, reglages: {'sante.v6.securite_robot': 'confirmer'}}), 'FAUX confirmer');
ok(!v.ok && v.a_demander.indexOf('animal.gestante') >= 0, 'FAUX confirmer : « pas pleine » du robot → à confirmer', v);
ok((C.questions(PF, P, contexte({animal: {gestante: false}, reglages: {'sante.v6.securite_robot': 'confirmer'}}))[0].propose || {}).v === false, 'FAUX confirmer : la réponse du robot est proposée (une touche)');
v = evaluer(PF, P, contexte({animal: {gestante: true}, reglages: {'sante.v6.securite_robot': 'confirmer'}}), 'FAUX confirmer bloque');
ok(bloq(v, 'S-07').length === 1, 'FAUX confirmer : « pleine » du robot bloque tout seul');
v = repondre(PF, P, contexte({animal: {gestante: false}, reglages: {'sante.v6.securite_robot': 'confirmer'}}), {'animal.gestante': false}, 'FAUX confirmer confirmé');
ok(v.ok, 'FAUX confirmer : confirmé à l\'écran → passe');

/* S-09 : 119 / 120 j */
P = prescription([ligne('L1', AINS2)]);
v = evaluer(PF, P, contexte({animal: {gestante: true, gestation_j: 119}, en_cours: []}), 'FAUX S-09 119 j robot');
ok(!bloq(v, 'S-09').length && v.a_demander.indexOf('animal.gestation_j') >= 0, 'FAUX S-09 : 119 j donnés par le robot → à confirmer (débloque)', v);
ok((C.questions(PF, P, contexte({animal: {gestante: true, gestation_j: 119}}))[0].propose || {}).v === 119, 'FAUX S-09 : « le robot dit : 119 » proposé');
v = evaluer(PF, P, contexte({animal: {gestante: true, gestation_j: 119}, reponses: {'animal.gestation_j': 119}}), 'FAUX S-09 119 j');
ok(!bloq(v, 'S-09').length && v.ok, 'FAUX S-09 : 119 j de gestation (confirmé) → passe', v);
v = evaluer(PF, P, contexte({animal: {gestante: true, gestation_j: 120}}), 'FAUX S-09 120 j');
ok(bloq(v, 'S-09', AINS2).length === 1, 'FAUX S-09 : 120 j de gestation → bloqué');
v = evaluer(PF, P, contexte({animal: {gestante: true, gestation_j: null}}), 'FAUX S-09 jours inconnus');
ok(v.a_demander.indexOf('animal.gestation_j') >= 0 && !v.ok, 'FAUX S-09 : pleine, jours inconnus → question « jours ? »');
v = evaluer(PF, P, contexte({animal: {gestante: false, gestation_j: null}, reponses: {'animal.gestante': false}}), 'FAUX S-09 pas pleine');
ok(v.a_demander.indexOf('animal.gestation_j') < 0 && v.ok, 'FAUX S-09 : pas pleine → aucune question de jours');

/* S-08 : veau 6 / 7 j */
P = prescription([ligne('L1', AINS1)]);
v = evaluer(PF, P, contexte({animal: {categorie: 'veau', age_j: 6}}), 'FAUX S-08 6 j');
ok(bloq(v, 'S-08').length === 1, 'FAUX S-08 : veau de 6 j → bloqué');
v = evaluer(PF, P, contexte({animal: {categorie: 'veau', age_j: 7}}), 'FAUX S-08 7 j');
ok(!bloq(v, 'S-08').length && v.ok, 'FAUX S-08 : veau de 7 j → passe', v);
v = evaluer(PF, P, contexte({animal: {categorie: 'veau', age_j: null}}), 'FAUX S-08 âge inconnu');
ok(v.a_demander.indexOf('animal.age_j') >= 0 && C.questions(PF, P, contexte({animal: {categorie: 'veau', age_j: null}}))[0].type === 'nombre', 'FAUX S-08 : âge inconnu → question « nombre »');
v = evaluer(PF, P, contexte({animal: {categorie: 'vache', age_j: null}}), 'FAUX S-08 vache');
ok(v.ok, 'FAUX S-08 : une vache n\'a pas de question d\'âge');

/* S-12 fenêtre : 24 / 25 h ; poids pesé */
P = prescription([ligne('L1', ANTIBIO_SANS_ORD)]);
PF.produits[ANTIBIO_SANS_ORD].ordonnance.statut = 'recue';
v = evaluer(PF, P, contexte({animal: {categorie: 'veau', poids_source: 'pese'}, etat: {diarrhee_depuis_h: 24}}), 'FAUX S-12 24 h');
ok(!bloq(v, 'S-12').length && v.ok, 'FAUX S-12 : 24 h → passe (dans les 24 h)', v);
v = evaluer(PF, P, contexte({animal: {categorie: 'veau', poids_source: 'pese'}, etat: {diarrhee_depuis_h: 25}}), 'FAUX S-12 25 h');
ok(bloq(v, 'S-12').length === 1, 'FAUX S-12 : 25 h → bloqué');
v = evaluer(PF, P, contexte({animal: {categorie: 'veau', poids_source: 'estime'}, etat: {diarrhee_depuis_h: 6}}), 'FAUX S-12 poids estimé');
ok(bloq(v, 'S-12').length === 1 && bloq(v, 'S-12')[0].regle_id === 'S-12e', 'FAUX S-12 : poids estimé → bloqué (peser le veau), affiché « S-12 »');
v = evaluer(PF, P, contexte({animal: {categorie: 'veau', poids_source: 'estime'}, etat: {diarrhee_depuis_h: 6}, reponses: {'animal.poids_source': 'pese'}}), 'FAUX S-12 pesé');
ok(v.ok, 'FAUX S-12 : veau pesé (réponse) → passe', v);
v = evaluer(PF, prescription([ligne('L1', ANTIBIO_SANS_ORD)], {poids_kg: 48, poids_source: 'estime'}), contexte({animal: {categorie: 'veau', poids_source: 'horizon'}, etat: {diarrhee_depuis_h: 6}}), 'FAUX S-12 poids tapé');
ok(bloq(v, 'S-12').length === 1, 'FAUX S-12 : poids tapé à l\'écran (la prescription dit « estimé ») → bloqué même si la fiche dit Horizon');
v = evaluer(PF, P, contexte({animal: {categorie: 'veau', poids_source: 'pese'}, etat: {}}), 'FAUX S-12 inconnu');
ok(v.a_demander.indexOf('etat.diarrhee_depuis_h') >= 0 && !v.ok, 'FAUX S-12 : début de la diarrhée inconnu → question');
PF.produits[ANTIBIO_SANS_ORD].ordonnance.statut = 'a_photographier';

/* S-02 ordonnance */
v = evaluer(PF, prescription([ligne('L1', ANTIBIO_SANS_ORD)]), contexte({animal: {categorie: 'veau', poids_source: 'pese'}, etat: {diarrhee_depuis_h: 6}, direction: true}), 'FAUX S-02');
ok(bloq(v, 'S-02').length === 1 && bloq(v, 'S-02')[0].levee === null, 'FAUX S-02 : antibiotique sans ordonnance → bloqué, même pour la direction');
v = evaluer(PF, prescription([ligne('L1', 'P-901', {voie: 'intramammaire'})]), contexte(), 'FAUX S-02 protocole');
ok(!bloq(v, 'S-02').length && v.ok, 'FAUX S-02 : antibiotique du protocole de soins → passe', v);

/* S-05 association : prescription, en cours (fenêtre, même jour), hors réseau, sens inverse */
v = evaluer(PF, prescription([ligne('L1', AINS1), ligne('L2', AINS2)]), contexte(), 'FAUX S-05 deux AINS');
ok(bloq(v, 'S-05').length === 2 && !v.ok, 'FAUX S-05 : deux anti-inflammatoires sur la même carte → les deux lignes bloquées', v.bloquants);
v = evaluer(PF, prescription([ligne('L1', AINS1)]), contexte(), 'FAUX S-05 seul');
ok(v.ok && v.avertissements.some(a => a.regle_id === 'S-05d'), 'FAUX S-05 : un seul anti-inflammatoire → passe, avertissement à lire', v);
const enCours = (produit, quand, extra) => [Object.assign({produit: produit, classes: PF.produits[produit].classes, quantite: 10, unite: 'mL', quand: quand, soin: 's_autre', source: 'appli'}, extra || {})];
v = evaluer(PF, prescription([ligne('L1', AINS1)]), contexte({en_cours: enCours(AINS2, '2026-12-19T09:30:00+01:00')}), 'FAUX S-05 hier 22 h 30 avant');
ok(bloq(v, 'S-05', AINS1).length === 1, 'FAUX S-05 : autre AINS donné il y a 22 h 30 → bloqué (dans les 24 h)');
v = evaluer(PF, prescription([ligne('L1', AINS1)]), contexte({en_cours: enCours(AINS2, '2026-12-19T07:00:00+01:00')}), 'FAUX S-05 25 h avant');
ok(!bloq(v, 'S-05').length && v.ok, 'FAUX S-05 : autre AINS donné il y a 25 h, la veille → passe', v);
/* décision de Kevin du 20/12 : « un seul anti-inflammatoire à la fois » compté sur 24 h glissantes (pas le jour du calendrier) */
v = evaluer(PF, prescription([ligne('L1', AINS1)]), contexte({en_cours: enCours(AINS2, '2026-12-19T08:01:00+01:00')}), 'FAUX S-05 23 h 59 avant');
ok(bloq(v, 'S-05', AINS1).length === 1, 'FAUX S-05 : autre AINS donné il y a 23 h 59 (la veille) → bloqué (24 h glissantes)');
v = evaluer(PF, prescription([ligne('L1', AINS1)]), contexte({en_cours: enCours(AINS2, '2026-12-19T07:59:00+01:00')}), 'FAUX S-05 24 h 01 avant');
ok(!bloq(v, 'S-05').length && v.ok, 'FAUX S-05 : autre AINS donné il y a 24 h 01 → passe', v);
v = evaluer(PF, prescription([ligne('L1', AINS1)]), contexte({maintenant: '2026-12-20T23:59:00+01:00', en_cours: enCours(AINS2, '2026-12-20T00:01:00+01:00')}), 'FAUX S-05 même jour 23 h 58');
ok(bloq(v, 'S-05', AINS1).length === 1, 'FAUX S-05 : le même jour, 23 h 58 avant → bloqué');
v = evaluer(PF, prescription([ligne('L1', AINS1)]), contexte({maintenant: '2026-12-20T00:30:00+01:00', en_cours: enCours(AINS2, '2026-12-19T23:00:00+01:00')}), 'FAUX S-05 veille 23 h');
ok(bloq(v, 'S-05', AINS1).length === 1, 'FAUX S-05 : donné la veille à 23 h, il est 0 h 30 → bloqué (pas « un autre jour »)');
v = evaluer(PF, prescription([ligne('L1', AINS1)], {soin: 's_autre'}), contexte({en_cours: enCours(AINS2, MAINTENANT)}), 'FAUX S-05 même soin');
ok(v.ok, 'FAUX S-05 : les administrations du même soin ne comptent pas contre lui');
v = evaluer(PF, prescription([ligne('L1', AINS1)]), contexte({en_cours: undefined}), 'FAUX S-05 hors réseau');
ok(!v.ok && v.a_demander.indexOf('etat.ains_aujourdhui') >= 0, 'FAUX S-05 : traitements en cours inconnus (hors réseau) → question « AINS aujourd\'hui ? »', v);
v = repondre(PF, prescription([ligne('L1', AINS1)]), contexte({en_cours: undefined}), {'etat.ains_aujourdhui': true}, 'FAUX S-05 hors réseau oui');
ok(bloq(v, 'S-05').length === 1, 'FAUX S-05 : réponse « oui, déjà un AINS » → bloqué');
v = repondre(PF, prescription([ligne('L1', AINS1)]), contexte({en_cours: undefined}), {'etat.ains_aujourdhui': false}, 'FAUX S-05 hors réseau non');
ok(v.ok, 'FAUX S-05 : réponse « non » → passe', v);
v = evaluer(PF, prescription([ligne('L1', AINS2)]), contexte({en_cours: enCours(CORTICO, '2026-12-20T06:00:00+01:00')}), 'FAUX S-05b corticoïde');
ok(bloq(v, 'S-05', AINS2).length === 1 && bloq(v, 'S-05', AINS2)[0].regle_id === 'S-05b', 'FAUX S-05b : D avec un corticoïde donné ce matin → bloqué, affiché « S-05 »');
v = evaluer(PF, prescription([ligne('L1', CORTICO)]), contexte({en_cours: enCours(AINS2, '2026-12-20T06:00:00+01:00')}), 'FAUX S-05b sens inverse');
ok(bloq(v, 'S-05', CORTICO).length === 1, 'FAUX S-05b : sens inverse (corticoïde prescrit, D déjà donné) → bloqué');
v = evaluer(PF, prescription([ligne('L1', CORTICO)]), contexte({en_cours: enCours(VACCIN, '2026-12-20T01:00:00+01:00')}), 'FAUX S-06c vaccin même jour');
ok(bloq(v, 'S-06', CORTICO).length === 1, 'FAUX S-06c : vaccin le même jour → bloqué');
v = evaluer(PF, prescription([ligne('L1', CORTICO)]), contexte({en_cours: enCours(VACCIN, '2026-12-19T23:00:00+01:00')}), 'FAUX S-06c vaccin la veille');
ok(!bloq(v, 'S-06').length, 'FAUX S-06c : vaccin la veille au soir (« même jour » seulement) → passe');
v = evaluer(PF, prescription([ligne('L1', CORTICO)]), contexte({en_cours: enCours(VACCIN, '2026-12-19T23:30:00Z'), maintenant: '2026-12-20T00:45:00+01:00'}), 'FAUX même jour au fuseau');
ok(bloq(v, 'S-06').length === 1, 'FAUX : « même jour » compté au fuseau de la ferme (23 h 30 UTC = 0 h 30 le 20/12)');

/* S-10 plafond : 600 / 601, robot 300 / 301, déjà donné, réglage, robot inconnu */
const prop = (q, o) => prescription([ligne('L1', PROP, Object.assign({voie: 'drench', dose_ml: q, quantite: q}, o || {}))]);
const rep = {'etat.debout_avale': true};
v = evaluer(PF, prop(600), contexte({animal: {propylene_robot: false}, reponses: rep}), 'FAUX S-10 600');
ok(!bloq(v, 'S-10').length && !v.ajuste.length && v.ok, 'FAUX S-10 : 600 mL, vache hors robot → passe', v);
v = evaluer(PF, prop(601), contexte({animal: {propylene_robot: false}, reponses: rep}), 'FAUX S-10 601');
ok(bloq(v, 'S-10').length === 1 && v.ajuste.length === 1 && v.ajuste[0].dose_ml === 600, 'FAUX S-10 : 601 mL → bloqué, dose ramenée à 600 mL', v);
ok(/600 mL/.test(bloq(v, 'S-10')[0].message), 'FAUX S-10 : le message dit la limite (600 mL)', bloq(v, 'S-10')[0].message);
v = evaluer(PF, prop(300), contexte({animal: {propylene_robot: true}, reponses: rep}), 'FAUX S-10 robot 300');
ok(!bloq(v, 'S-10').length && v.ok, 'FAUX S-10 : vache au propylène du robot, 300 mL → passe', v);
v = evaluer(PF, prop(301), contexte({animal: {propylene_robot: true}, reponses: rep}), 'FAUX S-10 robot 301');
ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 300, 'FAUX S-10 : vache au robot, 301 mL → bloqué, ramené à 300 mL', v);
v = evaluer(PF, prop(450), contexte({animal: {propylene_robot: null, au_robot: true}, reponses: rep}), 'FAUX S-10 robot inconnu');
ok(!v.ok && v.a_demander.indexOf('animal.propylene_robot') >= 0, 'FAUX S-10 : 450 mL, propylène du robot inconnu → question');
v = evaluer(PF, prop(300), contexte({animal: {propylene_robot: null, au_robot: true}, reponses: rep}), 'FAUX S-10 300 sans savoir');
ok(v.ok, 'FAUX S-10 : 300 mL passe sans question (sous les deux limites)', v);
v = evaluer(PF, prop(450), contexte({animal: {propylene_robot: null, au_robot: false}, reponses: rep}), 'FAUX S-10 hors robot');
ok(v.ok, 'FAUX S-10 : vache pas au robot → pas de propylène du robot, 450 mL passe', v);
v = evaluer(PF, prop(300), contexte({animal: {propylene_robot: false}, en_cours: enCours(PROP, '2026-12-20T06:00:00+01:00', {quantite: 300}), reponses: rep}), 'FAUX S-10 déjà 300');
ok(v.ok, 'FAUX S-10 : 300 mL déjà donnés ce matin + 300 mL → 600 → passe', v);
v = evaluer(PF, prop(301), contexte({animal: {propylene_robot: false}, en_cours: enCours(PROP, '2026-12-20T06:00:00+01:00', {quantite: 300}), reponses: rep}), 'FAUX S-10 déjà 300 + 301');
ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 300, 'FAUX S-10 : 300 + 301 mL le même jour → bloqué, ramené à 300', v);
v = evaluer(PF, prop(300), contexte({animal: {propylene_robot: false}, en_cours: enCours(PROP, '2026-12-19T09:00:00+01:00', {quantite: 600}), reponses: rep}), 'FAUX S-10 hier');
ok(v.ok, 'FAUX S-10 : la veille ne compte pas', v);
v = evaluer(PF, prop(300), contexte({animal: {propylene_robot: false}, en_cours: undefined, reponses: rep}), 'FAUX S-10 hors réseau');
ok(!v.ok && v.a_demander.indexOf('etat.propylene_aujourdhui_ml') >= 0, 'FAUX S-10 : hors réseau → « combien déjà aujourd\'hui ? »');
v = evaluer(PF, prop(600), contexte({animal: {propylene_robot: false}, reglages: {'sante.v6.propylene_max_ml': 500}, reponses: rep}), 'FAUX S-10 réglage');
ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 500, 'FAUX S-10 : réglage de Kevin 500 mL → 600 bloqué, ramené à 500', v);
v = evaluer(PF, prop(250), contexte({animal: {propylene_robot: true}, reglages: {'sante.v6.propylene_max_ml': 500}, reponses: rep}), 'FAUX S-10 réglage robot');
ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 200, 'FAUX S-10 : réglage 500 mL, vache au robot (300 tout compris) → 200 mL au plus', v);
v = evaluer(PF, prop(300, {nb: 2, intervalle_h: 12, administrations: [{n: 1, prevu: MAINTENANT}, {n: 2, prevu: '2026-12-20T20:00:00+01:00'}]}), contexte({animal: {propylene_robot: false}, reponses: rep}), 'FAUX S-10 2 par jour');
ok(!bloq(v, 'S-10').length, 'FAUX S-10 : 2 × 300 mL le même jour (plan daté) → 600 → passe', v);
v = evaluer(PF, prop(301, {nb: 2, intervalle_h: 12, administrations: [{n: 1, prevu: MAINTENANT}, {n: 2, prevu: '2026-12-20T20:00:00+01:00'}]}), contexte({animal: {propylene_robot: false}, reponses: rep}), 'FAUX S-10 2 × 301');
ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 300, 'FAUX S-10 : 2 × 301 mL le même jour → bloqué, 300 mL par prise', v);

/* S-04b (décision de Kevin du 20/12) : un produit visé par son id (matériel par la bouche, sans classe) suit la même règle que le bolus */
const PJ = prescription([ligne('L1', 'P-910', {voie: 'orale', unite: 'aimant', dose_ml: null, quantite: 1})]);
v = evaluer(PF, PJ, contexte({etat: {debout_avale: true}}), 'FAUX S-04b question');
ok(!v.ok && v.a_demander.indexOf('etat.debout_avale') >= 0, 'FAUX S-04b : « debout et avale ? » toujours demandé à l\'écran (jamais repris de l\'état)', v);
v = evaluer(PF, PJ, contexte({reponses: {'etat.debout_avale': false}}), 'FAUX S-04b salarié couchée');
ok(bloq(v, 'S-04b').length === 1 && bloq(v, 'S-04b')[0].levee === 'direction' && bloq(v, 'S-04b')[0].regle === 'S-04', 'FAUX S-04b : salarié, vache couchée → bloqué, affiché « S-04 », levable par Kevin ou Xavier');
v = evaluer(PF, PJ, contexte({reponses: {'etat.debout_avale': true}}), 'FAUX S-04b salarié debout');
ok(v.ok, 'FAUX S-04b : salarié, vache debout qui avale → passe', v);
v = evaluer(PF, PJ, contexte({direction: true, reponses: {'etat.debout_avale': false, 'etat.sur_sternum': true, 'etat.avale': true}}), 'FAUX S-04b direction sternum');
ok(v.ok, 'FAUX S-04b : Kevin ou Xavier, couchée calée sur le sternum et qui avale → passe', v);
v = evaluer(PF, PJ, contexte({direction: true, reponses: {'etat.debout_avale': false, 'etat.sur_sternum': false, 'etat.avale': true}}), 'FAUX S-04b direction à plat');
ok(bloq(v, 'S-04b').length === 1 && bloq(v, 'S-04b')[0].levee === null, 'FAUX S-04b : vache à plat → bloqué pour tous');
v = evaluer(PF, prescription([ligne('L1', AINS1, {voie: 'orale'})]), contexte({reponses: {'etat.debout_avale': false}}), 'FAUX S-04b autre produit');
ok(!bloq(v, 'S-04b').length, 'FAUX S-04b : un autre produit par la bouche (sans classe bolus ni drench) n\'est pas visé');

/* S-04 réservé : salarié / direction, réponse obligatoire (jamais déduite) */
const PB = prescription([ligne('L1', BOLUS, {voie: 'bolus', unite: 'bolus', dose_ml: null, quantite: 1})]);
v = evaluer(PF, PB, contexte({etat: {debout_avale: true}}), 'FAUX S-04 état connu');
ok(!v.ok && v.a_demander.indexOf('etat.debout_avale') >= 0, 'FAUX S-04 : « debout et avale » est toujours demandé à l\'écran (jamais repris de l\'état ni du robot)', v);
ok(!C.questions(PF, PB, contexte({etat: {debout_avale: true}}))[0].propose, 'FAUX S-04 : aucune réponse proposée pour cette question');
v = evaluer(PF, PB, contexte({reponses: {'etat.debout_avale': false}}), 'FAUX S-04 salarié couchée');
ok(bloq(v, 'S-04').length === 1 && bloq(v, 'S-04')[0].levee === 'direction' && !v.ok, 'FAUX S-04 : salarié, vache couchée → bloqué, levable par Kevin ou Xavier');
v = evaluer(PF, PB, contexte({reponses: {'etat.debout_avale': true}}), 'FAUX S-04 salarié debout');
ok(v.ok, 'FAUX S-04 : salarié, vache debout qui avale → passe', v);
v = evaluer(PF, PB, contexte({direction: true, reponses: {'etat.debout_avale': false}}), 'FAUX S-04 direction inconnu');
ok(!v.ok && v.a_demander.indexOf('etat.sur_sternum') >= 0, 'FAUX S-04 : direction, couchée → « calée sur le sternum ? »');
v = evaluer(PF, PB, contexte({direction: true, reponses: {'etat.debout_avale': false, 'etat.sur_sternum': true, 'etat.avale': true}}), 'FAUX S-04 direction sternum');
ok(v.ok && v.avertissements.some(a => a.regle === 'S-04' && a.levee === 'direction'), 'FAUX S-04 : direction, calée sur le sternum et avale → levé (à lire)', v);
v = evaluer(PF, PB, contexte({direction: true, reponses: {'etat.debout_avale': false, 'etat.sur_sternum': false, 'etat.avale': true}}), 'FAUX S-04 direction à plat');
ok(bloq(v, 'S-04').length === 1 && bloq(v, 'S-04')[0].levee === null && /plat/.test(bloq(v, 'S-04')[0].message), 'FAUX S-04 : direction, vache à plat → bloqué pour tous');

/* K-IV : voie en veine, voie au choix */
v = evaluer(PF, prescription([ligne('L1', 'P-902', {voie: 'IV'})]), contexte(), 'FAUX K-IV salarié');
ok(bloq(v, 'K-IV').length === 1 && bloq(v, 'K-IV')[0].levee === 'direction', 'FAUX K-IV : salarié, injection en veine → bloqué (Kevin ou Xavier)');
v = evaluer(PF, prescription([ligne('L1', 'P-902', {voie: 'IV'})]), contexte({direction: true}), 'FAUX K-IV direction');
ok(!bloq(v, 'K-IV').length && !v.avertissements.some(a => a.regle === 'K-IV'), 'FAUX K-IV : direction → rien (ni blocage ni texte)', v);
v = evaluer(PF, prescription([ligne('L1', 'P-902', {voie: 'autre', voies: ['IV', 'IM', 'SC']})]), contexte(), 'FAUX K-IV voie au choix');
ok(!bloq(v, 'K-IV').length && v.avertissements.some(a => a.regle === 'K-IV' && /IM ou SC/.test(a.message)), 'FAUX K-IV : « IV ou IM ou SC » → pas bloqué, « IM ou SC seulement » à lire', v);
v = evaluer(PF, prescription([ligne('L1', 'P-902', {voie: 'autre', voies: ['IV', 'IM', 'SC'], voie_choisie: 'IV'})]), contexte(), 'FAUX K-IV voie choisie');
ok(bloq(v, 'K-IV').length === 1, 'FAUX K-IV : voie choisie « IV » par un salarié → bloqué');
v = evaluer(PF, prescription([ligne('L1', 'P-902', {voie: 'autre'})]), contexte(), 'FAUX K-IV voies de la carte');
ok(v.ok, 'FAUX : ligne « autre » sans voies → pas de faux blocage', v);

/* sauf : exception connue */
v = evaluer(PF, prescription([ligne('L1', SULFA)]), contexte({animal: {categorie: 'genisse', gestante: false}}), 'FAUX sauf robot');
ok(!v.ok && !v.bloquants.length, 'FAUX sauf : « pas pleine » du robot n\'écarte pas la règle seul (à confirmer)', v);
v = evaluer(PF, prescription([ligne('L1', SULFA)]), contexte({animal: {categorie: 'genisse', gestante: false}, reglages: {'sante.v6.securite_robot': 'sauter'}}), 'FAUX sauf');
ok(v.ok, 'FAUX sauf : génisse connue « pas pleine » (réglage sauter) → pas de question « vêle bientôt ? »', v);
v = evaluer(PF, prescription([ligne('L1', SULFA)]), contexte({animal: {categorie: 'genisse', gestante: null, gestation_j: null}, reponses: {'animal.gestante': false}}), 'FAUX sauf réponse');
ok(v.ok, 'FAUX sauf : réponse « pas pleine » → passe');
v = evaluer(PF, prescription([ligne('L1', SULFA)]), contexte({animal: {categorie: 'genisse', gestante: true, gestation_j: 200}}), 'FAUX sauf pleine');
ok(v.a_demander.indexOf('etat.vele_moins_2_mois') >= 0 && bloq(v, 'S-07').length === 1, 'FAUX : génisse pleine → S-07 bloque et « vêle bientôt ? » est demandé');

/* contrôles de base */
v = evaluer(PF, prescription([ligne('L1', 'P-999')]), contexte({direction: true}), 'FAUX produit inconnu');
ok(bloq(v, 'PRODUIT').length === 1 && bloq(v, 'PRODUIT')[0].levee === null, 'FAUX : produit absent de la pharmacie → bloqué pour tous');
v = evaluer(PF, prescription([ligne('L1', 'P-990')]), contexte(), 'FAUX produit retiré');
ok(bloq(v, 'PRODUIT').length === 1 && /retiré.*À la place : Produit B/.test(bloq(v, 'PRODUIT')[0].message), 'FAUX : produit retiré → bloqué, le remplaçant est dit', bloq(v, 'PRODUIT'));
const reserve = ligne('L1', 'P-902', {etat: 'reserve', reserve: true, qui: ['direction'], qui_texte: 'Kevin ou Xavier', dose_ml: null, quantite: null});
v = evaluer(PF, prescription([reserve]), contexte(), 'FAUX geste réservé salarié');
ok(bloq(v, 'QUI').length === 1 && bloq(v, 'QUI')[0].levee === 'direction' && /Kevin ou Xavier/.test(bloq(v, 'QUI')[0].message), 'FAUX : geste réservé → bloqué pour le salarié, levable par la direction');
v = evaluer(PF, prescription([ligne('L1', 'P-902', {etat: 'reserve', reserve: true, qui: ['veterinaire'], qui_texte: 'le vétérinaire'})]), contexte({direction: true}), 'FAUX geste du vétérinaire');
ok(bloq(v, 'QUI').length === 1 && bloq(v, 'QUI')[0].levee === null, 'FAUX : geste du vétérinaire → bloqué même pour Kevin ou Xavier');
v = evaluer(PF, prescription([ligne('L1', 'P-902', {etat: 'a_completer', dose_ml: null, quantite: null})]), contexte({direction: true}), 'FAUX à compléter direction');
ok(v.ok && v.avertissements.some(a => a.regle === 'A_COMPLETER'), 'FAUX : à compléter → levé pour la direction (à lire), bloqué pour un salarié');
v = evaluer(PF, prescription([ligne('L1', 'P-902')], {manque: ['poids', 'animal.gestante']}), contexte({animal: {poids_kg: null}, reglages: {'sante.v6.poids_defaut': '{"vache": 650}'}}), 'FAUX manque');
ok(!v.ok && v.a_demander.indexOf('animal.poids_kg') >= 0 && v.a_demander.indexOf('animal.gestante') >= 0, 'FAUX : ce que la prescription attend (poids, condition) est demandé');
const qp = C.questions(PF, prescription([ligne('L1', 'P-902')], {manque: ['poids']}), contexte({animal: {poids_kg: null}, reglages: {'sante.v6.poids_defaut': '{"vache": 650}'}}))[0];
ok(qp.fait === 'animal.poids_kg' && qp.type === 'nombre' && qp.propose && qp.propose.v === 650, 'FAUX : question du poids, poids habituel du réglage proposé', qp);
v = evaluer(PF, prescription([ligne('L1', 'P-902', {etat: 'hors_condition'})]), contexte({animal: {gestante: true}}), 'FAUX hors condition');
ok(v.ok, 'FAUX : une ligne hors condition (pas donnée) n\'est jamais bloquée');
v = evaluer(PF, {carte: 'X-99', erreur: 'carte inconnue : X-99', lignes: [], manque: []}, contexte(), 'FAUX carte inconnue');
ok(!v.ok && v.bloquants.length === 1, 'FAUX : carte inconnue → bloqué');
v = evaluer(PF, null, contexte(), 'FAUX sans prescription');
ok(!v.ok, 'FAUX : pas de prescription → pas « ok »');

/* rappels et calcul */
v = evaluer(PF, prescription([ligne('L1', 'P-902')]), contexte(), 'FAUX rappels');
ok(v.rappels.some(r => r.regle === 'S-11') && v.rappels.some(r => r.regle === 'S-01' && r.message.indexOf(FORMULE) >= 0) && !v.rappels.some(r => r.regle === 'S-03'),
  'FAUX : rappels S-01 (formule exacte) et S-11 sur la fiche de soin ; S-03 (calcul) jamais évaluée');
v = evaluer(PF, prescription([ligne('L1', 'P-902')]), contexte({animal: {au_robot: false}}), 'FAUX rappels hors robot');
ok(!v.rappels.some(r => r.regle === 'S-11'), 'FAUX : animal pas au robot → pas de rappel Horizon');
v = evaluer(PF, prescription([]), contexte(), 'FAUX carte sans médicament');
ok(v.ok && !v.rappels.length, 'FAUX : carte sans médicament → rien à contrôler');

/* déterminisme et rapidité */
const Pgros = prescription([ligne('L1', AINS1), ligne('L2', SULFA), ligne('L3', PROP, {voie: 'drench', dose_ml: 300, quantite: 300})]);
const cg = contexte({animal: {propylene_robot: false}, en_cours: enCours(CORTICO, MAINTENANT), reponses: rep});
ok(JSON.stringify(C.evaluer(PF, Pgros, cg)) === JSON.stringify(C.evaluer(PF, Pgros, cg)), 'même entrée → même verdict (le serveur refait le calcul)');
ok(JSON.stringify(cg.reponses_securite) === JSON.stringify(rep) && cg.animal.gestante === false, 'le contexte donné n\'est pas modifié');
let t0 = process.hrtime.bigint();
for (let i = 0; i < 1000; i++) C.evaluer(PF, Pgros, cg);
let ms = Number(process.hrtime.bigint() - t0) / 1e6;
ok(ms < 1000, '1 000 contrôles en moins d\'une seconde (' + Math.round(ms) + ' ms)');

/* ---------- 2. vraies règles (hors dépôt) ---------- */
const DIR = process.env.ARVORIK_V6_DIR;
const fR = DIR && path.join(DIR, 'donnees', 'regles_S.json'), fC = DIR && path.join(DIR, 'donnees', 'classes_produits.json');
if (!DIR || !fs.existsSync(fR) || !fs.existsSync(fC)) {
  console.log('SAUTE partie 2 (vraies règles) : ' + (!DIR ? 'ARVORIK_V6_DIR absent' : 'regles_S.json ou classes_produits.json absent'));
} else (function reel() {
  const regles = JSON.parse(fs.readFileSync(fR, 'utf8')).regles, classes = JSON.parse(fs.readFileSync(fC, 'utf8')).produits;
  /* les produits : paquet réel déposé, sinon construit en mémoire par l'outil du lot 4, sinon la liste du JSON v6 */
  let paquet = null, origine = '';
  const fP = process.env.ARVORIK_V6_PAQUET || path.join(DIR, 'paquet', 'sante_v6_paquet.json');
  if (fs.existsSync(fP)) { paquet = JSON.parse(fs.readFileSync(fP, 'utf8')); origine = fP; }
  if (!paquet) try {
    const T = require(path.join(RACINE, 'outils', 'sante6_paquet.js'));
    paquet = T.construire({sources: path.join(DIR, 'sources'), donnees: path.join(DIR, 'donnees')}).paquet; origine = 'outils/sante6_paquet.js (en mémoire)';
  } catch (e) { console.log('note : paquet non construit (' + e.message.split('\n')[0] + ')'); }
  if (!paquet) {
    const enc = JSON.parse(fs.readFileSync(path.join(DIR, 'sources', 'encyclopedie_v6_logiciel.json'), 'utf8'));
    paquet = {formule_appel: enc.formule_appel, produits: {}, cartes: {}};
    enc.produits.forEach(p => { paquet.produits[p.id] = {id: p.id, nom: p.nom, statut: p.statut === 'gardé' ? 'garde' : 'retire', classes: [], ordonnance: {statut: 'protocole_de_soins'}}; });
    origine = 'JSON v6 (ordonnances supposées reçues : déclaration du 20/12)';
  }
  console.log('partie 2 : produits de ' + origine);
  paquet = copie(paquet);
  paquet.regles = regles;                                                   // toujours les règles livrées par le lot 3
  Object.keys(classes).forEach(id => { if (paquet.produits[id]) paquet.produits[id].classes = classes[id].classes; });
  const P_ = paquet.produits, R_ = id => regles.filter(r => r.id === id)[0];
  ok(paquet.formule_appel === FORMULE, 'réel : formule d\'appel exacte dans le paquet');

  /* forme des données */
  for (let i = 1; i <= 12; i++) { const id = 'S-' + String(i).padStart(2, '0'); ok(!!R_(id), 'réel : règle ' + id + ' présente'); }
  ok(regles.every(r => S6.C.TYPES_REGLE.indexOf(r.type) >= 0 && S6.C.NIVEAUX_REGLE.indexOf(r.niveau) >= 0), 'réel : types et niveaux du contrat');
  ok(regles.every(r => String(r.texte || '').length > 10 && String(r.message || '').length > 5), 'réel : chaque règle a son texte (PDF) et son message');
  ok(regles.filter(r => r.niveau === 'bloquant').every(r => r.appel === 'formule' || r.appel === 'direct'), 'réel : chaque règle bloquante a sa consigne d\'appel');
  ok(regles.every(r => [].concat((r.quand || {}).produits || [], (r.avec || {}).produits || []).every(id => P_[id] && P_[id].statut === 'garde')), 'réel : chaque produit visé existe et est gardé');
  ok(regles.every(r => [].concat((r.quand || {}).classes || [], (r.avec || {}).classes || []).every(c => S6.C.CLASSES.indexOf(c) >= 0)), 'réel : classes du contrat');
  ok(regles.every(r => (r.si || []).concat(r.si_levee || [], r.sauf || []).every(f => S6.C.OPS.indexOf(f.op) >= 0)), 'réel : opérateurs du contrat');
  const gardes = Object.keys(P_).filter(id => P_[id].statut === 'garde');
  ok(gardes.length === 48 || origine.indexOf('JSON') >= 0, 'réel : 48 produits gardés', gardes.length);
  ok(gardes.every(id => classes[id] && Array.isArray(classes[id].justification)), 'réel : chaque produit gardé a ses classes et leur justification');
  ok(Object.keys(classes).every(id => classes[id].justification.every(j => j.phrase && j.page)), 'réel : chaque classe cite une phrase et une page du PDF');
  const noms = Object.keys(P_).map(id => P_[id].nom).filter(n => n && n.length > 4).map(n => n.split(/[\s(]/)[0]).filter(n => n.length > 4);
  ok(noms.every(n => CODE.indexOf(n) < 0), 'réel : aucun nom de produit de la ferme dans sante6/controles.js', noms.filter(n => CODE.indexOf(n) >= 0));
  const JS = JSON.stringify(regles);
  ok(!/€|\bprix\b|\bco[uû]ts?\b|\btarifs?\b|factur/i.test(JS), 'réel : aucun mot de prix dans les règles');
  ok(JS.indexOf(FORMULE) >= 0, 'réel : la formule d\'appel exacte est dans les règles (S-01)');

  /* produits retrouvés par les données (aucun nom ici) */
  const deClasse = c => gardes.filter(id => (P_[id].classes || []).indexOf(c) >= 0);
  const vise = id => R_(id).quand.produits[0];
  const SULF = deClasse('sulfamide_tmp')[0], DIU = vise('S-06'), CORT = vise('S-09'), XY = vise('S-08'), HAL = vise('S-12'), AINS_A = vise('S-05b'), AINS_B = vise('S-05c');
  const PROPY = deClasse('propylene')[0], BOL = deClasse('bolus')[0], DRE = deClasse('drench').filter(id => deClasse('propylene').indexOf(id) < 0)[0];
  const AUTRE_CORT = deClasse('corticoide').filter(id => id !== CORT)[0];
  ok(!!(SULF && DIU && CORT && XY && HAL && AINS_A && AINS_B && PROPY && BOL && DRE && AUTRE_CORT), 'réel : les produits des règles sont retrouvés par leurs classes');
  ok(deClasse('ains').length >= 2 && deClasse('antibiotique').length >= 10, 'réel : anti-inflammatoires et antibiotiques classés');
  const L = (id, produit, o) => ligne(id, produit, Object.assign({produit_nom: P_[produit].nom}, o || {}));
  const ctxR = o => contexte(o);
  const neutre = {'etat.debout_avale': true, 'etat.infection': false, 'etat.vaccin_aujourdhui': false, 'etat.deshydrate': false, 'etat.a_jeun': false, 'etat.faible': false};
  const vide = Object.assign({}, neutre, {'animal.gestante': false});

  /* --- mission § 3.3 : chaque interdit bloque, et le cas voisin passe --- */
  // gestation
  v = evaluer(paquet, prescription([L('a', SULF)]), ctxR({animal: {gestante: true, gestation_j: 90}}), 'réel S-07 pleine');
  ok(bloq(v, 'S-07', SULF).length === 1 && bloq(v, 'S-07', SULF)[0].levee === null, 'réel S-07 : sulfamide-triméthoprime chez la vache pleine → bloqué');
  v = evaluer(paquet, prescription([L('a', SULF)]), ctxR({animal: {gestante: false, gestation_j: 0}}), 'réel S-07 vide robot');
  ok(!v.ok && !v.bloquants.length && v.a_demander[0] === 'animal.gestante', 'réel S-07 : « vide » dit par le robot → à confirmer (le robot ne débloque jamais seul)', v);
  v = evaluer(paquet, prescription([L('a', SULF)]), ctxR({animal: {gestante: false, gestation_j: 0}, reponses: {'animal.gestante': false}}), 'réel S-07 vide');
  ok(!bloq(v, 'S-07').length && v.ok, 'réel S-07 : vache vide (confirmé) → passe', v);
  v = evaluer(paquet, prescription([L('a', SULF)]), ctxR({animal: {gestante: false, gestation_j: null, inseminee: true}}), 'réel S-07 inséminée');
  ok(bloq(v, 'S-07', SULF).length === 1, 'réel S-07 : inséminée non confirmée = gestante possible → bloqué');
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IM'})]), ctxR({animal: {gestante: false, inseminee: true}, reponses: Object.assign({}, vide)}), 'réel S-06 inséminée');
  ok(bloq(v, 'S-06', DIU).length === 1 && bloq(v, 'S-06', DIU)[0].levee === null, 'réel S-06 : Diurizone, vache inséminée → bloqué (même si l\'écran dit « pas pleine »)');
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IM'})]), ctxR({animal: {gestante: false, inseminee: false}, reponses: vide}), 'réel S-06 non inséminée');
  ok(!bloq(v, 'S-06').length && v.ok, 'réel S-06 : vache non inséminée, « pas pleine » confirmé → passe', v);
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IM'})]), ctxR({animal: {gestante: false, inseminee: null}, reponses: neutre}), 'réel S-06 inséminée inconnu');
  ok(!v.ok && !bloq(v, 'S-06').length && v.a_demander.indexOf('animal.gestante') >= 0, 'réel S-06 : inséminée inconnu → question « Elle est pleine ? »', v);
  v = evaluer(paquet, prescription([L('a', CORT)]), ctxR({animal: {gestante: false, gestation_j: 125, inseminee: true}}), 'réel S-09 inséminée');
  ok(bloq(v, 'S-09', CORT).length === 1, 'réel S-09 : inséminée depuis 125 j → bloqué comme une vache pleine');
  v = evaluer(paquet, prescription([L('a', SULF, {voie: 'IM'})]), ctxR({animal: {gestante: false}, reponses: {'animal.gestante': false}}), 'réel Trisulmix IM salarié');
  ok(!bloq(v, 'K-IV').length && v.ok, 'réel : 1re injection en IM par un salarié (Kevin et Xavier absents), vache vide → passe', v);
  v = evaluer(paquet, prescription([L('a', SULF, {voie: 'IV'})]), ctxR({animal: {gestante: false}, reponses: {'animal.gestante': false}}), 'réel Trisulmix IV salarié');
  ok(bloq(v, 'K-IV').length === 1, 'réel : la même en veine par un salarié → bloquée (aucune IV par un salarié)');
  v = evaluer(paquet, prescription([L('a', SULF)]), ctxR({animal: {gestante: null, gestation_j: null}}), 'réel S-07 inconnu');
  ok(!v.ok && v.a_demander[0] === 'animal.gestante', 'réel S-07 : inconnu → « Elle est pleine ? »', v.a_demander);
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IM'})]), ctxR({animal: {gestante: true, gestation_j: 30}, reponses: neutre}), 'réel S-06 pleine');
  ok(bloq(v, 'S-06', DIU).length === 1, 'réel S-06 : diurétique (Diurizone) pendant la gestation → bloqué');
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IM'})]), ctxR({animal: {gestante: false, gestation_j: 0}, reponses: vide}), 'réel S-06 vide');
  ok(!bloq(v, 'S-06').length && v.ok, 'réel S-06 : vache vide, sans infection ni vaccin ni AINS → passe', v);
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IM'})]), ctxR({animal: {gestante: false}}), 'réel S-06 infection inconnue');
  ok(!v.ok && v.a_demander.indexOf('etat.infection') >= 0, 'réel S-06 : infection inconnue → question');
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IM'})]), ctxR({animal: {gestante: false}, reponses: Object.assign({}, neutre, {'etat.infection': true})}), 'réel S-06 infection');
  ok(bloq(v, 'S-06', DIU).length === 1, 'réel S-06 : infection (mammite, métrite, fièvre) → bloqué');
  v = evaluer(paquet, prescription([L('a', CORT)]), ctxR({animal: {gestante: true, gestation_j: 119}, reponses: {'animal.gestation_j': 119}}), 'réel S-09 119 j');
  ok(!bloq(v, 'S-09').length && v.ok, 'réel S-09 : 119 j de gestation (confirmé) → passe', v);
  v = evaluer(paquet, prescription([L('a', CORT)]), ctxR({animal: {gestante: true, gestation_j: 119}}), 'réel S-09 119 j robot');
  ok(!v.ok && v.a_demander.indexOf('animal.gestation_j') >= 0, 'réel S-09 : 119 j dits par le robot → à confirmer');
  v = evaluer(paquet, prescription([L('a', CORT)]), ctxR({animal: {gestante: true, gestation_j: 120}}), 'réel S-09 120 j');
  ok(bloq(v, 'S-09', CORT).length === 1 && bloq(v, 'S-09', CORT)[0].levee === null, 'réel S-09 : 120 j de gestation → bloqué (Histabiosone)');
  // anti-inflammatoires
  v = evaluer(paquet, prescription([L('a', AINS_A), L('b', AINS_B)]), ctxR(), 'réel S-05 deux AINS');
  ok(bloq(v, 'S-05', AINS_A).length >= 1 && bloq(v, 'S-05', AINS_B).length >= 1, 'réel S-05 : deux anti-inflammatoires ensemble → bloqués');
  v = evaluer(paquet, prescription([L('a', AINS_A)]), ctxR(), 'réel S-05 seul');
  ok(v.ok && v.avertissements.some(a => a.regle === 'S-05'), 'réel S-05 : un seul anti-inflammatoire → passe (avertissement ulcère, foie… à lire)', v);
  const ec = (produit, quand) => [{produit: produit, classes: P_[produit].classes, quantite: 10, unite: 'mL', quand: quand, soin: 's_x', source: 'horizon'}];
  v = evaluer(paquet, prescription([L('a', AINS_A)]), ctxR({en_cours: ec(AINS_B, '2026-12-20T06:00:00+01:00')}), 'réel S-05 en cours');
  ok(bloq(v, 'S-05', AINS_A).length >= 1, 'réel S-05 : Metacam après le Ketink du matin → bloqué');
  v = evaluer(paquet, prescription([L('a', AINS_A)]), ctxR({en_cours: ec(CORT, '2026-12-20T06:00:00+01:00')}), 'réel S-05 Metacam + corticoïde');
  ok(bloq(v, 'S-05', AINS_A).length === 1, 'réel S-05 : Metacam jamais avec un corticoïde (Histabiosone du matin) → bloqué');
  v = evaluer(paquet, prescription([L('a', AINS_A)]), ctxR({en_cours: ec(AUTRE_CORT, '2026-12-20T06:00:00+01:00')}), 'réel S-05 Metacam + autre corticoïde');
  ok(bloq(v, 'S-05', AINS_A).length === 1, 'réel S-05 : Metacam avec un autre corticoïde (classe) → bloqué');
  v = evaluer(paquet, prescription([L('a', AINS_B)]), ctxR({en_cours: ec(CORT, '2026-12-19T09:00:00+01:00')}), 'réel S-05 Ketink corticoïde 23 h');
  ok(bloq(v, 'S-05', AINS_B).length === 1, 'réel S-05 : Ketink, corticoïde donné il y a 23 h (ni dans les 24 h) → bloqué');
  v = evaluer(paquet, prescription([L('a', AINS_B)]), ctxR({en_cours: ec(CORT, '2026-12-19T07:00:00+01:00')}), 'réel S-05 Ketink corticoïde 25 h');
  ok(!bloq(v, 'S-05').length && v.ok, 'réel S-05 : Ketink, corticoïde donné il y a 25 h (la veille) → passe', v);
  /* décision de Kevin du 20/12 : compté sur 24 h glissantes */
  ['S-05', 'S-05b', 'S-05c'].forEach(id => ok(R_(id) && R_(id).avec.fenetre_h === 24 && !R_(id).avec.meme_jour && /24 h/.test(R_(id).decision_kevin || ''), 'réel ' + id + ' : fenêtre de 24 h glissantes, pas le jour du calendrier (décision de Kevin)', R_(id) && R_(id).avec));
  v = evaluer(paquet, prescription([L('a', AINS_A)]), ctxR({en_cours: ec(AINS_B, '2026-12-19T08:01:00+01:00')}), 'réel S-05 23 h 59');
  ok(bloq(v, 'S-05', AINS_A).length >= 1, 'réel S-05 : autre anti-inflammatoire donné il y a 23 h 59 → bloqué');
  v = evaluer(paquet, prescription([L('a', AINS_A)]), ctxR({en_cours: ec(AINS_B, '2026-12-19T07:59:00+01:00')}), 'réel S-05 24 h 01');
  ok(!bloq(v, 'S-05').length && v.ok, 'réel S-05 : autre anti-inflammatoire donné il y a 24 h 01 → passe', v);
  v = evaluer(paquet, prescription([L('a', AINS_B)]), ctxR({en_cours: ec(AINS_A, '2026-12-19T08:01:00+01:00')}), 'réel S-05 sens inverse 23 h 59');
  ok(bloq(v, 'S-05', AINS_B).length >= 1, 'réel S-05 : dans l\'autre sens, 23 h 59 → bloqué');
  v = evaluer(paquet, prescription([L('a', AINS_B)]), ctxR({en_cours: ec(AINS_A, '2026-12-19T07:59:00+01:00')}), 'réel S-05 sens inverse 24 h 01');
  ok(!bloq(v, 'S-05').length && v.ok, 'réel S-05 : dans l\'autre sens, 24 h 01 → passe', v);
  v = evaluer(paquet, prescription([L('a', AINS_A)]), ctxR({en_cours: undefined}), 'réel S-05 hors réseau');
  ok(!v.ok && v.a_demander.indexOf('etat.ains_aujourdhui') >= 0 && v.a_demander.indexOf('etat.corticoide_aujourdhui') >= 0, 'réel S-05 : hors réseau → « anti-inflammatoire ? corticoïde ? aujourd\'hui »', v.a_demander);
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IM'})]), ctxR({animal: {gestante: false}, en_cours: ec(AINS_B, '2026-12-20T06:00:00+01:00'), reponses: neutre}), 'réel S-06 Diurizone + AINS');
  ok(bloq(v, 'S-06', DIU).length >= 1, 'réel S-06 : Diurizone le même jour qu\'un anti-inflammatoire → bloqué');
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IM'})]), ctxR({animal: {gestante: false}, en_cours: ec(AINS_B, '2026-12-19T09:00:00+01:00'), reponses: neutre}), 'réel S-06 AINS la veille');
  ok(!bloq(v, 'S-06').length, 'réel S-06 : anti-inflammatoire la veille → la Diurizone passe (« même jour »)', v.bloquants);
  v = evaluer(paquet, prescription([L('a', AINS_B)]), ctxR({en_cours: ec(DIU, '2026-12-20T06:00:00+01:00')}), 'réel S-06 sens inverse');
  ok(bloq(v, 'S-06', AINS_B).length >= 1, 'réel S-06 : anti-inflammatoire le jour de la Diurizone (sens inverse) → bloqué');
  // Xylexx
  v = evaluer(paquet, prescription([L('a', XY)]), ctxR({animal: {categorie: 'veau', age_j: 6, poids_kg: 50}}), 'réel S-08 6 j');
  ok(bloq(v, 'S-08', XY).length === 1, 'réel S-08 : veau de 6 jours → bloqué');
  v = evaluer(paquet, prescription([L('a', XY)]), ctxR({animal: {categorie: 'veau', age_j: 7, poids_kg: 50}}), 'réel S-08 7 j');
  ok(!bloq(v, 'S-08').length && v.ok, 'réel S-08 : veau de 7 jours → passe', v);
  // propylène
  const PP = (q, o) => prescription([L('a', PROPY, Object.assign({voie: 'drench', dose_ml: q, quantite: q, unite: 'mL'}, o || {}))]);
  const rp = {'etat.debout_avale': true};
  v = evaluer(paquet, PP(600), ctxR({animal: {propylene_robot: false}, reponses: rp}), 'réel S-10 600');
  ok(!bloq(v, 'S-10').length && v.ok, 'réel S-10 : 600 mL par jour, hors robot → passe', v);
  v = evaluer(paquet, PP(601), ctxR({animal: {propylene_robot: false}, reponses: rp}), 'réel S-10 601');
  ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 600, 'réel S-10 : 601 mL → bloqué, ramené à 600 mL', v);
  v = evaluer(paquet, PP(300), ctxR({animal: {propylene_robot: true}, reponses: rp}), 'réel S-10 robot 300');
  ok(!bloq(v, 'S-10').length && v.ok, 'réel S-10 : vache au propylène du robot, 300 mL → passe', v);
  v = evaluer(paquet, PP(301), ctxR({animal: {propylene_robot: true}, reponses: rp}), 'réel S-10 robot 301');
  ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 300, 'réel S-10 : vache au robot, 301 mL → bloqué, ramené à 300 mL', v);
  v = evaluer(paquet, PP(600), ctxR({animal: {propylene_robot: true}, reponses: rp}), 'réel S-10 robot 600');
  ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 300 && /300 mL/.test(bloq(v, 'S-10')[0].message), 'réel S-10 : 600 mL saisis pour une vache au robot → 300 mL (cas 10 de la mission)', v);
  v = evaluer(paquet, PP(300), ctxR({animal: {propylene_robot: false}, en_cours: [{produit: PROPY, classes: P_[PROPY].classes, quantite: 300, unite: 'mL', quand: '2026-12-20T07:00:00+01:00', soin: 's_x', source: 'appli'}], reponses: rp}), 'réel S-10 déjà 300');
  ok(v.ok, 'réel S-10 : 300 mL déjà donnés + 300 mL (hors robot) → passe', v);
  v = evaluer(paquet, PP(301), ctxR({animal: {propylene_robot: false}, en_cours: [{produit: PROPY, classes: P_[PROPY].classes, quantite: 300, unite: 'mL', quand: '2026-12-20T07:00:00+01:00', soin: 's_x', source: 'appli'}], reponses: rp}), 'réel S-10 déjà 300 + 301');
  ok(bloq(v, 'S-10').length === 1, 'réel S-10 : 300 + 301 mL le même jour → bloqué');
  // nouveau rythme de la cétose (décision de Kevin n° 10) : le plafond reste bloquant, jour par jour
  const jours = js => js.map((j, i) => ({n: i + 1, prevu: '2026-12-' + String(20 + j).padStart(2, '0') + 'T08:00:00+01:00'}));
  v = evaluer(paquet, PP(600, {nb: 3, intervalle_h: 48, administrations: jours([0, 2, 4])}), ctxR({animal: {propylene_robot: false}, reponses: rp}), 'réel S-10 J1 J3 J5');
  ok(!bloq(v, 'S-10').length && v.ok, 'réel S-10 : 600 mL à J1, J3, J5, vache hors robot → passe', v);
  v = evaluer(paquet, PP(600, {nb: 3, intervalle_h: 48, administrations: jours([0, 2, 4])}), ctxR({animal: {propylene_robot: true}, reponses: rp}), 'réel S-10 J1 J3 J5 robot');
  ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 300, 'réel S-10 : 600 mL à J1, J3, J5 pour une vache au robot → bloqué, 300 mL', v);
  v = evaluer(paquet, PP(300, {nb: 5, intervalle_h: 24, administrations: jours([0, 1, 2, 3, 4])}), ctxR({animal: {propylene_robot: true}, reponses: rp}), 'réel S-10 5 jours robot');
  ok(!bloq(v, 'S-10').length && v.ok, 'réel S-10 : 300 mL 5 jours de suite, vache au robot → passe', v);
  v = evaluer(paquet, PP(600, {nb: 5, intervalle_h: 24, administrations: jours([0, 1, 2, 3, 4])}), ctxR({animal: {propylene_robot: false},
    en_cours: [{produit: PROPY, classes: P_[PROPY].classes, quantite: 100, unite: 'mL', quand: '2026-12-20T06:00:00+01:00', soin: 's_x', source: 'appli'}], reponses: rp}), 'réel S-10 5 jours + déjà');
  ok(bloq(v, 'S-10').length === 1 && v.ajuste[0].dose_ml === 500, 'réel S-10 : 5 jours de 600 mL, 100 mL déjà donnés le 1er jour → bloqué, 500 mL ce jour-là', v);
  // Halocur
  const VEAU = {categorie: 'veau', age_j: 8, poids_kg: 50, poids_source: 'pese', au_robot: false};
  const vn = {'etat.a_jeun': false, 'etat.faible': false, 'etat.deshydrate': false};
  v = evaluer(paquet, prescription([L('a', HAL, {voie: 'orale'})]), ctxR({animal: VEAU, etat: {diarrhee_depuis_h: 24}, reponses: vn}), 'réel S-12 24 h');
  ok(!bloq(v, 'S-12').length && v.ok, 'réel S-12 : diarrhée depuis 24 h → passe', v);
  v = evaluer(paquet, prescription([L('a', HAL, {voie: 'orale'})]), ctxR({animal: VEAU, etat: {diarrhee_depuis_h: 25}, reponses: vn}), 'réel S-12 25 h');
  ok(bloq(v, 'S-12', HAL).length === 1 && bloq(v, 'S-12', HAL)[0].levee === null, 'réel S-12 : diarrhée depuis 25 h → bloqué');
  v = evaluer(paquet, prescription([L('a', HAL, {voie: 'orale'})]), ctxR({animal: VEAU, etat: {diarrhee_depuis_h: 30}, reponses: vn}), 'réel S-12 30 h');
  ok(bloq(v, 'S-12', HAL).length === 1, 'réel S-12 : veau en diarrhée depuis 30 h (cas 7 de la mission) → bloqué');
  ['etat.a_jeun', 'etat.faible', 'etat.deshydrate'].forEach(f => {
    const r = Object.assign({}, vn); r[f] = true;
    v = evaluer(paquet, prescription([L('a', HAL, {voie: 'orale'})]), ctxR({animal: VEAU, etat: {diarrhee_depuis_h: 6}, reponses: r}), 'réel S-12 ' + f);
    ok(bloq(v, 'S-12', HAL).length === 1, 'réel S-12 : ' + f.replace('etat.', '') + ' → bloqué');
  });
  v = evaluer(paquet, prescription([L('a', HAL, {voie: 'orale'})]), ctxR({animal: VEAU, etat: {diarrhee_depuis_h: 6}}), 'réel S-12 questions');
  ok(!v.ok && ['etat.a_jeun', 'etat.faible', 'etat.deshydrate'].every(f => v.a_demander.indexOf(f) >= 0), 'réel S-12 : à jeun, faible, déshydraté inconnus → questions', v.a_demander);
  v = evaluer(paquet, prescription([L('a', HAL, {voie: 'orale'})]), ctxR({animal: Object.assign({}, VEAU, {poids_source: 'estime'}), etat: {diarrhee_depuis_h: 6}, reponses: vn}), 'réel S-12 estimé');
  ok(bloq(v, 'S-12', HAL).length === 1, 'réel S-12 : poids estimé → bloqué (peser le veau)');
  // vache couchée
  const PBo = prescription([L('a', BOL, {voie: 'bolus', unite: 'bolus', dose_ml: null, quantite: 2})]);
  const PDr = prescription([L('a', DRE, {voie: 'drench', unite: 'kg', dose_ml: null, quantite: 1})]);
  [['bolus', PBo], ['drench', PDr]].forEach(([nom, Px]) => {
    v = evaluer(paquet, Px, ctxR(), 'réel S-04 ' + nom + ' question');
    ok(!v.ok && v.a_demander.indexOf('etat.debout_avale') >= 0, 'réel S-04 : ' + nom + ' → « Elle est debout et elle avale ? » toujours posée');
    v = evaluer(paquet, Px, ctxR({etat: {couchee: false, debout_avale: true}, animal: {}}), 'réel S-04 ' + nom + ' pas déduite');
    ok(!v.ok && v.a_demander.indexOf('etat.debout_avale') >= 0, 'réel S-04 : ' + nom + ' → jamais déduite de l\'état connu');
    v = evaluer(paquet, Px, ctxR({reponses: {'etat.debout_avale': false}}), 'réel S-04 ' + nom + ' salarié couchée');
    ok(bloq(v, 'S-04').length === 1 && bloq(v, 'S-04')[0].levee === 'direction', 'réel S-04 : ' + nom + ', vache couchée, salarié → bloqué (Kevin ou Xavier)');
    v = evaluer(paquet, Px, ctxR({reponses: {'etat.debout_avale': true}}), 'réel S-04 ' + nom + ' debout');
    ok(!bloq(v, 'S-04').length && v.ok, 'réel S-04 : ' + nom + ', vache debout qui avale → passe', v);
    v = evaluer(paquet, Px, ctxR({direction: true, reponses: {'etat.debout_avale': false, 'etat.sur_sternum': true, 'etat.avale': true}}), 'réel S-04 ' + nom + ' direction');
    ok(!bloq(v, 'S-04').length && v.ok, 'réel S-04 : ' + nom + ', Kevin ou Xavier, calée sur le sternum et avale → passe', v);
    v = evaluer(paquet, Px, ctxR({direction: true, reponses: {'etat.debout_avale': false, 'etat.sur_sternum': true, 'etat.avale': false}}), 'réel S-04 ' + nom + " n'avale pas");
    ok(bloq(v, 'S-04').length === 1 && bloq(v, 'S-04')[0].levee === null, 'réel S-04 : ' + nom + ", qui n'avale pas → bloqué même pour Kevin ou Xavier");
  });
  // aimant (décision de Kevin du 20/12) : même règle que le bolus ; produit retrouvé par la règle S-04b (aucun nom ici)
  ok(!!R_('S-04b') && R_('S-04b').groupe === 'S-04' && /Kevin du 20\/12/.test(R_('S-04b').source) && R_('S-04b').reponse_obligatoire === true, 'réel S-04b : règle « même règle que le bolus », source = décision de Kevin du 20/12');
  const AIM = R_('S-04b') && R_('S-04b').quand.produits[0];
  ok(!!AIM && P_[AIM] && P_[AIM].statut === 'garde' && (P_[AIM].classes || []).indexOf('bolus') < 0 && /S-04b/.test((classes[AIM] || {}).pourquoi_aucune || ''), 'réel S-04b : produit gardé, sans classe bolus, la classe dit qu\'il est visé par S-04b');
  const PAi = prescription([L('a', AIM, {voie: 'orale', unite: 'aimant', dose_ml: null, quantite: 1})]);
  v = evaluer(paquet, PAi, ctxR(), 'réel S-04b question');
  ok(!v.ok && v.a_demander.indexOf('etat.debout_avale') >= 0, 'réel S-04b : aimant → « Elle est debout et elle avale ? » toujours posée');
  v = evaluer(paquet, PAi, ctxR({reponses: {'etat.debout_avale': false}}), 'réel S-04b salarié couchée');
  ok(bloq(v, 'S-04b').length === 1 && bloq(v, 'S-04b')[0].levee === 'direction', 'réel S-04b : aimant, vache couchée, salarié → bloqué (Kevin ou Xavier)');
  v = evaluer(paquet, PAi, ctxR({reponses: {'etat.debout_avale': true}}), 'réel S-04b debout');
  ok(!bloq(v, 'S-04b').length && v.ok, 'réel S-04b : aimant, vache debout qui avale → passe', v);
  v = evaluer(paquet, PAi, ctxR({direction: true, reponses: {'etat.debout_avale': false, 'etat.sur_sternum': true, 'etat.avale': true}}), 'réel S-04b direction');
  ok(!bloq(v, 'S-04b').length && v.ok, 'réel S-04b : Kevin ou Xavier, couchée calée sur le sternum et qui avale → passe', v);
  v = evaluer(paquet, PAi, ctxR({direction: true, reponses: {'etat.debout_avale': false, 'etat.sur_sternum': true, 'etat.avale': false}}), 'réel S-04b n\'avale pas');
  ok(bloq(v, 'S-04b').length === 1 && bloq(v, 'S-04b')[0].levee === null, 'réel S-04b : qui n\'avale pas → bloqué même pour Kevin ou Xavier');
  // ordonnance
  const AB = deClasse('antibiotique').filter(id => (P_[id].ordonnance || {}).statut)[0];
  const sansOrd = copie(paquet); sansOrd.produits[AB].ordonnance = {statut: 'a_photographier', texte: ''};
  v = evaluer(sansOrd, prescription([L('a', AB)]), ctxR({direction: true}), 'réel S-02 sans ordonnance');
  ok(bloq(v, 'S-02', AB).length === 1 && bloq(v, 'S-02', AB)[0].levee === null, 'réel S-02 : antibiotique sans ordonnance → bloqué, même pour Kevin ou Xavier');
  const bloquesS02 = deClasse('antibiotique').filter(id => ['recue', 'protocole_de_soins'].indexOf((P_[id].ordonnance || {}).statut) < 0);
  if (bloquesS02.length) console.log('note : antibiotiques gardés que S-02 bloque aujourd\'hui (ordonnance ni reçue ni protocole) : ' + bloquesS02.map(id => id + ' ' + (P_[id].ordonnance || {}).statut).join(', '));
  ok(!bloquesS02.length || origine.indexOf('JSON') >= 0, 'réel S-02 : après la déclaration du 20/12, aucun antibiotique gardé sans ordonnance ni protocole', bloquesS02);
  v = evaluer(paquet, prescription([L('a', AB)]), ctxR(), 'réel S-02 avec ordonnance');
  ok(!bloq(v, 'S-02').length, 'réel S-02 : antibiotique avec ordonnance ou protocole → passe');
  // aucune IV par un salarié
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IV'})]), ctxR({animal: {gestante: false}, reponses: neutre}), 'réel K-IV');
  ok(bloq(v, 'K-IV').length === 1 && bloq(v, 'K-IV')[0].levee === 'direction', 'réel K-IV : injection en veine par un salarié → bloqué');
  v = evaluer(paquet, prescription([L('a', DIU, {voie: 'IV'})]), ctxR({direction: true, animal: {gestante: false}, reponses: vide}), 'réel K-IV direction');
  ok(!bloq(v, 'K-IV').length && v.ok, 'réel K-IV : Kevin ou Xavier → passe', v);
  // génisses proches du vêlage, Baycox
  const DRX = vise('I-P013b'), LINC = vise('I-P020'), BAY = vise('I-P002');
  v = evaluer(paquet, prescription([L('a', DRX, {voie: 'SC'})]), ctxR({animal: {categorie: 'genisse', gestante: true, gestation_j: 230}, reponses: {'etat.vele_moins_2_mois': true}}), 'réel génisse Draxxin');
  ok(bloq(v, 'I-P013', DRX).length === 1, 'réel : Draxxin chez une génisse qui vêle dans moins de 2 mois → bloqué');
  v = evaluer(paquet, prescription([L('a', DRX, {voie: 'SC'})]), ctxR({animal: {categorie: 'genisse', gestante: true, gestation_j: 100}}), 'réel génisse Draxxin question');
  ok(!v.ok && v.a_demander.indexOf('etat.vele_moins_2_mois') >= 0, 'réel : génisse pleine → « Elle vêle dans moins de 2 mois ? »');
  v = evaluer(paquet, prescription([L('a', DRX, {voie: 'SC'})]), ctxR({animal: {categorie: 'veau', age_j: 20, poids_kg: 50, gestante: null, gestation_j: null}}), 'réel veau Draxxin');
  ok(v.ok, 'réel : Draxxin chez le veau → passe sans question', v);
  v = evaluer(paquet, prescription([L('a', LINC)]), ctxR({animal: {categorie: 'genisse', gestante: true, gestation_j: 230}, reponses: {'etat.vele_moins_2_mois': true}}), 'réel génisse Linco-Spectin');
  ok(bloq(v, 'I-P020', LINC).length === 1, 'réel : Linco-Spectin chez une génisse dans les 2 mois avant le vêlage → bloqué');
  v = evaluer(paquet, prescription([L('a', BAY, {voie: 'orale'})]), ctxR({animal: {categorie: 'veau', age_j: 60, poids_kg: 81}, reponses: {'etat.vendu_63j': false}}), 'réel Baycox 81');
  ok(bloq(v, 'I-P002', BAY).length === 1, 'réel : Baycox chez un veau de 81 kg → bloqué');
  v = evaluer(paquet, prescription([L('a', BAY, {voie: 'orale'})]), ctxR({animal: {categorie: 'veau', age_j: 60, poids_kg: 80}, reponses: {'etat.vendu_63j': false}}), 'réel Baycox 80');
  ok(!bloq(v, 'I-P002').length && v.ok, 'réel : Baycox chez un veau de 80 kg → passe', v);

  /* avec le calcul des doses et le paquet réel (si présents) : une carte entière */
  try { require(path.join(RACINE, 'sante6', 'doses.js')); } catch (e) { /* lot 2 absent */ }
  if (S6.doses && paquet.cartes && Object.keys(paquet.cartes).length) {
    const carteDe = id => Object.keys(paquet.cartes).filter(k => (paquet.cartes[k].lignes || []).some(l => l.produit === id && !l.a_completer && l.verifie_pdf === true));
    const cProp = carteDe(PROPY).filter(k => (paquet.cartes[k].lignes || []).some(l => l.produit === PROPY && (l.condition.si || []).some(f => f.fait === 'animal.propylene_robot')))[0];
    if (cProp) {
      const c1 = ctxR({animal: {propylene_robot: false}, etat: {bhb: 2.6}, reponses: {'etat.debout_avale': true}});
      const Ph = S6.doses.prescrire(paquet, cProp, c1, {debut: MAINTENANT});
      v = evaluer(paquet, Ph, c1, 'réel ' + cProp + ' hors robot');
      ok(!bloq(v, 'S-10').length, 'réel ' + cProp + ' : la dose de la carte pour une vache hors robot passe S-10', v.bloquants);
      const c2 = ctxR({animal: {propylene_robot: true}, etat: {bhb: 2.6}, reponses: {'etat.debout_avale': true}});
      v = evaluer(paquet, Ph, c2, 'réel ' + cProp + ' même dose, vache au robot');
      ok(bloq(v, 'S-10').length >= 1 && v.ajuste.every(a => a.dose_ml <= 300), 'réel ' + cProp + ' : la dose « hors robot » donnée à une vache au robot → ramenée à 300 mL', v);
      v = evaluer(paquet, S6.doses.prescrire(paquet, cProp, c2, {debut: MAINTENANT}), c2, 'réel ' + cProp + ' vache au robot');
      ok(!bloq(v, 'S-10').length, 'réel ' + cProp + ' : la dose de la carte pour une vache au robot passe S-10', v.bloquants);
    }
    const cSulf = carteDe(SULF)[0];
    if (cSulf) {
      const c3 = ctxR({direction: true, animal: {gestante: false, gestation_j: 0, propylene_robot: false}, reponses: {'etat.debout_avale': true}});
      const P3 = S6.doses.prescrire(paquet, cSulf, c3, {debut: MAINTENANT});
      const c4 = ctxR({direction: true, animal: {gestante: true, gestation_j: 90, propylene_robot: false}, reponses: {'etat.debout_avale': true}});
      v = evaluer(paquet, P3, c4, 'réel ' + cSulf + ' pleine');
      ok(bloq(v, 'S-07', SULF).length >= 1, 'réel ' + cSulf + ' : carte prescrite pour une vache vide, contrôlée pleine → bloquée (S-07)');
    }
  }
})();

console.log('\n' + nOk + ' OK, ' + nKo + ' ECHEC');
process.exit(nKo ? 1 : 0);
