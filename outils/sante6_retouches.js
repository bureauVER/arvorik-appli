#!/usr/bin/env node
/* Retouches d'ORIENTATION du paquet santé v6 (25/12/2026) et fabrication du fichier de compléments.
   Rejouable : lit TOUJOURS le paquet d'origine, n'écrit que dans le dossier de sortie (hors du dépôt).

     node outils/sante6_retouches.js --paquet <paquet_origine.json> --fichiers <dossier privé> --sortie <dossier>

   Écrit : sante_v6_paquet_retouche.json, sante_v6_complements.json, JOURNAL_retouches.md.
   Lit dans le dossier privé : sources_par_branche.json, differentiels.json, procedure_prelevement.md, prelevement_champs.json.

   RÈGLE DE FER : aucun traitement, aucune dose, aucun produit, aucune durée n'est ajouté, retiré ou modifié. Ce fichier ne
   contient que des règles de retouche (ids de cases, textes courts des nouvelles questions) ; les textes de dose restent ceux
   du paquet d'origine (remplacements limités aux mots d'orientation, le reste de la phrase n'est pas touché). */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const AJOUT = 'ajoutée le 25/12/2026';
const DECISION = 'décision du 25/12/2026';
const APPEL = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone.";
const POTS = 'Prélèvement de lait (2 pots stériles)';
/* cases des anciennes questions du test retiré : leurs sources ne valent plus */
const CASES_REECRITES = ['A-1.2/01', 'A-1.2/02', 'A-1.2/03', 'A-1.2/05', 'A-1.3/06'];

function retoucher(origine) {
  const P = JSON.parse(JSON.stringify(origine));
  const pourquoi = {};                       // chemin (préfixe) → raison, pour le journal
  const note = (chemin, raison) => { pourquoi[chemin] = raison; };
  const aCase = id => { const c = P.arbres[id.split('/')[0]].cases[id]; if (!c) throw new Error('case absente : ' + id); return c; };
  const suites = (id, liste, raison) => { aCase(id).sorties = liste.map(x => Object.assign({r: x[0], vers: x[1]}, x[2] || {})); note('arbres/' + id + '/', raison); };
  const texte = (id, t, raison) => { aCase(id).texte = t; note('arbres/' + id + '/', raison); };
  const nouvelle = (id, c, raison) => {
    const cases = P.arbres[id.split('/')[0]].cases;
    if (cases[id]) throw new Error('case déjà là : ' + id);
    const n = /\/(\d+)$/.exec(id);
    cases[id] = Object.assign(n ? {n: Number(n[1])} : {}, c, {ajoutee: AJOUT});
    note('arbres/' + id, raison);
  };
  /* remplace un morceau d'un texte ; erreur si le morceau n'est pas là (le paquet d'origine a changé : relire) */
  const changer = (o, k, avant, apres) => {
    if (typeof o[k] !== 'string' || o[k].indexOf(avant) < 0) throw new Error('texte attendu absent (' + k + ') : ' + avant);
    o[k] = o[k].split(avant).join(apres);
  };

  /* ---------- C1 : A-0, urgences des veaux et des adultes séparées ---------- */
  const C1 = 'C1 : urgences des veaux et des adultes séparées';
  const lignesUrgence = String(aCase('A-0/02').texte).split('\n').slice(1);
  const ligne = debut => { const l = lignesUrgence.find(x => x.indexOf('• ' + debut) === 0); if (!l) throw new Error('signe d\'urgence absent : ' + debut); return l; };
  suites('A-0/01', [['', 'A-0/05']], C1 + ' : on demande d\'abord quel animal');
  suites('A-0/05', [['Vêlage en cours', 'A-0/08'], ['Vache', 'A-0/06'], ['Génisse ou veau', 'A-0/07']], C1);
  nouvelle('A-0/06', {t: 'question', texte: 'Elle est couchée et ne se relève pas ?', sorties: [{r: 'Oui', vers: 'A-0.2'}, {r: 'Non', vers: 'A-0/02'}]},
    C1 + ' : question passée seule si la dernière traite au robot date de moins de 12 h');
  texte('A-0/02', String(aCase('A-0/02').texte).split('\n').filter(l => !/^• (couché|veau)/.test(l)).join('\n'), C1 + ' : lignes « couché » (case 6) et « veau » (case 7) retirées');
  nouvelle('A-0/07', {t: 'question', texte: ["Un signe d'urgence vitale ? (veau, génisse)", ligne('couché'), ligne('respire'), ligne('veau'), '• saignement abondant',
    ligne('panse'), "• mort d'un coup, ou plusieurs couchés ou abattus"].join('\n'), sorties: [{r: 'Oui', vers: 'A-0/03'}, {r: 'Non', vers: 'A-0/09'}]}, C1 + ' : urgences des veaux et génisses seules');
  nouvelle('A-0/08', {t: 'question', texte: ["Pendant ce vêlage, un signe d'urgence vitale ?", '• respire bouche ouverte', ligne('saignement'), ligne('sueur')].join('\n'),
    sorties: [{r: 'Oui', vers: 'A-0/03'}, {r: 'Non', vers: 'A-0/S3'}]}, C1 + ' : urgences du vêlage');
  texte('A-0/04', "Plusieurs vaches malades en même temps ?\n• plus d'1 vache sur 10 du lot en alerte le même jour\n• plusieurs malades ou morts en peu de temps", C1 + ' : vaches seulement');
  suites('A-0/04', [['Oui', 'A-0/S2'], ['Non', 'A-0/S4']], C1);
  const s2 = aCase('A-0/S2');
  changer(s2, 'texte', '\n• veaux qui toussent : T-11a', '');
  changer(s2, 'texte', 'Et chaque animal malade : case 5.', "Et chaque vache malade : examen d'entrée.");
  s2.arbres = ['T-1', 'T-9a', 'T-7.1', 'T-8a', 'A-0.1'];
  note('arbres/A-0/S2/', C1 + ' : renvois des vaches seulement');
  nouvelle('A-0/09', {t: 'question', texte: 'Plusieurs veaux ou génisses malades en même temps ?\n• plusieurs veaux ou génisses du lot qui toussent\n• plusieurs malades ou morts en peu de temps',
    sorties: [{r: 'Oui', vers: 'A-0/S6'}, {r: 'Non', vers: 'A-0/S5'}]}, C1);
  nouvelle('A-0/S6', {t: 'renvoi', texte: '• veaux qui toussent : T-11a\n• malades ou morts en peu de temps : T-9a\nEt chaque veau ou génisse malade : A-7.1', arbres: ['T-11a', 'T-9a', 'A-7.1']}, C1);
  P.preremplissage['A-0/06'] = {si: {fait: 'animal.traite_recente', op: 'vrai'}, oui: 'Non', dit: 'traite au robot il y a peu : elle était debout', origine: 'horizon', genre: 'etat', seuil_ecrit: 'couchée'};
  note('preremplissage/A-0/06', C1 + ' : réponse donnée par la dernière traite (réglage sante.v6.traite_recente_h)');

  /* « Quel animal ? » : une vache en lactation connue de la liste ne demande pas de confirmation */
  P.preremplissage['A-0/05'].cas.unshift({si: {tous: [{fait: 'animal.categorie', op: '=', valeur: 'vache'}, {fait: 'animal.tarie', op: 'faux'}, {fait: 'animal.lactation', op: '>=', valeur: 1}]},
    r: 'Vache', dit: 'vache en lactation'});
  P.preremplissage['A-0/05'].cas.find(x => x.r === 'Vache' && x.confirmer).si = {tous: [{fait: 'animal.categorie', op: '=', valeur: 'vache'},
    {un: [{fait: 'animal.tarie', op: 'vrai'}, {fait: 'animal.tarie', op: 'inconnu'}, {fait: 'animal.lactation', op: 'inconnu'}, {fait: 'animal.lactation', op: '<', valeur: 1}]}]};
  note('preremplissage/A-0/05', C1 + " : vache en lactation connue, réponse sans confirmation");

  /* ---------- gangrène : « froid et violacé » ne mène plus à la carte colibacille ---------- */
  const G = 'Gangrène (décision de la direction n° 1)';
  const qg = aCase('A-1.10/01').texte;
  suites('A-1.1/02', [['Oui', 'A-1.1/03'], ['Non', 'A-1.1/10']], G);
  nouvelle('A-1.1/10', {t: 'question', texte: qg, sorties: [{r: 'Oui', vers: 'A-1.10/02'}, {r: 'Non', vers: 'A-1.1/06'}], photo: true}, G + ' : A-1.1 pose la question de A-1.10');
  suites('A-0.2/02', [['', 'A-0.2/07']], G);
  nouvelle('A-0.2/07', {t: 'question', texte: qg, sorties: [{r: 'Oui', vers: 'A-1.10/02'}, {r: 'Non', vers: 'A-0.2/03'}], photo: true}, G + ' : question posée avant celle du quartier');
  texte('A-0.2/03', 'Premiers jets anormaux, ou quartier dur ?', G + ' : « froid et violacé » a sa question à part (A-0.2/07)');

  /* la case d'entrée de la mamelle : un quartier froid ne doit pas faire répondre « Non » (CQ E12) */
  texte('A-0.1/02', 'Premiers jets anormaux, quartier chaud, froid ou violacé, gonflé ou dur, ou CMT positif ?', G + ' : la question d\'entrée dit aussi « froid ou violacé »');

  /* ---------- C4 : le test à la ferme est retiré ---------- */
  const C4 = 'C4 : test à la ferme retiré';
  const titre = 'Mammite grades 1 et 2 : prélèvement et traitement';
  P.arbres['A-1.2'].titre = titre; note('arbres/A-1.2/titre', C4);
  texte('A-1.1/S8', titre, C4);
  texte('A-1.2/01', 'Résultat du laboratoire déjà reçu pour ce quartier ?', C4);
  suites('A-1.2/01', [['Oui', 'A-1.2/03'], ['Non', 'A-1.2/02']], C4);
  texte('A-1.2/02', 'AVANT de traire et AVANT tout traitement : 2 pots stériles du quartier atteint. Note le prélèvement.', C4);
  suites('A-1.2/02', [['', 'A-1.2/S1']], C4 + ' : puis la carte que tous les salariés ont déjà (M-01A)');
  texte('A-1.2/S1', 'Mammite grade 1 ou 2 : traiter sans attendre le laboratoire', C4);
  texte('A-1.2/03', 'Que dit le laboratoire ?', C4);
  delete aCase('A-1.2/03').photo;
  suites('A-1.2/03', [['Staphylocoque doré ou Str. agalactiae', 'A-1.6a/04'], ["Str. uberis ou autre germe de l'environnement", 'A-1.7'], ['Autre germe Gram +', 'A-1.2/S2'],
    ['Pas de pousse', 'A-1.2/04'], ['Colibacille ou autre Gram −', 'A-1.2/08'], ['Contaminé', 'A-1.2/09']], C4 + ' : réponses du laboratoire');
  texte('A-1.2/S3', 'Mammite grade 2, pas de pousse au laboratoire', C4);
  texte('A-1.2/05', "Grade 1, pas de pousse : pas d'antibiotique, surveiller.", C4);
  nouvelle('A-1.2/08', {t: 'urgence', texte: 'Aucun traitement affiché pour ce résultat : ' + APPEL, appel: 'formule'}, C4 + ' : aucune fiche pour ce résultat');
  nouvelle('A-1.2/09', {t: 'fin', texte: 'Prélèvement contaminé : refaire 2 pots stériles. Dire si elle est déjà traitée.'}, C4);
  texte('A-1.7/S2', 'Mammite Gram + (résultat du laboratoire)', C4);
  suites('A-1.3/03', [['Oui', 'A-1.3/08'], ['Non', 'A-1.3/04']], C4 + ' : au-dessus de 1 million, on demande le résultat du laboratoire');
  nouvelle('A-1.3/07', {t: 'action', texte: "CMT des 4 quartiers. 2 pots stériles du quartier positif. Attendre le résultat. Pas d'antibiotique avant.", sorties: [{r: '', vers: 'A-1.3/S3'}]}, C4);
  nouvelle('A-1.3/08', {t: 'question', texte: 'Résultat du laboratoire ?', sorties: [{r: 'Germe trouvé', vers: 'A-1.3/S2', faits: {'animal.resultat_labo': 'germe'}}, {r: 'Pas de pousse', vers: 'A-1.3/09'}, {r: 'Pas encore', vers: 'A-1.3/07'}]}, C4);
  nouvelle('A-1.3/09', {t: 'fin', texte: "Pas de pousse : pas d'antibiotique, surveiller les comptages."}, C4);
  texte('A-1.3/06', 'Productive, peu de risque pour les autres : attendre le laboratoire.', C4);
  delete aCase('A-1.3/06').cartes;
  suites('A-1.3/06', [['', 'A-1.3/08']], C4);
  P.preremplissage['A-1.2/01'] = {si: {fait: 'animal.resultat_labo_recu', op: 'vrai'}, oui: 'Oui', non: 'Non', dit: "résultat du laboratoire noté dans l'appli", origine: 'fiche', genre: 'etat', confirmer: true, seuil_ecrit: 'résultat reçu'};
  note('preremplissage/A-1.2/01', C4 + ' : la règle « qui fait le test » disparaît ; réponse proposée d\'après le prélèvement noté');
  P.preremplissage['A-1.3/08'] = {cas: [['germe', 'Germe trouvé'], ['pas_de_pousse', 'Pas de pousse'], ['attente', 'Pas encore']].map(x => ({si: {fait: 'animal.resultat_labo', op: '=', valeur: x[0]}, r: x[1], dit: "résultat noté dans l'appli", confirmer: true})), origine: 'fiche', genre: 'etat', seuil_ecrit: 'résultat du laboratoire'};
  note('preremplissage/A-1.3/08', C4);
  /* les cellules arrivent en milliers dans la liste de l'appli */
  const pc = P.preremplissage['A-1.3/03'];
  if (pc.si.valeur !== 1000000) throw new Error('seuil de A-1.3/03 inattendu');
  pc.si.valeur = 1000; pc.dit = '{v} 000 cellules au dernier comptage';
  note('preremplissage/A-1.3/03', "défaut corrigé : la liste donne les cellules en milliers (2631 = 2 631 000), le paquet comparait à 1 000 000");

  /* ---------- cartes : mots d'orientation seulement ---------- */
  const carte = k => P.cartes[k], lg = (k, i) => { const l = carte(k).lignes.find(x => x.id === k + '#' + i); if (!l) throw new Error('ligne absente ' + k + '#' + i); return l; };
  changer(carte('M-01A'), 'nom', ' sans test', '');
  changer(lg('M-01A', 1).condition, 'texte', ', sans test', '');
  carte('M-01A').bandeaux = carte('M-01A').bandeaux.filter(b => b.id !== 'QK-09');
  note('cartes/M-01A/', C4 + ' : nom, condition écrite, bandeau QK-09 retiré (lignes de dose inchangées)');
  changer(carte('M-01B'), 'nom', 'test Gram +', 'résultat du laboratoire : Gram +');
  changer(lg('M-01B', 1).condition, 'texte', 'Mastigram+ positif (Gram +)', 'résultat du laboratoire : Gram +');
  note('cartes/M-01B/', C4 + ' : nom et condition écrite');
  changer(carte('M-01C'), 'nom', 'test négatif', 'pas de pousse');
  changer(lg('M-01C', 1).condition, 'texte', 'Mastigram+ négatif', 'pas de pousse au laboratoire');
  note('cartes/M-01C/', C4 + ' : nom et condition écrite');

  const M4 = 'C4 + décision de la direction n° 3 : M-04 ne dépend plus du test ; même personne qu\'avant voit le traitement';
  const ancienneDecision = 'Remplacée le 25/12/2026 : le test à la ferme est retiré ; on attend le résultat du laboratoire.';
  const l1 = lg('M-04', 1), l2 = lg('M-04', 2), l3 = lg('M-04', 3), l4 = lg('M-04', 4);
  const source = 'Cellules au-dessus de 1 million, sans signe : prélever 2 pots stériles, attendre le résultat (' + DECISION + ').';
  [l1, l4].forEach(l => { l.produit_nom = POTS; l.texte_source = source; l.decision_kevin = ancienneDecision; });
  l1.condition = {texte: 'cellules au-dessus de 1 million, sans signe : pas encore de germe trouvé', si: [{fait: 'animal.resultat_labo', op: '!=', valeur: 'germe'}]};
  l1.rythme_texte = '2 pots stériles, avant la traite et tout traitement';
  [l2, l3].forEach(l => { l.condition = {texte: 'résultat du laboratoire : germe trouvé ; montré à Kevin ou Xavier (à confirmer par Kevin)',
    si: [{fait: 'animal.resultat_labo', op: '=', valeur: 'germe'}, {fait: 'utilisateur.direction', op: 'vrai'}]}; l.decision_kevin = ancienneDecision; });
  l4.condition = {texte: 'pour qui ne décide pas du traitement', si: [{fait: 'utilisateur.direction', op: 'faux'}]};
  l4.rythme_texte = 'Le résultat du laboratoire décide : germe trouvé = appeler Kevin ou Xavier (à confirmer par Kevin) ; pas de pousse = pas d\'antibiotique.';
  l4.dose_texte = "Résultat arrivé : appeler Kevin ou Xavier. Pas arrivé : attendre, pas d'antibiotique.";
  const tm4 = carte('M-04').texte;
  changer(tm4, 'dose_et_consigne', 'faire un Mastigram+.', 'prélever 2 pots stériles et attendre le résultat du laboratoire.');
  changer(tm4, 'dose_et_consigne', 'Positif :', 'Germe trouvé :');
  changer(tm4, 'dose_et_consigne', 'Négatif :', 'Pas de pousse :');
  carte('M-04').bandeaux.find(b => b.id === 'QK-07').texte = 'À confirmer par Kevin (QK-07 a) : on traite les cellules élevées en lactation, seulement si le laboratoire trouve un germe.';
  note('cartes/M-04/', M4);

  /* ---------- produit, réglages QK, pages de la direction ---------- */
  const p22 = P.produits['P-022'];
  p22.code = 'prelevement_lait'; p22.nom = POTS; p22.famille = 'Prélèvement de mammite';
  changer(p22.conditionnement, 'texte', 'kit (nombre de tests', 'pots stériles (nombre');
  changer(p22.stock_minimum, 'texte', 'kit (nombre de tests', 'lot de pots (nombre');
  note('produits/P-022/', C4 + " : l'article du test devient les pots de prélèvement (pas un médicament)");

  const reg = id => { const r = P.reglages.find(x => x.id === id); if (!r) throw new Error('réglage absent ' + id); return r; };
  const q7 = reg('QK-07');
  changer(q7, 'texte_en_vigueur', 'Mastigram+ puis traitement si positif (décision de Kevin, Y4-a) : inchangé.', 'prélèvement, puis traitement si le laboratoire trouve un germe (à confirmer par Kevin).');
  const li = q7.lies[0];
  changer(li, 'valeur', 'mastigram', 'labo'); changer(li.options[0], 'code', 'mastigram', 'labo');
  changer(li.options[0], 'libelle', 'Mastigram+, puis', 'prélèvement, puis'); changer(li.options[0], 'libelle', 'si positif', 'si germe trouvé (à confirmer par Kevin)');
  note('reglages/6/', C4 + ' : texte du réglage QK-07 (a)');
  const q9 = reg('QK-09');
  q9.titre = 'Mammite de grade 1 ou 2 : attendre un résultat avant de traiter ?';
  q9.texte_en_vigueur = 'Test à la ferme retiré (' + DECISION + ') : prélever 2 pots avant tout traitement, puis carte M-01A sans attendre le laboratoire.';
  q9.proposition = 'Question remplacée : le test à la ferme est retiré.';
  q9.effets_texte = '';
  const libelles = {K3: 'Ancienne règle K3 (test à la ferme) : retirée.', A_test_pour_toutes: 'Ancien choix A (test pour toutes) : retiré.',
    xavier_seul: "En vigueur depuis le 25/12 : plus de test ; même carte pour tous (M-01A)."};
  q9.options.forEach(o => {
    if (libelles[o.code]) o.libelle = libelles[o.code];
    else if (o.code.indexOf('B_') === 0) o.libelle = 'Ancien choix B : retiré.';
    else throw new Error('option QK-09 inattendue ' + o.code);
  });
  q9.decide = {le: '2026-12-25', source: DECISION, texte: 'Le test à la ferme est retiré ; on prélève pour le laboratoire.'};
  note('reglages/8/', C4 + ' : la question QK-09 n\'a plus d\'objet');
  P.direction.annexe_e.forEach((x, i) => { if (/mastigram/i.test(x.produit || '')) { changer(x, 'produit', 'fiche « Mastigram+ positif » du 17/11', 'fiche du 17/11'); note('direction/annexe_e/' + i + '/', C4); } });
  P.direction.questions.forEach((x, i) => { if (/mastigram/i.test(x.proposition || '')) { changer(x, 'proposition', 'fiche « Mastigram+ positif »', 'fiche du 17/11'); note('direction/questions/' + i + '/', C4); } });
  P.direction.relecture.forEach((x, i) => { if (['M-01A', 'M-01B', 'M-01C'].indexOf(x.carte) >= 0) { x.nom = P.cartes[x.carte].nom; note('direction/relecture/' + i + '/', C4 + ' : nom de la carte'); } });

  /* version : différente de l'origine et liée au contenu */
  const empreinte = crypto.createHash('sha256').update(JSON.stringify(P)).digest('hex').slice(0, 8);
  P.version = 'v6.0-2026-12-25-' + empreinte;
  note('version', 'nouvelle version du paquet');
  return {paquet: P, pourquoi};
}

/* ---------- contrôle des compléments : un extrait de source est visible des salariés, il ne nomme aucun médicament ---------- */
const FAMILLES_ATB = ('penicillin cephalosporin aminoside aminoglycoside macrolide tetracyclin sulfamid quinolon colistin polymyxin lincosamid phenicole ' +
  'amoxicillin ampicillin cloxacillin nafcillin penethamate cefalexin cefazolin cefquinom ceftiofur lincomycin neomycin streptomycin kanamycin gentamicin ' +
  'novobiocin tylosin tilmicosin tulathromycin spiramycin florfenicol oxytetracyclin enrofloxacin marbofloxacin rifaximin').split(' ');
/* familles du paquet qui ne sont pas des médicaments : leur nom est un mot courant (« prélèvement », « colostrum ») */
const PAS_MEDICAMENT = ['Prélèvement de mammite', 'Colostrum', 'Matériel', 'Pieds (matériel)'];
const sansAccents = x => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/* → [{ou, mots}] : extraits (champ « x ») qui contiennent un nom de produit du paquet ou une famille d'antibiotique */
function extraitsInterdits(P, compl) {
  const mots = new Set(FAMILLES_ATB);
  Object.values((P && P.produits) || {}).forEach(p => {
    if (PAS_MEDICAMENT.includes(p.famille)) return;
    const nom = String(p.nom || '').replace(/\(.*?\)|\[.*?\]/g, ' ').trim();
    const entre = (String(p.nom || '').match(/\((.*?)\)/g) || []).map(x => x.slice(1, -1).replace(/^type\s+/i, '')).filter(x => !/[\[]|ligne|bolus$|oblets|souche/i.test(x));
    [nom, nom.split(/\s+/)[0], p.code].concat(entre).forEach(m => { const x = sansAccents(m || '').trim(); if (x.length > 2) mots.add(x); });
  });
  const res = [...mots].map(m => [m, new RegExp('(^|[^a-z])' + m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))]);
  const out = [];
  (function voir(o, ou) {
    if (!o || typeof o !== 'object') return;
    Object.keys(o).forEach(k => {
      if (k === 'x' && typeof o[k] === 'string') { const t = sansAccents(o[k]), vus = res.filter(r => r[1].test(t)).map(r => r[0]); if (vus.length) out.push({ou, mots: vus}); }
      else voir(o[k], ou ? ou + ' ' + k : k);
    });
  })(compl, '');
  return out;
}

/* ---------- compléments : sources par branche, hypothèses, prélèvement ---------- */
function complements(P, fichiers) {
  const lire = f => fs.readFileSync(path.join(fichiers, f), 'utf8');
  const S = JSON.parse(lire('sources_par_branche.json')), D = JSON.parse(lire('differentiels.json'));
  const champs = JSON.parse(lire('prelevement_champs.json'));
  const sources = JSON.parse(JSON.stringify(S.branches));
  const aCase = id => ((P.arbres[id.split('/')[0]] || {}).cases || {})[id];
  CASES_REECRITES.forEach(id => { sources[id] = {'*': 'non_trouvee'}; });
  Object.keys(P.arbres).forEach(a => Object.keys(P.arbres[a].cases).forEach(id => {
    if (P.arbres[a].cases[id].ajoutee === AJOUT) sources[id] = {'*': 'non_trouvee'};
  }));
  /* même question que A-1.10/01 : mêmes sources */
  ['A-1.1/10', 'A-0.2/07'].forEach(id => { if (sources['A-1.10/01']) sources[id] = JSON.parse(JSON.stringify(sources['A-1.10/01'])); });
  Object.keys(sources).forEach(id => { if (!aCase(id)) delete sources[id]; });
  /* les hypothèses qui visaient la question du grade passent d'abord par la question de la gangrène */
  const cible = v => v === 'A-1.1/06' ? 'A-1.1/10' : v;
  const tableaux = JSON.parse(JSON.stringify(D.tableaux));
  tableaux.forEach(t => {
    [t.examen, t.question_en_plus].forEach(e => (e && e.si || []).forEach(x => { if (x.vers) x.vers = cible(x.vers); }));
  });
  /* la question en plus ne propose pas une réponse contraire à l'examen (CQ E13) : réponse → rangs des réponses d'examen */
  const COMPATIBLE = {'DX-M2': {'Non, et lait anormal': [0], 'Non, et lait normal': [1]}, 'DX-F1': {'Non, et BHB 1,2 ou plus': [0], 'Non, et BHB sous 1,2': [1]},
    'DX-F6': {'Non, et fièvre': [0], 'Non, et pas de fièvre': [1]}};
  tableaux.forEach(t => {
    const c = COMPATIBLE[t.id];
    if (!c) return;
    const vus = [];
    (t.question_en_plus.si || []).forEach(x => { const r = x.resultat || x.reponse; if (c[r]) { x.si_examen = c[r]; vus.push(r); } });
    if (vus.length !== Object.keys(c).length) throw new Error('réponses attendues absentes du tableau ' + t.id);
  });
  const corps = {format: 'arvorik-sante6-complements-1', paquet: P.version, ouvrages: S.ouvrages, sources,
    differentiels: {regles_communes: D.regles_communes || [], tableaux},
    prelevement: {procedure: lire('procedure_prelevement.md'), champs}};
  const nomment = extraitsInterdits(P, corps);
  if (nomment.length) throw new Error('Extraits qui nomment un médicament, à vider dans sources_par_branche.json : ' + nomment.map(e => e.ou + ' (' + e.mots.join(', ') + ')').join(' ; '));
  const version = '2026-12-25-' + crypto.createHash('sha256').update(JSON.stringify(corps)).digest('hex').slice(0, 8);
  return Object.assign({format: corps.format, version}, corps);
}

/* ---------- journal : toutes les différences, chemin par chemin ---------- */
function differences(a, b, chemin, out) {
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  const obj = x => x !== null && typeof x === 'object';
  if (obj(a) && obj(b) && Array.isArray(a) === Array.isArray(b) && !(Array.isArray(a) && a.length !== b.length)) {
    new Set(Object.keys(a).concat(Object.keys(b))).forEach(k => differences(a[k], b[k], chemin ? chemin + '/' + k : k, out));
  } else out.push({chemin, avant: a, apres: b});
  return out;
}
function journal(origine, P, pourquoi, tailles) {
  const court = x => x === undefined ? '(absent)' : JSON.stringify(x);
  const diffs = differences(origine, P, '', []);
  const court2 = d => d.chemin.replace(/^arbres\/[^/]+\/cases\//, 'arbres/');
  const raison = d => { const c = court2(d), k = Object.keys(pourquoi).filter(p => (c + '/').indexOf(p) === 0).sort((x, y) => y.length - x.length)[0]; return k ? pourquoi[k] : 'SANS RAISON NOTÉE'; };
  const out = ['# Journal des retouches du paquet santé v6 (25/12/2026)', '',
    'Fabriqué par outils/sante6_retouches.js. Ne pas modifier à la main.', '',
    `Version : ${origine.version} → ${P.version}. Taille : ${tailles[0]} → ${tailles[1]} octets.`, `Différences : ${diffs.length}.`, ''];
  let groupe = '';
  diffs.forEach(d => {
    const g = court2(d).split('/').slice(0, d.chemin.indexOf('arbres/') === 0 ? 3 : 2).join('/');
    if (g !== groupe) { groupe = g; out.push('', '## ' + g, '', 'Pourquoi : ' + raison(d), ''); }
    out.push('- `' + court2(d) + '`', '  - avant : ' + court(d.avant), '  - après : ' + court(d.apres));
  });
  return {texte: out.join('\n') + '\n', diffs, sans_raison: diffs.filter(d => raison(d) === 'SANS RAISON NOTÉE').map(court2)};
}

function principal(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) {
    const m = /^--(paquet|fichiers|sortie)$/.exec(argv[i]);
    if (!m || !argv[i + 1]) throw new Error('Il faut --paquet <origine.json> --fichiers <dossier> --sortie <dossier>.');
    o[m[1]] = argv[i + 1];
  }
  if (!o.paquet || !o.fichiers || !o.sortie) throw new Error('Il faut --paquet, --fichiers et --sortie.');
  const brut = fs.readFileSync(o.paquet, 'utf8'), origine = JSON.parse(brut);
  const {paquet, pourquoi} = retoucher(origine);
  const texte = JSON.stringify(paquet), comp = complements(paquet, o.fichiers);
  const j = journal(origine, paquet, pourquoi, [Buffer.byteLength(brut), Buffer.byteLength(texte)]);
  if (j.sans_raison.length) throw new Error('Différences sans raison : ' + j.sans_raison.join(', '));
  fs.mkdirSync(o.sortie, {recursive: true});
  fs.writeFileSync(path.join(o.sortie, 'sante_v6_paquet_retouche.json'), texte);
  fs.writeFileSync(path.join(o.sortie, 'sante_v6_complements.json'), JSON.stringify(comp));
  fs.writeFileSync(path.join(o.sortie, 'JOURNAL_retouches.md'), j.texte);
  console.log(`paquet ${paquet.version} : ${Buffer.byteLength(texte)} octets, ${j.diffs.length} différences`);
  console.log(`compléments ${comp.version} : ${Buffer.byteLength(JSON.stringify(comp))} octets, ${Object.keys(comp.sources).length} cases sourcées, ${comp.differentiels.tableaux.length} tableaux`);
  return 0;
}

module.exports = {retoucher, complements, extraitsInterdits, differences, AJOUT};
if (require.main === module) { try { process.exit(principal(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exit(1); } }
