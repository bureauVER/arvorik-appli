/* La MÊME règle forte des deux côtés : cartes v6 incomplètes (sante6/paquet.js) et ancienne base santé (bloc MASQUE de modules/sante.js et
   d'apps-script/Sante.gs). Une phrase libre avec un nombre, une unité, un rythme, une durée, un délai ou une piqûre est retirée par les
   DEUX filtres. Phrases INVENTÉES, sans produit.   node tests/sante1_regle_forte_test.js */
'use strict';
const fs = require('fs'), path = require('path');
const O = require('./sante1_v6_outils'), T = O.suite('sante1_regle_forte_test'), S6 = O.serveur(O.paquet()).S6;
global.self = global.window = global; require('../modules/sante.js');
const ancienne = x => !ARVORIK.modules.sante._moteur.donneDose({pharmacie: {}}, x), v6 = x => !!S6.paquet.sansChiffres(x).trim();   // vrai = la phrase passe
/* les listes des deux développeurs, jouées sur les DEUX filtres */
const liste = (f, n) => (0, eval)(new RegExp('const ' + n + ' = (\\[[\\s\\S]*?\\]);').exec(fs.readFileSync(path.join(__dirname, f), 'utf8'))[1]);
const L = [...new Set([].concat(liste('sante1_veaux_f6_gs_test.js', 'PHRASES'), liste('sante1_v6_passe2_test.js', 'MAUVAISES')))];
const MOTS = ('zéro|un|une|deux|dix|vingt|cent|mille|milliard|septante|demi|moitié|tiers|quart|double|doubler|triple|tripler|quintuple|dizaine|vingtaine|centaine|premier|première|seconde|troisième|quelques|plusieurs|' +
  'mL|cL|cc|mg|µg|μg|mcg|kg|UI|litre|gramme|microgramme|unité|comprimé|cachet|pilule|bolus|gélule|capsule|injecteur|seringue|tube|flacon|ampoule|sachet|bouteille|pot|cuillère|cuillerée|goutte|implant|oblet|spray|pulvérisation|bouffée|pression|poche|verre|volume|mesure|dose|doser|dosage|posologie|' +
  'fois|jour|journée|quotidiennement|journalier|hebdomadaire|mensuel|heure|minute|semaine|mois|an|année|matin|midi|soir|nuit|pendant|durant|durée|renouveler|répéter|refaire|redonner|recommencer|poursuivre|prolonger|chaque|tous les|toutes les|demain|lendemain|surlendemain|' +
  'traite|lait|laitière|viande|abattoir|abattage|abattre|délai|attente|attendre|en veine|intraveineuse|perfusion|I.V.|IV|I.M.|IM|S.C.|SC|injecter|injection|piqûre|sous-cutanée|sous cutanée|intramusculaire|½|⅓|②|Ⅳ|3|%').split('|');
[['cartes v6', v6], ['ancienne base', ancienne]].forEach(([nom, passe]) => {
  const p = L.filter(passe), m = MOTS.filter(x => passe('Essai ' + x));
  T.ok(L.length > 60 && !p.length, `${nom} : ${p.length} phrase(s) sur ${L.length} passent ${p.join(' | ')}`);
  T.ok(!m.length, `${nom} : ${m.length} mot(s) sur ${MOTS.length} passent ${m.join(' | ')}`);
});
const G = ['Isoler au box infirmerie', 'Appeler Kevin ou Xavier', 'Vérifier la litière', 'Ne pas laisser l\'animal seul', 'Interdit chez la bête pleine', 'Regarder la mamelle'];
T.ok(G.every(x => v6(x) && ancienne(x)), 'gardées des deux côtés : ' + G.filter(x => !v6(x) || !ancienne(x)).join(' | '));
T.fin();
