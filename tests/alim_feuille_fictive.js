/* Feuille mélangeuse FICTIVE (aucune donnée de la ferme) au format lu par apps-script/Melangeuse.gs :
   {onglet: [[cellules]]}, heures au format {"__d": "1899-12-30THH:MM:00"} (comme Google Sheets).
   Sert à tests/alim_gs.test.js quand on ne lui donne pas d'export réel (l'export réel reste hors dépôt). */
'use strict';
const h = t => ({__d: '1899-12-30T' + t + ':00'});
const ligne = (n, vals) => { const r = new Array(n).fill(''); Object.keys(vals).forEach(k => { r[k] = vals[k]; }); return r; };

module.exports = function fabriquer() {
  return {
    'Réglage vache': [
      ['Vaches à la traite', 100], ['% retenu', 0.9], ["L'auge sera vide vers", h('11:00')], ["On distribue aujourd'hui à", h('11:00')],
      ['Et demain à', h('10:00')], ['Heures à couvrir', 23], ['État des bouses', 'normales'], ['Rumination min/VL/j', 560]
    ],
    'Ration_100': [
      ['Ration de base'], ['Aliment'],
      ligne(11, {0: 'Paille', 1: 0.88, 6: 1, 7: 1.1, 10: 'A901'}),
      ligne(11, {0: 'Ensilage de maïs', 1: 0.35, 6: 12, 7: 34, 10: 'A902'}),
      ligne(11, {0: "Ensilage d'herbe", 1: 0.30, 6: 4, 7: 13, 10: 'A903'}),
      ligne(11, {0: 'Correcteur azoté', 1: 0.88, 6: 3, 7: 3.4, 10: 'A904'}),
      ligne(11, {0: 'Minéral', 1: 0.95, 6: 0.3, 7: 0.3, 10: 'A906'}),
      ['TOTAL']
    ],
    'Pesee_VL': [
      ['MELANGEUSE 1 sur 1'], ['Aliment'],
      ligne(11, {0: 'Paille', 1: 100, 10: 100}),
      ligne(11, {0: 'Ensilage de maïs', 1: 3000, 10: 3000}),
      ligne(11, {0: "Ensilage d'herbe", 1: 1200, 10: 1200}),
      ligne(11, {0: 'Correcteur azoté', 1: 300, 10: 300}),
      ligne(11, {0: 'Minéral', 1: 30, 10: 30}),
      ['TOTAL MELANGEUSE 1']
    ],
    'Réglages génisses': [
      ['Ration à distribuer pour', 2],
      ['Lot'],
      ligne(11, {0: 'Génisses hangar', 1: 40, 3: 8, 4: 24, 5: 1500, 10: 'hangar'}),
      ligne(11, {0: 'Taries', 1: 15, 3: 12, 4: 24, 5: 900, 10: 'maguelo'}),
      ligne(11, {0: 'Box prépa', 1: 10, 3: 12, 4: 24, 5: 600, 10: 'prepa'}),
      ['PRÉMIX TOTAL'],
      ['Composition du prémix'], ['Aliment'],
      ligne(11, {0: 'Ensilage de maïs', 1: 0.35, 3: 1500, 10: 'A902'}),
      ligne(11, {0: "Ensilage d'herbe", 1: 0.30, 3: 800, 10: 'A903'}),
      ligne(11, {0: 'Foin', 1: 0.88, 3: 500, 10: 'A907'}),
      ligne(11, {0: 'Paille', 1: 0.88, 3: 200, 10: 'A901'}),
      ['TOTAL'],
      ['Additif'],
      ligne(12, {0: 'Additif prépa', 1: 'Box prépa', 2: 2, 4: 20, 10: 'A908', 11: 'prepa'}),
      [''],
      ["Ordre de la tournée prémix (Ensilage de maïs → Ensilage d'herbe → Foin → Paille)"]
    ],
    'Réglage Plémy': [
      ['Genisses gestantes', 30], ['Jours couverts', 3], ['Aliment'],
      ligne(11, {0: 'Foin', 1: 0.88, 4: 600, 10: 'A907'}),
      ligne(11, {0: 'Concentré génisses', 1: 0.88, 4: 90, 10: 'A909'}),
      ligne(11, {0: 'Ensilage de maïs', 1: 0.35, 4: 1000, 10: 'A902'}),
      ['TOTAL']
    ],
    'Analyse MS': [
      ['Fourrage'],
      ligne(16, {0: 'Ensilage de maïs', 1: 0.35, 2: {__d: '2026-11-20T00:00:00'}, 5: 'analyse à refaire', 15: 'A902'}),
      ligne(16, {0: "Ensilage d'herbe", 1: 0.30, 2: {__d: '2026-12-01T00:00:00'}, 15: 'A903'}),
      ['']
    ]
  };
};
