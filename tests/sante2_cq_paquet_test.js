/* Santé 2 : écarts du contrôle qualité dans les textes du paquet (E12, E16, E20). Le paquet est HORS du dépôt :
   ARVORIK_V6_DIR=<dossier privé> ARVORIK_V6_ORIGINE=<paquet d'origine> node tests/sante2_cq_paquet_test.js */
'use strict';
const O = require('./sante6_outils_m');
const t = O.suite('sante2_cq_paquet_test'), ok = t.ok, J = JSON.stringify;
const P = O.brut(), O0 = O.origine();
if (!P) t.sauter('vrai paquet retouché (ARVORIK_V6_DIR absent)');
else {
  const c = id => P.arbres[id.split('/')[0]].cases[id];
  ok(/froid/.test(c('A-0.1/02').texte) && /violacé/.test(c('A-0.1/02').texte), 'E12 : A-0.1/02 dit aussi « froid ou violacé »');
  ok(J(c('A-0.1/02').sorties) === J([{r: 'Oui', vers: 'A-0.1/S1'}, {r: 'Non', vers: 'A-0.1/03'}]), 'E12 : mêmes réponses, mêmes suites');
  ok(!/fiche « germe trouvé » du 17\/11/.test(J(P)) && (J(P).match(/fiche du 17\/11/g) || []).length === 2, 'E16 : « fiche du 17/11 », aux deux endroits');
  const m4 = P.cartes['M-04'], qk = m4.bandeaux.find(b => b.id === 'QK-07').texte;
  ok(/^À confirmer par Kevin/.test(qk), 'E20 : M-04 garde « À confirmer par Kevin »');
  ok(!/décision du 25/.test(qk) && !/Xavier décident|décidée par Kevin ou Xavier/.test(J(m4)), 'E20 : M-04 ne prête à Kevin aucune décision qu\'il n\'a pas prise');
  const q7 = P.reglages.find(r => r.id === 'QK-07'), txt = q7.texte_en_vigueur + ' ' + q7.lies[0].options[0].libelle;
  ok(/à confirmer par Kevin/.test(q7.texte_en_vigueur) && !/décision de Kevin, Y4-a/.test(txt), 'E20 : le réglage QK-07 n\'attribue pas la décision à Kevin : « à confirmer par Kevin »');
  if (!O0) t.sauter('comparaison des lignes de M-04 (ARVORIK_V6_ORIGINE absent)');
  else {
    const sans = l => { const x = Object.assign({}, l); delete x.condition; delete x.decision_kevin; return J(x); };
    ok([1, 2].every(i => sans(O0.cartes['M-04'].lignes[i]) === sans(m4.lignes[i])), 'E20 : lignes de médicament de M-04 : produit, dose, voie, durée, délais identiques à l\'original');
  }
}
t.fin();
