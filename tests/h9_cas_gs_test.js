/* H-9 (tâche 29) : un cas = une ligne qui se remplit seule, la page de la semaine, les changements. Tout est INVENTÉ (vaches 98xx). */
'use strict';
const C = require('./sante2_commun');
const {ok, bloc, fin, J, K, X, E, monde, vache} = C;

const ENT_TR = ['Horodatage', 'Id diagnostic', 'Prénom', 'Animal', 'Catégorie', 'Mode', 'Statut', 'Arbres', 'Dernière case', 'Fin', 'Cartes', 'Nb étapes', 'Paquet', 'Étapes (JSON)', 'Mesures (JSON)'];
const malade = (n, o = {}) => vache(n, Object.assign({niveau: 60, jours: 90, d: {lait: 12, rumination: 150, ingestion: 60, temp_lait_max: 40.2},
  v6: {gestante: false, cellules: 900}, pourquoi: ['Chute de lait', 'Température du lait haute'], criteres: ['Attention santé']}, o));

function nouveau(heure = '2026-12-22T08:00:00') {
  const g = monde(heure);
  g.charger(['apps-script/SanteCas.gs']);
  g.onglet = (nom, entetes, ...lignes) => { let sh = g.feuilles[nom]; if (!sh) { sh = g.G.SpreadsheetApp.getActive().insertSheet(nom); sh.appendRow(entetes); } lignes.forEach(l => sh.appendRow(l)); };
  g.rows = nom => (g.feuilles[nom] ? g.feuilles[nom].d.slice(1) : []).map(r => r.map(v => typeof v === 'string' ? v.replace(/^'/, '') : v));
  g.entetes = g.executer('CAS_ENTETES');
  g.cas = n => { const l = g.rows('Sante_cas').filter(r => r[2] === n).pop(); if (!l) return null; const o = {}; g.entetes.forEach((c, i) => { o[c] = l[i]; }); return o; };
  g.veille = s => J(g.G.santeCasVeille_(s));
  g.avancer = h => { g.heure(h); Object.keys(g.cache).forEach(k => delete g.cache[k]); };
  return g;
}
const liste = (g, vaches, o) => { g.liste(vaches, o); Object.keys(g.cache).forEach(k => delete g.cache[k]); };
const journal = (g, id) => g.rows('Sante_cas_journal').filter(r => !id || r[1] === id);

bloc('ouverture et instantané', () => {
  const g = nouveau();
  liste(g, [malade('9801'), vache('9802')]);
  const e = g.veille({});
  ok(e.nouveaux === 1 && g.rows('Sante_cas').length === 1, 'un cas pour la vache à voir, aucun pour la vache normale ' + JSON.stringify(e));
  const c = g.cas('9801');
  ok(c && c['Id cas'] === '2026-12-22-1' && c['Ouvert le'] === '2026-12-22' && c['État'] === 'ouvert', 'id du jour, ouvert');
  ok(c['Jours de lait'] === 90 && c.Gestation === 'non gestante', 'jours de lait et gestation');
  ok(c["L'appli pensait"] && c["L'appli pensait"] !== 'pas noté', "l'appli pensait : " + (c && c["L'appli pensait"]));
  ok(c['Vu le'] === 'pas noté' && c['Diagnostic final'] === 'pas noté', 'le reste : pas noté');
  const inst = c["Horizon à l'ouverture (JSON)"];
  ok(JSON.parse(inst).mesures_24h.lait === 12, 'instantané : les chiffres du moment');
  /* Horizon change : rien ne bouge */
  liste(g, [malade('9801', {d: {lait: 33, rumination: 480, ingestion: 290, temp_lait_max: 38.5}})], {genere_le: '2026-12-22T14:00:00'});
  g.avancer('2026-12-22T14:10:00'); g.veille(e);
  ok(g.cas('9801')["Horizon à l'ouverture (JSON)"] === inst, "l'instantané ne change pas quand Horizon change");
  ok(g.rows('Sante_cas').length === 1, 'pas de 2e cas');
});

bloc('liste périmée et rang', () => {
  const g = nouveau('2026-12-26T08:00:00');
  liste(g, [malade('9801')]);
  g.veille({});
  ok(g.rows('Sante_cas').length === 0, 'liste trop vieille : aucun cas ouvert');
  const g2 = nouveau();
  liste(g2, [vache('9803')]);
  g2.executer('var _p = santeAttentionPour_; santeAttentionPour_ = function (L, u) { var o = _p(L, u); o.vaches.forEach(function (v) { v.attention.rang = "voir"; v.attention.prediag = {texte: "Essai inventé", autres: ["autre piste"]}; }); return o; };');
  g2.veille({});
  const c = g2.cas('9803');
  ok(c && c["L'appli pensait"] === 'Essai inventé' && c['Autres pistes'] === 'autre piste', 'rang « voir » et pré-diagnostic de H-1 repris');
});

bloc('une fois par liste ou par heure', () => {
  const g = nouveau();
  liste(g, [malade('9801')]);
  const e = g.veille({});
  liste(g, [malade('9801'), malade('9804')]);
  g.avancer('2026-12-22T08:10:00');
  ok(g.veille(e).t === e.t && g.rows('Sante_cas').length === 1, 'même liste, moins d\'une heure : rien');
  g.avancer('2026-12-22T09:10:00');
  ok(g.veille(e).nouveaux === 1, 'une heure après : le nouveau cas');
});

bloc('10 relevés = mêmes lignes', () => {
  const g = nouveau();
  liste(g, [malade('9801'), malade('9804')]);
  g.veille({});
  const n = g.rows('Sante_cas').length, j = journal(g).length;
  for (let i = 0; i < 10; i++) { g.avancer('2026-12-' + (22 + Math.floor(i / 5)) + 'T' + (10 + i) + ':00:00'); g.veille({}); }
  ok(g.rows('Sante_cas').length === n && n === 2, 'mêmes cas ' + g.rows('Sante_cas').length);
  ok(journal(g).length === j, 'même journal ' + journal(g).length + ' / ' + j);
});

/* un monde avec un cas ouvert et les sources d'une visite */
function visite() {
  const g = nouveau();
  liste(g, [malade('9801')]);
  g.executer('var _p = santeAttentionPour_; santeAttentionPour_ = function (L, u) { var o = _p(L, u); o.vaches.forEach(function (v) { v.attention.prediag = {texte: "Mammite probable (essai inventé)"}; }); return o; };');
  g.veille({});
  g.onglet('Sante6_traces', ENT_TR, [new Date('2026-12-22T09:30:00'), 'D1', 'Elise', "'9801", 'vache', 'A', 'fini', 'A-1', 'A-1.1/06', 'carte', 'M-01A', 2, 'p1',
    JSON.stringify([{case: 'A-1.1/05', r: 'Non'}, {case: 'A-1.1/06', r: 'Oui'}, {case: 'A-1.1/07', r: 'Oui', annule: true}]), JSON.stringify({temperature_rectale: 39.4})]);
  g.avancer('2026-12-22T11:00:00');
  g.veille({});
  return g;
}

bloc('visite', () => {
  const g = visite(), c = g.cas('9801');
  ok(c['Vu le'] === '2026-12-22' && c['Vu par'] === 'Elise', 'qui et quand');
  ok(/temperature rectale 39.4/.test(c['Vu par le salarié']) && /A-1\.1\/06 : Oui/.test(c['Cases suivies']) && !/07/.test(c['Cases suivies']), 'mesures et cases, sans les annulées');
  ok(c["Réponse de l'appli"] === 'carte M-01A', "réponse de l'appli " + c["Réponse de l'appli"]);
  ok(c["L'appli avait raison"] === 'pas noté', 'jamais « oui » toute seule');
  ok(journal(g).some(r => r[3] === 'proposition'), 'mais une proposition au journal');
});

bloc('avis incomplet, traitement, suite, case déjà remplie', () => {
  const g = visite();
  const ENT_AP = g.executer('["Id appel","Horodatage","Fait le","Par","Animal","Catégorie","Événement","Raison","Urgent","Direct","Carte","Id diagnostic","Fiche","Réponse","Texte","Avis (JSON)","Manque"]');
  const ap = (ev, o = {}) => ['AP1', new Date('2026-12-22T11:05:00'), '2026-12-22T11:05:00', o.par || 'Elise', "'9801", 'vache', ev, o.raison || '', '', '', '', '', '', o.reponse || '', '', o.avis || '', o.manque || ''];
  g.onglet('Sante_appels', ENT_AP, ap('ouvert', {raison: 'fièvre'}), ap('reponse', {par: 'Kevin', raison: 'Kevin', reponse: 'traiter'}),
    ap('avis', {avis: JSON.stringify({par: 'veterinaire', lignes: [{produit: 'Produit inventé', dose: null, unite: '', voie: '', jours: null}]}), manque: '["dose"]'}));
  const R = g.executer('["Horodatage","Date","Heure","Animal","Catégorie","Carte","Motif","Produit (id)","Médicament","Quantité","Unité","Voie","Quartier ou patte","Ordonnance","Fin lait","Fin viande","Fait par","Saisi dans Horizon","Animal marqué","Id soin","N°","Remarque"]');
  g.onglet('Sante6_registre', R, [new Date(), "'2026-12-22", "'12:00", "'9801", 'vache', 'M-01A', '', '', 'Produit inventé', 5, 'mL', 'IM', '', '', '', '', 'Xavier', 'oui', '', 'S1', 1, '']);
  g.avancer('2026-12-22T13:00:00'); g.veille({});
  let c = g.cas('9801');
  ok(/Vétérinaire : Produit inventé : dose pas noté/.test(c['Avis du vétérinaire']) && /il manque : 1/.test(c['Avis du vétérinaire']), 'avis incomplet : « pas noté » ' + c['Avis du vétérinaire']);
  ok(c['Décision de Kevin'] === 'traiter', 'décision de Kevin');
  ok(/Produit inventé 5 mL IM \(22\/12\)/.test(c['Traitement fait']), 'traitement fait ' + c['Traitement fait']);
  ok(/^APPELER/.test(c["Réponse de l'appli"]) === false && c["Réponse de l'appli"] === 'carte M-01A', 'réponse déjà remplie : ne change pas');
  ok(journal(g).some(r => r[4] === "Réponse de l'appli" && /^APPELER : fièvre/.test(r[5])), 'la nouvelle réponse est au journal');
  /* suite J+3 par la question « guérie ? » */
  g.onglet('Sante_retours', ['Id', 'Horodatage', 'Animal', 'Source', 'Id source', 'Carte', 'Jour', 'Réponse', 'Texte', 'Par'],
    ['r_soin_S1', new Date('2026-12-25T07:00:00'), "'9801", 'soin', 'S1', '', 3, 'guerie', '', 'Elise']);
  g.avancer('2026-12-25T08:00:00'); g.veille({});
  ok(g.cas('9801')['Suite J+3'] === 'guérie (réponse à la question)', 'suite à J+3 ' + g.cas('9801')['Suite J+3']);
  /* J+30 : le suivi d'Horizon dit guérie → clos */
  g.onglet('Sante_suivi', ['Id', 'Horodatage', 'Animal', 'Catégorie', 'Id soin', 'Maladie', 'Depuis', 'État', 'Manque', 'Mesures (JSON)', 'Liste du', 'Par'],
    ['sv_S1', new Date('2026-12-26T07:00:00'), "'9801", 'vache', 'S1', 'mammite', '', 'guerie', '', '', '', 'appli']);
  g.avancer('2027-01-22T08:00:00'); g.veille({});
  c = g.cas('9801');
  ok(c['Suite J+30'] === 'guérie' && c['État'] === 'clos' && c['Clos le'] === '2027-01-22', 'clos à J+30 ' + c['Suite J+30'] + ' ' + c['État']);
  /* la réussite : il faut aussi la présence à 60 jours */
  ok(!journal(g).some(r => r[3] === 'réussite'), 'à 31 jours : on ne sait pas encore');
  g.executer('sante6AnimauxIndex_ = function () { return {"9801": {numero: "9801"}}; };');
  g.avancer('2027-02-22T08:00:00'); g.veille({});
  ok(journal(g).some(r => r[3] === 'réussite' && r[5] === 'réussi'), 'à 62 jours, présente : réussi');
});

bloc('réussite (règle de Kevin, pure)', () => {
  const g = nouveau(), r = d => g.G.santeCasReussite_(Object.assign({age: 60, traite: true, retraitement: false, sortie: false, lait7: true, presente60: true}, d));
  ok(r({}) === 'réussi', 'tout réuni');
  ok(r({lait7: null}) === 'on ne sait pas encore' && r({presente60: null}) === 'on ne sait pas encore' && r({age: 59}) === 'on ne sait pas encore', 'une donnée manque');
  ok(/^raté/.test(r({retraitement: true, age: 5})) && /^raté/.test(r({lait7: false})) && /^raté/.test(r({sortie: true})), 'échecs');
  ok(r({traite: false}) === 'pas de soin noté', 'sans soin');
});

bloc('actions : compléter, droits', () => {
  const g = visite(), id = '2026-12-22-1';
  let r = g.ecrire(E, 'sante.cas_completer', {cas: id, colonne: 'Suite J+3', valeur: 'pareil'});
  ok(r.ok && r.ecrit, 'un salarié note la suite ' + JSON.stringify(r).slice(0, 200));
  r = g.ecrire(E, 'sante.cas_completer', {cas: id, colonne: 'Suite J+3', valeur: 'mieux'});
  ok(r.ok && r.ecrit === false && g.cas('9801')['Suite J+3'] === 'pareil' && journal(g, id).some(x => x[5] === 'mieux'), 'case remplie : la nouvelle valeur va au journal');
  ok(g.ecrire(E, 'sante.cas_completer', {cas: id, colonne: 'Suite J+3', valeur: 'bof'}).ok === false, 'valeur hors liste refusée');
  ok(g.ecrire(E, 'sante.cas_completer', {cas: id, colonne: 'Diagnostic final', valeur: 'mammite'}).ok === false, 'salarié : pas de diagnostic final');
  ok(g.ecrire(K, 'sante.cas_completer', {cas: id, colonne: "Horizon à l'ouverture (JSON)", valeur: '{}'}).ok === false, 'instantané : jamais à la main');
  r = g.ecrire(X, 'sante.cas_completer', {cas: id, colonne: 'Diagnostic final', valeur: 'pneumonie inventée'});
  ok(r.ok && g.cas('9801')['Confirmé'] === 'pas noté', 'sans preuve : pas confirmé');
  g.ecrire(K, 'sante.cas_completer', {cas: id, colonne: 'Preuve', valeur: 'analyse'});
  ok(g.cas('9801')['Confirmé'] === 'oui', 'avec une preuve : confirmé');
  g.ecrire(K, 'sante.cas_completer', {cas: id, colonne: "L'appli avait raison", valeur: 'non'});
  ok(g.rows('Sante_changements').length === 1 && g.rows('Sante_changements')[0][8] === 'a_surveiller', 'une erreur confirmée devient une idée « à surveiller »');
  g.avancer('2026-12-22T14:00:00'); g.veille({});
  ok(g.rows('Sante_changements').length === 1, 'pas de ligne en double au relevé');
  const avant = journal(g).length, p = {cas: id, colonne: 'Vu par le salarié', valeur: 'x', _ecriture: true, _id: 'meme-id'};
  g.appel(E, 'sante.cas_completer', p); const apres = journal(g).length; g.appel(E, 'sante.cas_completer', p);
  ok(apres > avant && journal(g).length === apres, 'même _id deux fois = une seule écriture');
  ok(g.appel(E, 'sante.cas_semaine', {}).ok === false, 'salarié refusé sur la semaine');
  ok(g.appel(E, 'sante.cas_changement', {id: 'x', statut: 'oui', _ecriture: true, _id: 'a1'}).ok === false && g.ecrire(X, 'sante.cas_changement', {id: 'x', statut: 'oui'}).ok === false, 'changement : Kevin seul');
  const l = g.appel(E, 'sante.cas_liste', {animal: '9801'}), un = g.appel(E, 'sante.cas', {id});
  ok(l.ok && l.cas.length === 1 && un.ok && un.journal.length > 3 && un.cas.Animal === '9801', 'liste et détail ' + JSON.stringify(un).slice(0, 150));
});

bloc('changements : 5 cas, vétérinaire', () => {
  const g = nouveau();
  const H = g.executer('CAS_CHANG_ENTETES');
  const ligne = (id, n, med, danger) => [id, '2026-12-22', 'A-1', 'changement inventé ' + id, Array.from({length: n}, (_, i) => '2026-12-22-' + (i + 1)).join(' ; '), n, med, danger, 'a_surveiller', 'pas noté', 'pas noté', 'pas noté', 'pas noté'];
  g.onglet('Sante_changements', H, ligne('C4', 4, 'non', 'non'), ligne('C5', 5, 'non', 'non'), ligne('M5', 5, 'oui', 'non'), ligne('D1', 1, 'non', 'oui'), ligne('DM', 1, 'oui', 'oui'));
  const dire = (id, statut, plus) => g.ecrire(K, 'sante.cas_changement', Object.assign({id, statut}, plus));
  let r = dire('C4', 'oui');
  ok(!r.ok && /4 cas/.test(r.erreur), 'oui refusé à 4 cas : ' + r.erreur);
  ok(dire('C4', 'plus_tard').ok && dire('C4', 'non').ok, 'non et plus tard : toujours possibles');
  ok(dire('C5', 'oui').ok, 'oui à 5 cas');
  r = dire('M5', 'oui');
  ok(!r.ok && /vétérinaire/.test(r.erreur), 'médicament : refusé sans le vétérinaire');
  ok(dire('M5', 'oui', {accord_veterinaire: true}).ok, 'médicament : accepté avec');
  ok(dire('D1', 'oui').ok, 'danger : sans attendre 5 cas');
  ok(!dire('DM', 'oui').ok, 'danger et médicament : le vétérinaire reste obligatoire');
  const s = g.appel(K, 'sante.cas_semaine', {});
  const m = s.changements.find(x => x.id === 'M5');
  ok(m.statut === 'oui' && m.accord_veterinaire && m.decide_par === 'Kevin', 'la dernière ligne fait foi');
  ok(g.rows('Sante_changements').length === 10, 'on ajoute, on n\'efface rien ' + g.rows('Sante_changements').length);
});

bloc('semaine', () => {
  const g = nouveau();
  liste(g, [malade('9801'), malade('9804'), malade('9805'), malade('9806')]);
  g.veille({});
  let s = g.appel(K, 'sante.cas_semaine', {});
  ok(s.nb === 4 && s.peu === true && s.lundi === '2026-12-21' && s.dimanche === '2026-12-27' && s.mal_remplis.length === 4, '4 cas : peu de cas ' + JSON.stringify([s.nb, s.lundi]));
  ok(s.raison['on ne sait pas encore'] === 4 && s.erreurs.length === 0, 'rien de jugé');
  s = g.appel(K, 'sante.cas_semaine', {lundi: '2026-12-14'});
  ok(s.nb === 0 && s.mal_remplis.length === 0, 'semaine d\'avant : vide');
});

bloc('source illisible', () => {
  const g = nouveau();
  liste(g, [malade('9801')]);
  g.veille({});
  g.executer('var _l = santeCasLignes_; santeCasLignes_ = function (n, a, b) { if (n === "Sante6_registre") throw new Error("panne inventée"); return _l(n, a, b); };');
  g.avancer('2026-12-22T10:00:00'); g.veille({});
  ok(g.cas('9801')['État'] === 'ouvert' && journal(g).some(r => r[3] === 'source illisible' && /registre/.test(r[5])), 'le cas reste ouvert, et c\'est écrit');
});

fin('h9_cas_gs_test');
