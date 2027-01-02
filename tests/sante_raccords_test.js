/* APPLI-18, intégration santé : les morceaux livrés à part se parlent-ils ? Paquet, vaches et chiffres INVENTÉS.
   Usage : node tests/sante_raccords_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const path = require('path'), R = path.join(__dirname, '..');
for (const f of ['contrat', 'moteur', 'horizon', 'doses', 'controles', 'choix', 'paquet', 'reponse']) require(path.join(R, 'sante6', f + '.js'));
const S6 = globalThis.S6, P = require('./donnees/sante7_paquet_FAUX.json');
let ko = 0, n = 0;
const dire = (c, m) => { n++; if (!c) ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };

/* ---------- 1. choix du produit (S20-A) → réponse (H-5) ---------- */
const T = '2027-01-05T08:00:00';
const conclure = (code, etat) => {
  const ctx = {maintenant: T, utilisateur: {role: 'salarie'}, animal: {categorie: 'vache', numero: '9801', poids_kg: 700, poids_date: '2027-01-04', gestante: false, jours_lactation: 90},
    etat: Object.assign({}, etat), reponses_securite: {}, donnes: []};
  const pr = S6.doses.prescrire(P, code, ctx, {debut: T, quartiers: ['ARD'], onglons: 1});
  return {pr, res: S6.reponse.conclureCarte(P, code, {pr, verdict: S6.controles.evaluer(P, pr, ctx), contexte: ctx})};
};
let avecQuestion = 0, apres = 0;
Object.keys(P.cartes).forEach(code => {
  let x = conclure(code, {});
  const q = (x.pr.choix_v7 && x.pr.choix_v7.questions) || [];
  if (q.length && x.res.source === 'carte' && !(x.pr.choix_v7 || {}).bloque) {
    if (x.res.demander) { avecQuestion++; dire(x.res.demander.join() === q.map(y => y.fait).join(), code + ' : les questions du choix du produit sont dites dans la réponse (' + x.res.demander.join(', ') + ')'); }
  }
  /* toutes les réponses données une à une : plus rien à demander */
  const etat = {};
  for (let i = 0; i < 12 && x.res.demander && x.res.demander.length; i++) { etat[x.res.demander[0].replace(/^etat\./, '')] = false; const y = conclure(code, etat); if (JSON.stringify(y.res.demander) === JSON.stringify(x.res.demander)) break; x = y; }
  if (q.length && !x.res.demander) apres++;
});
dire(avecQuestion > 0, avecQuestion + ' cartes avec une question encore ouverte');
dire(apres > 0, apres + ' cartes concluent une fois les réponses données');
