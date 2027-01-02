/* Santé v7 – S6.doses : deux départs pour le lait (P1), quatre quartiers, « brut » avec une liste vide, options.lignes en
   intersection. Paquet INVENTÉ tests/donnees/sante7_paquet_FAUX.json. Aux changements d'heure, jamais plus tôt (règle 6 : 8 h ou 9 h). Usage : node tests/sante7_doses_test.js */
'use strict';
if (process.env.TZ !== 'Europe/Paris') {
  const r = require('child_process').spawnSync(process.execPath, [__filename].concat(process.argv.slice(2)),
    {stdio: 'inherit', env: Object.assign({}, process.env, {TZ: 'Europe/Paris'})});
  process.exit(r.status === null ? 1 : r.status);
}
const fs = require('fs'), path = require('path');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6/contrat.js'));
['doses', 'controles', 'choix', 'paquet'].forEach(f => require(path.join(RACINE, 'sante6', f + '.js')));
const BRUT = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees/sante7_paquet_FAUX.json'), 'utf8'));
const STOCK = BRUT._stock; delete BRUT._stock;
STOCK.produits['P-907'].stock = 10;
const copie = o => JSON.parse(JSON.stringify(o));
const PAQ = S6.paquet.preparer(BRUT, {});
const D = S6.doses;
const ctx = (maintenant, qui) => ({maintenant, animal: {numero: '9901', categorie: 'vache', poids_kg: 700, poids_source: 'pese', gestante: true, gestation_j: 220},
  etat: {}, en_cours: [], utilisateur: qui || {prenom: 'Matteo', role: 'salarie', direction: false}, reglages: {}, reponses_securite: {'animal.gestante': true}});
const JOUR = 86400000;
/* jour du calendrier « traitement + n jours », à l'heure donnée (heure locale) */
const plus = (iso, n) => { const d = new Date(iso); d.setDate(d.getDate() + n); return D.iso(d); };
const joursDe = (debut, fin) => Math.round((new Date(fin.slice(0, 10)) - new Date(debut.slice(0, 10))) / JOUR);

/* ---------- P1 : « la plus tardive de 4 j après le vêlage et 30 j après le traitement » (inventé) ---------- */
['2027-01-05T08:00:00+01:00', '2027-03-15T08:00:00+01:00', '2027-10-10T08:00:00+02:00'].forEach(T => {
  const saison = T.slice(0, 7);
  const P = D.prescrire(PAQ, 'Z-04', ctx(T), {stock: STOCK});
  const admins = P.lignes.filter(l => l.etat !== 'hors_condition').map(l => ({ligne: l.ligne, n: 1, fait_le: T}));
  ok(P.lignes.filter(l => l.etat !== 'hors_condition').length === 2, saison + ' : antibiotique et obturateur');
  [P.fin.lait, D.delais(P, admins, T).lait].forEach((f, i) => {
    ok(f.attend === 'velage' && f.h === null && f.prevue === null && f.au_moins === null && f.definitive === false && joursDe(T, f.plancher) === 30 && /la plus tardive/.test(f.texte),
      saison + ' P1 pas encore vêlée (' + (i ? 'noté' : 'plan') + ') : aucune date, le texte des deux délais, plancher à 30 j');
  });
  /* vêlée à 10 j → 30 ; à 26 j → 30 (égalité) ; à 27 j → 31 ; à 40 j → 44 */
  [[10, 30], [26, 30], [27, 31], [40, 44]].forEach(([v, attendu]) => {
    const Q = Object.assign(copie(P), {velage: plus(T, v)}), f = D.delais(Q, admins, plus(T, v)).lait;
    ok(!f.attend && joursDe(T, f.prevue) === attendu && f.prevue.slice(11, 16) >= '08:00' && f.prevue.slice(11, 16) <= '09:00' && f.definitive === true, saison + ' P1 vêlée à ' + v + ' j : lait au jour ' + joursDe(T, f.prevue || T) + ' (attendu ' + attendu + ')');
  });
  const Av = Object.assign(copie(P), {velage: plus(T, -2)}), f = D.delais(Av, admins, T).lait;
  ok(f.attend === 'velage' && f.prevue === null, saison + ' P1 vêlage noté avant le traitement : aucune date');
  ok(D.delais(P, admins, T).viande.prevue !== null, saison + ' : la viande garde sa date');
});
{
  const R = D.delaiRetenu({h: 720, type: 'notice', et: [{depart: 'velage', h: 96}]}, 'derniere_administration', 'lait');
  const R2 = D.delaiRetenu({h: 720, type: 'notice', et: [{depart: 'velage', h: 96}, {depart: 'derniere_administration'}]}, '', 'lait');
  ok(R.type === 'a_completer' && R.h === null && R2.type === 'a_completer', 'délai à deux départs illisible : à compléter, jamais une date trop courte');
}

/* ---------- quatre quartiers ---------- */
{
  const T = '2027-01-05T08:00:00+01:00', P = D.prescrire(PAQ, 'Z-04', ctx(T), {stock: STOCK, quartiers: ['AVG']});
  const l = P.lignes.filter(x => x.ligne === 'Z-04#1')[0];
  ok(l.nb_unites === 4 && l.quantite === 4 && l.dose_texte === '4 seringues : 1 dans chacun des 4 quartiers' && !/atteint/.test(l.dose_texte), 'quartiers_tous : « ' + l.dose_texte + ' », même si un seul quartier est noté');
  ok(!P.manque.length && P.complet === true, 'quartiers_tous : aucune question');
}

/* ---------- brut, options.lignes, options gardées ---------- */
{
  const T = '2027-01-05T08:00:00+01:00';
  const vide = D.prescrire(PAQ, 'Z-04', ctx(T), {brut: true, lignes: []}), tout = D.prescrire(PAQ, 'Z-04', ctx(T), {brut: true, lignes: ['Z-04#2']});
  const retenues = P => P.lignes.filter(l => l.etat !== 'hors_condition').map(l => l.ligne).join();
  ok(retenues(vide) === '' && !vide.choix_v7, 'brut + liste vide : zéro ligne');
  ok(retenues(tout) === 'Z-04#2', 'brut : seulement les lignes demandées');
  const P = D.prescrire(PAQ, 'Z-04', ctx(T), {stock: STOCK, lignes: ['Z-04#2', 'Z-01#1', 'Z-04#9']});
  ok(retenues(P) === 'Z-04#2', 'options.lignes : intersection avec le choix, jamais plus');
  const O = D.prescrire(PAQ, 'Z-04', ctx(T), {stock: STOCK, lignes: ['Z-04#1'], passe: [{produit: 'P-999', raison: 'perime'}], force: {antibiotique: 'x'}, exclues: ['y']});
  ok(!O.options.lignes && !O.options.stock && !O.options.brut && O.options.passe.length === 1 && O.options.force.antibiotique === 'x' && O.options.exclues[0] === 'y', 'options rendues : passe, force, exclues ; ni stock ni lignes');
  ok(retenues(D.prescrire(PAQ, 'Z-04', ctx(T), {stock: STOCK, exclues: ['Z-04#1']})) === '', 'antibiotique exclu : le salarié ne pose pas le bouchon seul');
  const S = S6.choix; S6.choix = undefined;
  const E = D.prescrire(PAQ, 'Z-04', ctx(T), {}); S6.choix = S;
  ok(/noyau santé incomplet/.test(E.erreur || '') && !E.lignes.length, 'sans choix.js : aucune ligne, « noyau santé incomplet »');
}
console.log('sante7_doses_test : ' + nOk + ' OK, ' + nKo + ' ECHEC');
process.exit(nKo ? 1 : 0);
