/* Santé 2 : écarts du contrôle qualité côté téléphone (E13 causes possibles, E15 relance réessayée, E7 note hors réseau).
   Données INVENTÉES. node tests/sante2_cq_telephone_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const lire = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const O = require('./sante6_outils_m'), S6 = O.S6;
let n = 0, ko = 0;
const t = (c, m) => { let v = false; try { v = typeof c === 'function' ? c() : c; } catch (e) { m += ' — ' + e.message; } if (v) n++; else ko++; console.log((v ? 'OK    ' : 'ECHEC ') + m); };

/* ---------- E13 ---------- */
const tab = {id: 'DX-X', examen: {si: [{resultat: 'lait anormal'}, {resultat: 'lait normal'}]},
  question_en_plus: {question: 'froid ?', si: [{resultat: 'oui', hypothese: 2, vers: 'A-1'}, {resultat: 'non, et lait anormal', hypothese: 1, vers: 'A-2', si_examen: [0]}, {resultat: 'non, et lait normal', hypothese: 3, vers: 'A-3', si_examen: [1]}]}};
const HY = S6.hypotheses;
t(() => HY.reponses(tab.question_en_plus, 1).map(x => x.i).join() === '0,2', 'E13 : après « lait normal », pas de « Non, et lait anormal »');
t(() => HY.reponses(tab.question_en_plus, 0).map(x => x.i).join() === '0,1', 'E13 : après « lait anormal », pas de « Non, et lait normal »');
t(() => !!HY.lire(tab, 1, 1).question && HY.lire(tab, 1, 2).vers === 'A-3', 'E13 : une réponse contraire gardée d\'avant est ignorée');
t(() => /S6\.hypotheses\.reponses\(/.test(lire('modules/sante6.js')), 'E13 : l\'écran ne montre que les réponses compatibles');
const compl = O.complements();
if (!HY.reponses) t(false, 'E13 : vrais tableaux, réponses compatibles (fonction absente)');
else if (!compl) console.log('SAUTÉE E13 : vrais tableaux (ARVORIK_V6_DIR absent)');
else {
  const contraires = [];
  compl.differentiels.tableaux.filter(x => x.question_en_plus).forEach(x => x.examen.si.forEach((e, i) => {
    const q = HY.lire(x, i).question; if (!q) return;
    HY.reponses(q, i).forEach(r => {
      const a = String(e.resultat || e.reponse).toLowerCase(), b = String(r.x.resultat || r.x.reponse).toLowerCase();
      if ((/lait normal/.test(a) && /et lait anormal/.test(b)) || (/anormal/.test(a) && /et lait normal/.test(b)) || (/ou plus/.test(a) && /sous 1,2|pas de fièvre/.test(b)) || (/^sous/.test(a) && /1,2 ou plus|et fièvre/.test(b))) contraires.push(x.id + ' : ' + a + ' / ' + b);
    });
  }));
  t(!contraires.length, 'E13 : vrais tableaux, aucune réponse contraire à l\'examen ' + contraires.join(' ; '));
}

/* ---------- E15 ---------- */
(async () => {
  const bac = {console, localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, setTimeout: () => 0, clearTimeout() {}, Date, document: {addEventListener() {}}};
  bac.window = bac; vm.createContext(bac); vm.runInContext(lire('modules/sante_alertes.js'), bac);
  const SA = bac.ARVORIK.santeAlertes, appels = [];
  let deposee = false;
  const ctx = {utilisateur: {role: 'kevin'}, reglage: (c, d) => d, enLigne: () => true, api: async action => {
    appels.push(action);
    if (action === 'sante.maj_demander') { deposee = true; return {doublon: true, ok: true}; }   // réponse rejouée : aucun état
    return deposee ? {statut: 'deposee', demande_le: new Date().toISOString()} : {statut: 'aucune'};
  }};
  const z = {innerHTML: '', isConnected: true, offsetParent: null};
  const clic = sa => z.onclick({target: {closest: () => ({dataset: {sa}, disabled: false})}});
  const attendre = () => new Promise(r => setImmediate(r));
  if (!SA.blocMaj) t(false, 'E15 : après une demande, l\'état est relu (bloc de relance non exposé aux tests)');
  else {
    SA.blocMaj(z, ctx, {montrerMaj: true}); await attendre();
    await clic('maj'); await clic('maj-oui'); await attendre();
    t(appels.join().endsWith('sante.maj_demander,sante.maj_etat'), 'E15 : sante.maj_etat relu après la demande');
    t(/Demande déposée/.test(z.innerHTML), 'E15 : l\'écran dit où on en est, même si la réponse est un doublon');
  }
  console.log('sante2_cq_telephone_test : ' + n + ' OK, ' + ko + ' ECHEC');
  process.exitCode = ko ? 1 : 0;
})();
