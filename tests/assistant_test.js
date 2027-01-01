/* Test du PARSEUR de l'assistant (fonction pure) et des réponses : node tests/assistant_test.js
   Plus de 30 phrases de la ferme (nombres en lettres et en chiffres, « virgule », unités, prénoms sans accents).
   Données INVENTÉES (aucun numéro d'animal réel, aucun index ni compteur réel). Aucun réseau. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const racine = path.join(__dirname, '..');

/* modules voisins chargés comme dans le navigateur (machines du carnet GNR, lots et décision des refus, base santé de démo) */
const bac = {localStorage: {getItem() { return null; }, setItem() {}}, console, setTimeout, clearTimeout};
bac.window = bac; bac.self = bac; vm.createContext(bac);
['gnr', 'refus', 'sante'].forEach(m => vm.runInContext(fs.readFileSync(path.join(racine, 'modules', m + '.js'), 'utf8'), bac, {filename: m + '.js'}));
const M = bac.ARVORIK.modules;
const P = require('../modules/assistant.js');

let n = 0, echecs = 0;
const ok = (c, m) => { n++; if (c) return; echecs++; console.log('ECHEC ' + m); };
const egal = (a, b, m) => { try { assert.deepStrictEqual(JSON.parse(JSON.stringify(a === undefined ? null : a)), JSON.parse(JSON.stringify(b === undefined ? null : b))); n++; } catch (e) { n++; echecs++; console.log('ECHEC ' + m + '\n   attendu ' + JSON.stringify(b) + '\n   obtenu  ' + JSON.stringify(a)); } };

const AUJ = '2026-12-08';   // un mardi (jour de la bascule)
const C = {
  personnes: [{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Matteo', role: 'chauffeur'}, {prenom: 'Elise', role: 'salarie'},
    {prenom: 'Alexis', role: 'salarie'}, {prenom: 'Kerian', role: 'salarie'}, {prenom: 'Baptiste', role: 'salarie'}],
  machines: M.gnr._calc.DEFAUT.machines, travaux: M.gnr._calc.DEFAUT.travaux, lots: M.refus.LOTS, aujourdhui: AUJ, moi: 'Matteo'
};
const A = (ph, att) => P.analyser(ph, C, att || null);
const sous = (o, cles) => { const r = {}; cles.forEach(k => { if (o && o[k] !== undefined) r[k] = o[k]; }); return r; };

/* ---------- 1. nombres ---------- */
const chiffres = s => P.decimales(P.motsEnChiffres(P.plat(s)));
egal(chiffres('cent quatre-vingt-six'), '186', 'cent quatre-vingt-six');
egal(chiffres('quatre-vingt-dix-sept'), '97', 'quatre-vingt-dix-sept');
egal(chiffres('soixante et onze'), '71', 'soixante et onze');
egal(chiffres('vingt et un'), '21', 'vingt et un');
egal(chiffres('deux mille vingt-six'), '2026', 'deux mille vingt-six');
egal(chiffres('mille sept cent soixante-deux virgule sept'), '1762,7', 'virgule en lettres');
egal(chiffres('trente-huit virgule cinq'), '38,5', 'trente-huit virgule cinq');
egal(chiffres('douze virgule zéro cinq'), '12,05', 'virgule zéro cinq');
egal(chiffres('un zéro sept trois quatre sept'), '107347', 'chiffres dictés un par un');
egal(chiffres('cent sept mille trois cent quarante-sept'), '107347', 'cent sept mille…');
egal(P.milliers('index 107 347'), 'index 107347', 'espace des milliers');
egal(P.milliers('le 6r1 186 litres'), 'le 6r1 186 litres', 'pas de collage après une lettre');
egal(P.nombre('1 762,7'), 1762.7, 'nombre à la française');

/* ---------- 2. prénoms tolérants ---------- */
egal(P.trouverPersonne('Mathéo', C.personnes), 'Matteo', 'Mathéo = Matteo');
egal(P.trouverPersonne('matheo', C.personnes), 'Matteo', 'matheo = Matteo');
egal(P.trouverPersonne('Élise', C.personnes), 'Elise', 'Élise = Elise');
egal(P.trouverPersonne('Kérian', C.personnes), 'Kerian', 'Kérian = Kerian');
egal(P.trouverPersonne('Xavié', C.personnes), 'Xavier', 'une lettre près (reconnaissance vocale)');
egal(P.trouverPersonne('Bob', C.personnes), null, 'inconnu');

/* ---------- 3. phrases réelles de la ferme ---------- */
const CAS = [
  /* carnet GNR */
  ['plein de 186 litres sur le 6R1', 'gnr_plein', {machine: '6R1', litres_gnr: 186}, ['heures', 'index_cuve_apres']],
  ['Plein de cent quatre-vingt-six litres sur le six R un', 'gnr_plein', {machine: '6R1', litres_gnr: 186}, ['heures', 'index_cuve_apres']],
  ['plein 6 R 1 186 L compteur 1 762,7 index 107 347', 'gnr_plein', {machine: '6R1', litres_gnr: 186, heures: 1762.7, index_cuve_apres: 107347}, []],
  ['6R2 deux cents litres et vingt litres d\'AdBlue', 'gnr_plein', {machine: '6R2', litres_gnr: 200, adblue_l: 20}, ['heures', 'index_cuve_apres']],
  ['plein du T7 330 litres à 5 712 heures index cent sept mille trois cent quarante-sept', 'gnr_plein', {machine: 'T7', litres_gnr: 330, heures: 5712, index_cuve_apres: 107347}, []],
  ['plein du 155 mille sept cent soixante-deux virgule cinq heures', 'gnr_plein', {machine: '155', heures: 1762.5}, ['litres_gnr', 'index_cuve_apres']],
  ['plein de la mélangeuse 120 litres compteur à 4 210 index un zéro sept trois quatre sept', 'gnr_plein', {machine: 'TAT', litres_gnr: 120, heures: 4210, index_cuve_apres: 107347}, []],
  ['plein du T6 hier 90 litres pas complet', 'gnr_plein', {machine: 'T6', litres_gnr: 90, plein_complet: false, date: '2026-12-07'}, ['heures', 'index_cuve_apres']],
  ['j\'ai mis 50 litres dans le télescopique', 'gnr_plein', {machineChoix: ['542', '525'], litres_gnr: 50}, ['machine', 'heures', 'index_cuve_apres']],
  ['plein du 6R3 pour le paillage 210 litres', 'gnr_plein', {machine: '6R3', litres_gnr: 210, travail_avant: 'PAI'}, ['heures', 'index_cuve_apres']],
  ['gasoil autre machine 40 litres', 'gnr_plein', {machine: 'AUT', litres_gnr: 40}, ['machine_autre', 'index_cuve_apres']],
  /* refus */
  ['refus moins d\'une heure', 'refus', {reste: {minutes: 60, type: 'max'}}, ['lot', 'chauffe']],
  ['Refus des VL deux heures et demie, ça chauffe pas', 'refus', {lot: 'VL_BREHAND', reste: {minutes: 150, type: 'exact'}, chauffe: 'non'}, []],
  ['auge des VL trois quarts d\'heure, c\'est très pailleux', 'refus', {lot: 'VL_BREHAND', reste: {minutes: 45, type: 'exact'}, chauffe: 'oui'}, []],
  ['refus des prépas une heure et quart', 'refus', {lot: 'PREPA', reste: {minutes: 75, type: 'exact'}}, ['chauffe']],
  ['refus génisses 300 kilos', 'refus', {lotChoix: ['GEN_HANGAR', 'GEN_PLEMY'], reste: {kg: 300}}, ['lot', 'chauffe']],
  ['refus Plémy 1,5 tonne ça chauffe', 'refus', {lot: 'GEN_PLEMY', reste: {kg: 1500}, chauffe: 'oui'}, []],
  ['refus vide aux taries', 'refus', {lot: 'TAR_MAGUELO', reste: {minutes: 0, type: 'exact', vide: true}}, ['chauffe']],
  ['refus VL entre une et deux heures', 'refus', {lot: 'VL_BREHAND', reste: {minutes: 90, type: 'entre'}}, ['chauffe']],
  ['il reste plus de deux heures de ration aux VL, auge grattée', 'refus', {lot: 'VL_BREHAND', reste: {minutes: 120, type: 'min'}, gratte: 'oui'}, ['chauffe']],
  ['refus 1h30 génisses du hangar', 'refus', {lot: 'GEN_HANGAR', reste: {minutes: 90, type: 'exact'}}, ['chauffe']],
  /* consignes */
  ['dis à Mathéo que la barrière case 3 est cassée', 'consigne', {a: 'Matteo', texte: 'La barrière case 3 est cassée.', jour: AUJ}, []],
  ['préviens tout le monde que le robot 2 est en panne', 'consigne', {a: 'tous', texte: 'Le robot 2 est en panne.', jour: AUJ}, []],
  ['rappelle à Xavier de commander le minéral', 'consigne', {a: 'Xavier', texte: 'Commander le minéral.', jour: AUJ}, []],
  ['consigne pour Élise : gratter l\'auge des prépas demain', 'consigne', {a: 'Elise', texte: 'Gratter l\'auge des prépas demain.', jour: '2026-12-09'}, []],
  ['dis à Alexis demain matin de pailler les génisses', 'consigne', {a: 'Alexis', texte: 'Pailler les génisses.', jour: '2026-12-09'}, []],
  ['message à Kevin : la vache 9001 boite', 'consigne', {a: 'Kevin', texte: 'La vache 9001 boite.', jour: AUJ}, []],
  ['dis à Bob que le portail est ouvert', 'consigne', {aInconnu: 'bob', texte: 'Le portail est ouvert.'}, ['a']],
  /* questions */
  ['Combien de jours de stock ?', 'stock', {commander: false, cible: ''}],
  ['il reste combien de soja ?', 'stock', {cible: 'soja'}],
  ['qu\'est-ce qu\'il faut commander ?', 'stock', {commander: true}],
  ['stock du silo huit', 'stock', {cible: 'silo 8'}],
  ['qui fait la mélangeuse aujourd\'hui ?', 'planning', {role: 'melangeuse', jour: AUJ}],
  ['qui est de traite ce soir ?', 'planning', {role: 'vaches'}],
  ['qui fait les refus demain ?', 'planning', {role: 'refus', jour: '2026-12-09'}],
  ['je fais quoi demain ?', 'planning', {moi: true, jour: '2026-12-09'}],
  ['que fait Élise aujourd\'hui ?', 'planning', {personne: 'Elise'}],
  ['quel protocole pour une mammite ?', 'protocole', {cible: 'mammite'}],
  ['fiche pour la fièvre de lait', 'protocole', {}],
  ['que faire pour un veau qui a la diarrhée ?', 'protocole', {animal: 'veau'}],
  ['quelles vaches à revoir ?', 'revoir', {animal: 'vache'}],
  ['veaux à surveiller', 'revoir', {animal: 'veau'}],
  /* jamais de prix */
  ['c\'est quoi le prix du soja ?', 'prix', {}],
  ['quelle est la MCA ce mois-ci ?', 'prix', {}],
  ['combien coûte le correcteur ?', 'prix', {}],
  ['aide', 'aide', {}]
];
CAS.forEach(([ph, it, champs, manque]) => {
  const r = A(ph);
  egal(r.intention, it, `« ${ph} » : intention`);
  egal(sous(r.champs, Object.keys(champs)), champs, `« ${ph} » : champs`);
  if (manque) egal(r.manque, manque, `« ${ph} » : ce qui manque`);
});
ok(CAS.length >= 30, 'au moins 30 phrases réelles : ' + CAS.length);

/* ---------- 4. dialogue : compléter, confirmer, annuler ---------- */
function dialogue(phrases) {
  let att = null; const out = [];
  phrases.forEach(ph => {
    const r = A(ph, att);
    if (['gnr_plein', 'refus', 'consigne'].includes(r.intention)) att = {intention: r.intention, champs: Object.assign({}, r.champs), manque: r.manque};
    else if (r.intention === 'complement' && att) { Object.assign(att.champs, r.champs); att.manque = P.manques(att.intention, att.champs); }
    else if (r.intention === 'annuler' || r.intention === 'confirmer') att = null;
    out.push({i: r.intention, manque: att ? att.manque.slice() : null, champs: att ? Object.assign({}, att.champs) : null});
  });
  return out;
}
let d = dialogue(['plein de 186 litres sur le 6R1', '1762', 'index 107 347', 'non, 1765 heures', 'oui']);
egal(d.map(x => x.i), ['gnr_plein', 'complement', 'complement', 'complement', 'confirmer'], 'GNR : compléter puis « oui »');
egal(sous(d[3].champs, ['heures', 'index_cuve_apres']), {heures: 1765, index_cuve_apres: 107347}, 'GNR : correction « non, 1765 heures »');
egal(d[3].manque, [], 'GNR : plus rien ne manque');
d = dialogue(['refus moins d\'une heure', 'VL', 'non', 'oui']);
egal(d.map(x => x.i), ['refus', 'complement', 'complement', 'confirmer'], 'refus : lot demandé, puis « non » = ne chauffe pas');
egal(d[2].champs.chauffe, 'non', 'refus : « non » répond à « ça chauffe ? »');
d = dialogue(['oui']);
egal(d[0].i, 'inconnu', '« oui » sans rien en cours : rien enregistré');
d = dialogue(['plein de 186 litres sur le 6R1', 'oui']);
egal(d[1].i, 'inconnu', '« oui » alors qu\'il manque des chiffres : PAS de confirmation');
d = dialogue(['dis à Bob que le portail est ouvert', 'à Xavier', 'c\'est bon']);
egal(d.map(x => x.i), ['consigne', 'complement', 'confirmer'], 'consigne : personne inconnue, puis le bon prénom');
d = dialogue(['refus génisses 300 kilos', 'Plémy', 'ça chauffe', 'annule']);
egal(d.map(x => x.i), ['refus', 'complement', 'complement', 'annuler'], 'refus : lot au choix, puis annuler');
d = dialogue(['j\'ai mis 50 litres dans le télescopique', 'le 542', 'compteur 3 200', 'quelles vaches à revoir ?', 'index 107 400']);
egal(d.map(x => x.i), ['gnr_plein', 'complement', 'complement', 'revoir', 'complement'], 'une question au milieu d\'une saisie');
egal(d[4].manque, [], 'saisie gardée pendant la question');

/* ---------- 5. réponses ---------- */
const E = {silos: [
  {nom: 'Silo A – correcteur (démo)', joursRestants: 3.4, rupture: '2026-12-11', commanderAvant: '2026-12-06', niveau: 'urgent'},
  {nom: 'Silo B – Dual Soy (démo)', joursRestants: 7.8, rupture: '2026-12-15', commanderAvant: '2026-12-10', niveau: 'a_commander'},
  {nom: 'Silo 8 – minéral (démo)', joursRestants: 25, rupture: '2027-01-02', commanderAvant: '2026-12-26', niveau: 'ok'},
  {nom: 'Kaolin', joursRestants: null, niveau: 'inconnu'}],
  couloirs: [{nom: 'Silo n°4 – maïs (démo)', joursRestants: 180, mois: 5.9}, {nom: 'Silo n°3 (fermé)', joursRestants: null, ferme: true}]};
let r = P.repStocks(E, {}, AUJ);
ok(/1 urgent, 1 à commander/.test(r.texte) && r.niveau === 'rouge', 'stocks : résumé ' + r.texte);
ok(r.lignes[0].texte.startsWith('Silo A') && /environ 3 j/.test(r.lignes[0].texte) && /vide vers le 11\/12/.test(r.lignes[0].texte), 'stocks : le plus court en premier, jours entiers, date de rupture');
ok(!r.lignes.some(l => /fermé/.test(l.texte)), 'stocks : silo fermé pas listé');
r = P.repStocks(E, {cible: 'soja'}, AUJ);
ok(/Dual Soy/.test(r.texte) && r.lignes.length === 1, 'stocks : « soja » trouve Dual Soy');
r = P.repStocks(E, {cible: 'silo 8'}, AUJ);
ok(/Silo 8/.test(r.texte), 'stocks : « silo 8 »');
r = P.repStocks(E, {cible: 'maïs'}, AUJ);
ok(/maïs/.test(r.texte) && /5,9 mois/.test(r.lignes[0].texte), 'stocks : silo couloir en jours et mois');
r = P.repStocks(E, {commander: true}, AUJ);
ok(/À commander : Silo A.*Silo B/.test(r.texte) && /date de commande dépassée/.test(r.lignes[0].texte) && /commander avant le 10\/12/.test(r.lignes[1].texte), 'stocks : à commander');
r = P.repStocks(E, {cible: 'luzerne'}, AUJ);
ok(/Je ne trouve pas/.test(r.texte), 'stocks : aliment inconnu');
ok(P.repStocks({refuse: "Tu n'as pas accès aux stocks."}, {}, AUJ).texte === "Tu n'as pas accès aux stocks.", 'stocks : droit refusé');

const PL = {jour: AUJ, roles: {melangeuse: ['Kevin'], refus: ['Kevin'], vaches: ['Elise', 'Xavier']}, chauffeur: 'Kevin'};
egal(P.repPlanning(PL, {role: 'melangeuse', jour: AUJ}, 'Matteo', AUJ).texte, "Mélangeuse aujourd'hui : Kevin.", 'planning : un rôle');
egal(P.repPlanning(PL, {moi: true, jour: AUJ}, 'Kévin', AUJ).texte, "Tu fais aujourd'hui : mélangeuse, refus.", 'planning : moi (accents tolérés)');
egal(P.repPlanning(PL, {moi: true, jour: AUJ}, 'Matteo', AUJ).texte, "Tu n'es pas dans le planning aujourd'hui.", 'planning : pas dans le planning');
egal(P.repPlanning(PL, {personne: 'Elise', jour: AUJ}, 'Matteo', AUJ).texte, "Elise fait aujourd'hui : vaches (traite, astreinte).", 'planning : une personne');
egal(P.repPlanning(PL, {jour: AUJ}, 'Matteo', AUJ).lignes.length, 3, 'planning : qui fait quoi');
ok(/Je n'ai pas le planning de demain/.test(P.repPlanning({roles: {}}, {jour: '2026-12-09'}, 'Matteo', AUJ).texte), 'planning : absent');

const base = M.sante.demo.base().base;
const S = {fiches: [].concat(base.protocoles_valides, base.protocoles_pr).map(f => ({id: f.id, titre: f.titre, statut: f.statut || '', population: f.population})),
  signes: base.signes.map(s => ({id: s.id, nom: s.nom, population: s.population}))};
r = P.repFiches(S, A('quel protocole pour une mammite ?').champs);
ok(/Fiche TS01 « Mammite clinique »/.test(r.texte) && r.actions[0].aller === 'sante', 'protocole : mammite → TS01 ' + r.texte);
r = P.repFiches(S, A('fiche pour la fièvre de lait').champs);
ok(/TS05/.test(r.texte) && !/TS01/.test(r.texte), 'protocole : fièvre de lait → TS05 ' + r.texte);
r = P.repFiches(S, A('quel protocole pour une boiterie ?').champs);
ok(/Pas de fiche de traitement validée/.test(r.texte) && /Kevin/.test(r.texte), 'protocole : pas de fiche → soin guidé, appeler Kevin');
ok(!/\b\d+ ?(ml|mL|g|mg|cc)\b/.test(JSON.stringify(P.repFiches(S, {cible: ''}))), 'protocole : aucun dosage dans la réponse');
r = P.repFiches({fiches: [{id: 'TS99', titre: 'Diarrhée du veau', statut: 'en attente de validation véto'}], signes: []}, A('protocole diarrhée veau').champs);
ok(/à valider par le vétérinaire/.test(r.texte), 'protocole : fiche non validée marquée « à valider par le vétérinaire »');

const RV = {source: 'démo', liste: [{animal: '9001', type: 'vache', motif: 'mammite', niveau: 'orange'}, {animal: '9017', type: 'vache', motif: 'boiterie', niveau: 'rouge'},
  {animal: '9102', type: 'veau', motif: 'diarrhée', niveau: 'jaune'}]};
r = P.repRevoir(RV, {});
ok(r.texte === '3 animaux à revoir (démo).' && r.lignes[0].texte.startsWith('Vache 9017') && r.niveau === 'rouge', 'revoir : rouge en premier ' + r.texte);
egal(P.repRevoir(RV, {animal: 'veau'}).texte, '1 veau à revoir (démo).', 'revoir : veaux seulement');
ok(/Aucune vache à revoir/.test(P.repRevoir({liste: []}, {}).texte), 'revoir : liste vide');

/* ---------- 6. jamais de prix ---------- */
egal(P.sansPrix('Correcteur : 412 € la tonne'), '(chiffre réservé à Kevin)', 'garde-fou € ');
egal(P.sansPrix('MCA du mois : 210'), '(chiffre réservé à Kevin)', 'garde-fou MCA');
egal(P.sansPrix('Silo 8 : environ 12 j'), 'Silo 8 : environ 12 j', 'texte normal gardé');
r = P.repStocks({silos: [{nom: 'Correcteur prix 400 €', joursRestants: 5, niveau: 'ok'}]}, {}, AUJ);
ok(!/€|prix/.test(JSON.stringify(r.lignes)), 'stocks : ligne avec un prix masquée');
const src = fs.readFileSync(path.join(racine, 'modules/assistant.js'), 'utf8');
ok(!/kevinApiUrl|apps-script-kevin|api\(['"]kevin\./.test(src), 'aucun accès à la Partie Kevin depuis l\'assistant');
ok(!/AKfycb|docs\.google\.com|@[a-z0-9-]+\.(fr|com|bzh)\b/i.test(src + fs.readFileSync(path.join(racine, 'apps-script/Assistant.gs'), 'utf8')), 'aucun identifiant de fichier ni adresse dans le code');

/* ---------- 7. estimation des refus (mêmes consignes que le module Refus) ---------- */
const reg = M.refus.reglagesDe(null);
const dec = ph => { const ch = A(ph).champs; const kg = ch.reste.kg != null ? ch.reste.kg : P.estimerMinutes(ch.reste) / 60 * 250; return M.refus.decider({kg, consoH: 250, chauffe: 'non', maintenant: new Date(2026, 11, 8, 7, 0)}, reg); };
egal(dec('refus des VL moins d\'une heure').cas, 1, '« moins d\'une heure » → « Nettoie toute l\'auge »');
egal(dec('refus des VL une heure et demie').cas, 2, '1 h 30 → cas 2');
egal(dec('refus des VL plus de deux heures').cas, 3, '« plus de deux heures » → cas 3');
egal(dec('refus des VL 300 kilos').reste, 72, '300 kg à 250 kg/h → 1 h 12');

/* ---------- 8. v0.6.3 : « surtout de la paille » (G11) et même consigne que l'écran Refus pour chaque lot (D4) ---------- */
["c'est surtout de la paille", 'que de la paille', "c'est que de la paille", "c'est presque que de la paille", 'il ne reste plus que de la paille', 'rien que de la paille', "c'est quasiment que d'la paille"].forEach(ph => {
  d = dialogue(['refus des taries, 2 heures', ph]);
  egal([d[1].i, d[1].champs.paille, d[1].manque, d[1].champs.reste], ['complement', 'oui', [], {minutes: 120, type: 'exact'}], `« ${ph} » : compris du premier coup, rien d'autre à demander`);
});
egal(sous(A("refus de Plémy 2 heures, c'est surtout de la paille").champs, ['lot', 'paille']), {lot: 'GEN_PLEMY', paille: 'oui'}, 'paille : dite dans la première phrase');
egal(A('refus des VL, rien que de la paille').manque, ['reste'], '« rien que de la paille » : l\'auge n\'est pas vide, on demande ce qui reste');
d = dialogue(['refus des taries, 2 heures', "c'est pas surtout de la paille"]);
egal([d[1].champs.paille, d[1].manque], ['non', ['chauffe']], 'paille : « pas surtout » = non, « ça chauffe ? » reste à demander');
egal(dialogue(['refus des taries, 2 heures', "y a pas que de la paille"])[1].manque, ['chauffe'], '« pas que de la paille » : ni oui ni non, on redemande');
egal(A('combien il reste de paille ?', {intention: 'refus', champs: {}, manque: ['lot']}).intention, 'stock', 'question sur le stock de paille : reste une question');
{
  const jour = {lots: {VL_BREHAND: {grattage: {jours: 9, sur7: 0}}}}, dl = o => M.refus.deciderLot && M.refus.deciderLot(Object.assign({kg: 500, consoH: 100, maintenant: new Date(2026, 11, 8, 7, 0)}, o), reg, jour) || {detail: '', chauffeur: {}};
  M.refus.LOTS.forEach(l => ['chauffe', 'paille'].forEach(q => {
    const x = dl({lotCode: l.code, [q]: 'oui'}), sec = ['GEN_PLEMY', 'TAR_MAGUELO'].includes(l.code);
    ok(x.jete && /jette tous les refus/.test(x.detail), `${l.nom}, ${q} : on jette tout`);
    ok(/Mets-les dans la fumière de la métha/.test(x.detail) === !sec && !/hangar à paille/.test(x.detail), `${l.nom}, ${q} : ${sec ? 'pas de fumière' : 'fumière de la métha'}`);
    ok(/lame orange/.test(x.detail) === ['VL_BREHAND', 'PREPA'].includes(l.code), `${l.nom}, ${q} : lame orange seulement VL et prépa`);
  }));
  ok(/Puis gratte l'auge aujourd'hui, à la lame orange\.$/.test(dl({lotCode: 'VL_BREHAND', chauffe: 'non'}).detail), 'VL, dernier grattage trop vieux : même phrase que l\'écran Refus');
  const px = P.paquetRefus({id: 'as1', champs: {lot: 'GEN_PLEMY', paille: 'oui'}, photos: {}}, Object.assign(dl({lotCode: 'GEN_PLEMY', paille: 'oui'}), {kg: 500}), new Date());
  egal([px.chauffe, px.paille, px.consigne, px.impose], ['non', 'oui', 'Jette tout (surtout de la paille)', true], 'paquet envoyé : paille notée, même consigne que l\'écran');
}

/* ---------- 9. v0.6.3 : les minutes dites juste avant une virgule comptent (« 1 heure 45, ça chauffe pas » était lu 1 h) ---------- */
[['0,9 heure', 54], ['59 minutes', 59], ['1 heure', 60], ['1 heure 01', 61], ['1,1 heure', 66], ['1 heure 45', 105], ['1,9 heure', 114], ['1 heure 59', 119], ['2 heures', 120], ['2 heures 01', 121], ['2,1 heures', 126]].forEach(([dit, m]) =>
  egal([A(`refus de la prépa, ${dit}, ça chauffe pas`).champs.reste.minutes, A(`refus de la prépa ${dit}`).champs.reste.minutes], [m, m], `« ${dit} » : ${m} min, avec ou sans virgule derrière`));

console.log(`${n - echecs}/${n} vérifications OK (${CAS.length} phrases de la ferme)`);
if (echecs) process.exit(1);
