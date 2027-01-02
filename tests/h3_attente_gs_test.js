/* APPLI-18 (H-3, tâche 24) : ATTENDRE côté serveur. node tests/h3_attente_gs_test.js */
'use strict';
const T = require('./h3_commun');
const {ok, bloc, fin, J, K, E, monde, lignes} = T;
const base = o => Object.assign({id: 'AT1', animal: '9801', categorie: 'vache', pourquoi: 'un peu chaude', revoir_le: '2026-12-23T06:00', geste: 'reprendre la température', test: 'temperature', signes: ['ne mange plus'], case: 'A-1.1/06', diagnostic: 'D1', propylene: null}, o);
const attendre = (g, o) => g.ecrire(E, 'sante.attendre', base(o));
const att = (g, h) => { if (h) g.heure(h); g.frais(); return g.appel(E, 'sante.attentes', {}); };

bloc('revient toute seule le bon jour', () => {
  const g = monde('2026-12-22T20:00:00');
  ok(() => attendre(g).enregistre, 'enregistrée à 20 h');
  ok(() => att(g).dues.length === 0 && att(g).prevues.length === 1, 'pas due le soir même');
  ok(() => J(g.G.santeAttentesJour_()).length === 1, 'dans les attentes du jour');
  const a = att(g, '2026-12-23T05:00:00').dues[0];
  ok(() => a && a.animal === '9801' && a.geste === 'reprendre la température' && a.par === 'Elise' && a.signes === 'ne mange plus' && a.propylene_fait === false, 'due le lendemain dès 5 h, avec le geste');
  ok(() => att(g, '2026-12-25T05:00:00').dues.length === 1, 'pas faite : elle reste due');
});
bloc('même envoi deux fois', () => {
  const g = monde('2026-12-22T20:00:00');
  attendre(g);
  ok(() => attendre(g).deja === true && lignes(g, 'Sante_attentes').length === 1, 'une seule ligne');
});
bloc('date refusée → lendemain matin ; envoi tardif sans réseau', () => {
  const g = monde('2026-12-22T20:00:00');
  attendre(g, {revoir_le: 'bientôt'}); attendre(g, {id: 'AT2', animal: '9802', revoir_le: '2027-03-01'});
  ok(() => att(g).prevues.map(x => x.revoir_le).join() === '2026-12-23T06:00,2026-12-23T06:00', 'date illisible ou à plus de 30 jours : demain 6 h');
  const g2 = monde('2026-12-24T08:00:00');
  attendre(g2, {_cree: new Date(2026, 11, 22, 20, 0).getTime()});
  ok(() => att(g2).dues.length === 1 && att(g2).dues[0].revoir_le === '2026-12-23T06:00', 'gardée hors réseau 2 jours : due tout de suite, pas repoussée');
});
bloc('fait, impossible', () => {
  const g = monde('2026-12-22T20:00:00');
  attendre(g, {pourquoi: '=1+1'});
  ok(() => /^'.?=1\+1/.test(lignes(g, 'Sante_attentes')[0][6]), 'un texte qui commence par = reste un texte');
  g.heure('2026-12-23T07:00:00');
  const imp = {id: 'AT1', resultat: 'impossible', _id: 'x1', _ecriture: true};
  ok(() => g.appel(E, 'sante.attente_faite', imp).ok && att(g).dues.length === 0 && att(g).prevues[0].revoir_le === '2026-12-24T06:00', 'impossible : revue le lendemain matin');
  g.frais(); g.appel(E, 'sante.attente_faite', imp);
  ok(() => lignes(g, 'Sante_attentes').length === 2, 'même envoi deux fois : une ligne');
  g.heure('2026-12-24T07:00:00');
  ok(() => g.ecrire(E, 'sante.attente_faite', {id: 'AT1', resultat: 'fait', valeur: '38,6'}).ok && att(g).dues.length === 0 && att(g).prevues.length === 0, 'faite : plus rien');
  ok(() => lignes(g, 'Sante_attentes').length === 3 && lignes(g, 'Sante_attentes')[2][4] === "'9801", 'ligne ajoutée, numéro protégé');
  ok(() => !g.ecrire(E, 'sante.attente_faite', {id: 'ZZ', resultat: 'fait'}).ok, 'inconnue : refus');
});
bloc('close par un soin ; le test BHB reste dû', () => {
  const g = monde('2026-12-22T20:00:00');
  attendre(g); attendre(g, {id: 'AT2', animal: '9802', test: 'bhb', diagnostic: 'D2'});
  g.executer('var S = santeOnglet_("Sante6_soins", ["Id soin"]); ["9801", "9802"].forEach(function (a) { S.appendRow(["S" + a, new Date("2026-12-22T22:00:00"), "Elise", "\'" + a, "vache", "C-03", "", 600, "", "en cours"]); });');
  const d = att(g, '2026-12-23T08:00:00').dues;
  ok(() => d.map(x => x.animal).join() === '9802' && d[0].test === 'bhb', '9801 soignée : close ; BHB de la 9802 pas fait : il revient');
  const g2 = monde('2026-12-22T20:00:00'); attendre(g2);
  g2.executer('var T = santeOnglet_("Sante6_traces", ["a"]); T.appendRow([new Date("2026-12-22T21:00:00"), "D1", "Elise", "\'9801", "vache", "A", "fini"]);');
  ok(() => att(g2, '2026-12-23T08:00:00').dues.length === 1, 'le diagnostic qui a conclu « attendre » ne la clôt pas');
});

const pharma = g => {
  g.executer('var sh = pharmaOnglet_(PHARMA_ONGLET_PRODUITS, PHARMA_ENTETES_PRODUITS); sh.appendRow(["p1", "Propylene essai", "L", "", "", 0, 0, "", "oui", "", "", "", "P-900"]);');
};
const pro = q => ({ligne: 'C-03#1', produit: 'P-900', produit_nom: 'Propylene essai', quantite: q, unite: 'mL', voie: 'drench', fait_le: '2026-12-22T19:50'});
bloc('propylène : stock une seule fois, quantité vérifiée', () => {
  const g = monde('2026-12-22T20:00:00'); pharma(g);
  const r = attendre(g, {propylene: pro(111)});
  ok(() => r.stock && r.stock.decompte === true, 'stock sorti (' + JSON.stringify(r.stock || r) + ')');
  attendre(g, {propylene: pro(111)});
  ok(() => lignes(g, 'Pharmacie_mouvements').length === 1 && lignes(g, 'Pharmacie_mouvements')[0][7] === 'soin:AT1:propylene:1', 'une seule sortie, référence « soin:… »');
  ok(() => lignes(g, 'Sante_attentes')[0][20] === '' && !lignes(g, 'Alertes').length, 'quantité de la carte : rien à vérifier');
  ok(() => att(g, '2026-12-23T08:00:00').dues[0].propylene_fait === true, 'propylène noté fait');
  const g2 = monde('2026-12-22T20:00:00'); pharma(g2);
  attendre(g2, {propylene: pro(112)});
  ok(() => lignes(g2, 'Sante_attentes')[0][20] === 'quantité à vérifier' && lignes(g2, 'Alertes').length === 1 && lignes(g2, 'Alertes')[0][2] === 'orange', 'autre quantité : gardée, « à vérifier », alerte orange');
  const g3 = monde('2026-12-22T20:00:00'); g3.executer('pharmaSortieSoin_ = function () { throw new Error("stock en panne"); };');
  ok(() => attendre(g3, {propylene: pro(111)}).enregistre && lignes(g3, 'Sante_attentes').length === 1, 'stock en panne : enregistrée quand même');
});
fin('h3_attente_gs_test');
