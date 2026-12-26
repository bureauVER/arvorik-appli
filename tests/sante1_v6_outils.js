/* Outils des tests « santé 1 » (tests/sante1_v6_*_test.js) : serveur faux (tests/faux_google.js) + paquet de DÉMONSTRATION modifié en
   mémoire. Aucune dose, aucun produit, aucun délai écrit ici : tout vient de tests/donnees/sante6_paquet_FAUX.json. */
'use strict';
const fs = require('fs'), path = require('path');
const F = require('./faux_google');
const BRUT = fs.readFileSync(path.join(__dirname, 'donnees', 'sante6_paquet_FAUX.json'), 'utf8');
const p2 = x => String(x).padStart(2, '0');
const jour = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const iso = d => { d = d || new Date(); const o = -d.getTimezoneOffset(), a = Math.abs(o); return jour(d) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + (o < 0 ? '-' : '+') + p2(Math.floor(a / 60)) + ':' + p2(a % 60); };
const copie = o => JSON.parse(JSON.stringify(o));
/* suite de contrôles : tout est joué, puis le bilan (code 1 s'il y a un échec) */
function suite(nom) {
  let bon = 0, mal = 0;
  return {ok: (c, m) => { if (c) bon++; else mal++; console.log((c ? 'OK    ' : 'ECHEC ') + m); }, fin: () => { console.log(`${nom} : ${bon} OK, ${mal} ECHEC`); process.exitCode = mal ? 1 : 0; }};
}
const paquet = modifier => { const p = JSON.parse(BRUT); if (modifier) modifier(p); return p; };
const ligne = (p, id) => p.cartes[id.split('#')[0]].lignes.find(l => l.id === id);
const FORME = {injection: true, intramammaire: true, voie_orale: true};
const QUI = {K: {prenom: 'Kevin', role: 'kevin', direction: true, forme: FORME}, X: {prenom: 'Xavier', role: 'salarie', direction: true, forme: FORME}, M: {prenom: 'Matteo', role: 'salarie', direction: false, forme: FORME}};
/* serveur avec ce paquet, ouvert à tous ; vaches 9901 à 9909, hors robot */
function serveur(p) {
  const g = F.creer();
  g.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs', 'apps-script/Sante6Noyau.gs', 'apps-script/Sante6.gs']);
  const reglage = (c, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(c) + ', ' + JSON.stringify(v) + ', "", "sante")');
  g.personnes(Object.values(QUI).map(u => ({prenom: u.prenom, role: u.role})));
  reglage('acces.semaine_test', 'non'); reglage('sante.v6.ouvert_pour', 'tous');
  g.props.API_CLES = JSON.stringify(Object.fromEntries(Object.entries(QUI).map(([k, u]) => [k, {prenom: u.prenom, role: u.role}])));
  const poids = (p.cartes['X-01'].lignes.find(l => l.exemple) || JSON.parse(BRUT).cartes['X-01'].lignes.find(l => l.exemple)).exemple.poids_kg;
  const liste = JSON.stringify({genere_le: new Date().toISOString(), passage: '05:00', vaches: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ({numero: '990' + i, nom: '', lactation: 3, jours_lactation: 40, robot: 'R1', niveau_attention: 2,
    categorie: 'vache', criteres: [], pourquoi: [], v6: {poids_kg: poids, poids_date: jour(new Date()), gestante: false, au_robot: false, tarie: false}}))});
  const lire0 = g.G.DriveApp.getFileById;
  g.G.DriveApp.getFileById = id => id === 'PAQUET' ? {getBlob: () => ({getDataAsString: () => JSON.stringify(p)}), getLastUpdated: () => new Date(1000)} : id === 'LISTE' ? {getBlob: () => ({getDataAsString: () => liste})} : lire0(id);
  g.props.SANTE6_PAQUET_FICHIER = 'PAQUET'; g.props.SANTE_LISTE_FICHIER = 'LISTE';
  let k = 0;
  const lireApi = (cle, action, d) => g.appel(cle, action, d || {});
  const ecrire = (cle, action, d) => g.appel(cle, action, Object.assign({_ecriture: true, _id: 'w' + (++k)}, d));
  /* fiche de soin d'un téléphone : même noyau que le serveur ; modifier(prescription) = ce qu'un vieux téléphone enverrait */
  function fiche(cle, numero, carte, o) {
    o = o || {};
    const P = g.G.S6.paquet.preparer(o.paquet || lireApi(cle, 'sante.v6_paquet').paquet, {}), animal = copie(lireApi(cle, 'sante.v6_animal', {numero}).animal), quand = o.quand || new Date();
    const ctx = {animal, etat: {}, en_cours: [], maintenant: iso(quand), utilisateur: QUI[cle], reglages: {}, reponses_securite: {}};
    const prescription = copie(g.G.S6.doses.prescrire(P, carte, ctx, Object.assign({debut: iso(quand), quartiers: ['AVG']}, o.options || {})));
    for (let i = 0; i < 6; i++) { const f = (g.G.S6.controles.evaluer(P, prescription, ctx).a_demander || []).map(x => typeof x === 'string' ? x : x.fait); if (!f.length) break; f.forEach(x => { ctx.reponses_securite[x] = false; }); }
    if (o.modifier) o.modifier(prescription);
    return {id: 's_t' + (++k), diagnostic: 'd_t', animal, carte, paquet: P.version, prescription, verdict: null, reponses_securite: ctx.reponses_securite, valide_le: iso(quand), valide_par: QUI[cle].prenom, hors_reseau: !!o.hors_reseau};
  }
  return {g, S6: g.G.S6, lire: lireApi, ecrire, fiche, noter: (cle, soin, l, n, d) => ecrire(cle, 'sante.v6_administration', Object.assign({id: 'a_t' + (++k), soin, ligne: l, n, fait_le: iso(), saisi_horizon: true}, d))};
}
module.exports = {suite, paquet, ligne, serveur, iso, jour, copie, QUI};
