/* Santé, tâche 27 : phrases de salariés INVENTÉES → ce que l'appli comprend (règles, sans IA), et réponses proposées.
   Règle d'or : chaque phrase est bien comprise ou refusée ; jamais un signe faux. node tests/h6_vocal_test.js */
'use strict';
const V = require('../modules/sante_vocal.js');
let ok = 0, ko = 0;
const trie = o => JSON.stringify(Object.keys(o).sort().reduce((r, k) => (r[k] = o[k], r), {}));
const note = (c, m) => { if (c) ok++; else { ko++; console.log('ECHEC ' + m); } };

/* [phrase, signes attendus (null = refusée), mesures, numéro] */
const PHRASES = [
  ['la 9801 boite, pas de fièvre', {boite: true, fievre: false}, {}, '9801'],
  ['La 9801 boite pas de fièvre', {boite: true, fievre: false}, {}, '9801'],
  ['boiterie, pas de temps', {boite: true}],
  ['elle mange pas mal', {mange: true}],
  ['trente-neuf huit, quartier dur, lait comme de l\'eau, elle mange', {quartier_dur: true, lait_eau: true, mange: true}, {temperature_rectale: 39.8}],
  ['ne mange plus et elle est pas couchée', {ne_mange_plus: true, mange: false, couchee: false}],
  ['la 9801 et la 9802 boitent', null, {}, ''],
  ['mets trois kilos de colza dans la ration des vaches', null],
  ['', null],
  ['euh bonjour alors voilà quoi', null],
  ['neuf mille huit cent un tousse, elle a du jetage', {tousse: true, jetage: true}, {}, '9801'],
  ['la 98 01 respire fort', {respire_fort: true}, {}, '9801'],
  ['elle ne boite pas, elle tousse', {boite: false, tousse: true}],
  ['aucune fièvre ni toux', {fievre: false, tousse: false}],
  ['pas de toux, de jetage', {tousse: false}],
  ['température rectale 39 virgule 4, vaginale 39 et demi', {}, {temperature_rectale: 39.4, temperature_vaginale: 39.5}],
  ['9801, 39,9', {}, {temperature_rectale: 39.9}, '9801'],
  ['la température du lait est à 39,9 au robot', null],
  ['elle a fait 39 litres', null],
  ['elle a pas de température', null],
  ['j\'ai pas pris la température', null],
  ['je crois qu\'elle boite', null],
  ['est-ce qu\'elle boite ?', null],
  ['hier elle avait de la fièvre', null],
  ['elle boite depuis hier', {boite: true}],
  ['elle boite ou elle tousse', null],
  ['elle a plus de fièvre', null],
  ['elle n\'a plus de fièvre', {fievre: false}],
  ['la fièvre est tombée', null],
  ['elle a arrêté de manger', null],
  ['elle n\'a pas envie de manger', null],
  ['elle ne tousse presque plus', null],
  ['elle ne tousse pas beaucoup', null],
  ['pas trop abattue', null],
  ['elle n\'a pas l\'air abattue', null],
  ['elle se couche', null],
  ['elle est couchée, elle ne se relève pas', {couchee: true}],
  ['bouses liquides et elle rumine plus', {bouses_liquides: true, rumine: false}],
  ['pas de bouses', {pas_de_bouses: true}],
  ['pas de diarrhée', {bouses_liquides: false}],
  ['le pied arrière droit est gonflé', {pied_gonfle: true}],
  ['quartier avant gauche gonflé et chaud', {gonfle: true, chaud: true}],
  ['quartier pas dur mais chaud', {quartier_dur: false, chaud: true}],
  ['le jarret est gonflé', null],
  ['elle a froid', null],
  ['des grumeaux et du sang dans le lait', {grumeaux: true, sang_lait: true}],
  ['premiers jets normaux, quartier souple', {premiers_jets_anormaux: false, souple: true}],
  ['premiers jets pas normaux', {premiers_jets_anormaux: true}],
  ['elle mange moins et elle est abattue', {mange_moins: true, abattue: true}],
  ['ne mange pas beaucoup', {mange_moins: true}],
  ['elle grogne, bouche ouverte, la panse est gonflée', {grogne: true, bouche_ouverte: true, panse_gonflee: true}],
  ['elle ne boit plus', {ne_boit_pas: true}],
  ['pertes qui sentent mauvais, mal délivrée', {pertes_odeur: true, mal_delivre: true}],
  ['dos voûté, crampes, elle saigne pas', {dos_vousse: true, crampes: true, saigne: false}],
  ['oeil qui pleure', {oeil: true}]
];
PHRASES.forEach(([p, signes, mesures, numero]) => {
  const F = V.comprendre(p), m = mesures || {};
  const vide = signes === null;
  note(F.compris === !vide && trie(F.signes) === trie(signes || {}) && trie(F.mesures) === trie(m) && (numero === undefined || F.numero === numero),
    JSON.stringify(p) + ' → ' + JSON.stringify(F));
});
note(PHRASES.length >= 30, 'au moins 30 phrases');
note(V.comprendre('la 9801 et la 9802 boitent').numeros.join() === '9801,9802', 'deux numéros gardés pour le dire à la personne');

/* ---------- repondre ---------- */
const q = (texte, plus) => Object.assign({t: 'question', id: 'X-1/01', texte, sorties: [{r: 'Oui', vers: 'a'}, {r: 'Non', vers: 'b'}]}, plus || {});
const F = s => ({signes: s});
const QUESTIONS = [
  ['Boite ?', {boite: true}, 'Oui'],
  ['Boite ?', {boite: false}, 'Non'],
  ['Boite ?', {}, null],
  ['Premiers jets anormaux, ou quartier dur ?', {quartier_dur: true}, 'Oui'],
  ['Premiers jets anormaux, ou quartier dur ?', {quartier_dur: false}, null],                  // l'autre signe pas dit
  ['Premiers jets anormaux, ou quartier dur ?', {quartier_dur: false, premiers_jets_anormaux: false}, 'Non'],
  ['Premiers jets anormaux (grumeaux, lait aqueux) ?', {grumeaux: true}, 'Oui'],
  ['Premiers jets anormaux (grumeaux, lait aqueux) ?', {premiers_jets_anormaux: false}, null],
  ['Quartier dur et chaud ?', {quartier_dur: true}, null],                                     // « et » : il faut les deux
  ['Quartier dur et chaud ?', {quartier_dur: true, chaud: true}, 'Oui'],
  ['Fièvre : 39,5 °C ou plus ?', {fievre: true}, null],                                        // un seuil : la température décide
  ['Plusieurs animaux du lot toussent ?', {tousse: true}, null],
  ['Vêlée depuis moins de 30 jours ?', {boite: true}, null],
  ['Elle boite depuis 3 semaines ?', {boite: true}, null],
  ['Elle est debout et avale bien ?', {couchee: false}, null],
  ['Le trayon ou le quartier est froid, bleuté, violacé ou noirâtre ?', {froid: true}, null],
  ['Bouses liquides ?', {bouses_liquides: false}, 'Non']
];
QUESTIONS.forEach(([t, s, att]) => { const r = V.repondre(F(s), q(t)); note(r === att, `repondre « ${t} » ${JSON.stringify(s)} → ${r}, attendu ${att}`); });
/* jamais « Non » quand un signe de la question n'a pas été dit */
const TOUS = Object.keys(V.LIBELLES);
QUESTIONS.forEach(([t]) => note(V.repondre(F({}), q(t)) === null, 'rien dit → rien proposé : ' + t));
note(V.repondre(F({boite: true}), q('Boite ?', {urgent: true})) === null, 'urgence → jamais');
note(V.repondre(F({boite: true}), q('Boite ?', {appel: 'formule'})) === null, 'appel → jamais');
note(V.repondre(F({boite: true}), q('Boite ?', {id: 'A-0/04'})) === null, 'arbre A-0 → jamais');
note(V.repondre(F({boite: true}), q('Boite ?', {t: 'urgence'})) === null, 'case urgence → jamais');
note(V.repondre(F({boite: true}), q('Boite ?', {sorties: [{r: 'Vache'}, {r: 'Veau'}]})) === null, 'pas Oui/Non → jamais');
note(V.repondre(F({boite: true}), null) === null, 'pas de case');
note(TOUS.every(k => V.LIBELLES[k].length === 2), 'chaque signe a ses deux phrases');

console.log(ok + ' OK, ' + ko + ' échec(s) ; ' + PHRASES.length + ' phrases, ' + QUESTIONS.length + ' questions');
process.exit(ko ? 1 : 0);
