/* Outils communs des tests santé 2 (lot S). Données INVENTÉES (vaches 98xx). Un échec n'arrête pas le test : tout est compté,
   pour montrer « avant » (sur dev/sante2-base, fichiers neufs absents) et « après ». */
'use strict';
const fs = require('fs'), path = require('path');
const F = require('./faux_google');
const FICHIERS = ['Api', 'Sante', 'SanteAttention', 'SanteSignes', 'SanteRegles', 'SantePrelevements', 'SanteRetours', 'SanteMaj']
  .map(f => 'apps-script/' + f + '.gs').filter(f => fs.existsSync(path.join(F.RACINE, f)));
let nOk = 0, nKo = 0;
const ok = (c, m) => { let v = false; try { v = typeof c === 'function' ? c() : c; } catch (e) { m += ' — ' + e.message.slice(0, 90); } if (v) nOk++; else { nKo++; console.log('ECHEC ' + m); } };
const bloc = (nom, f) => { try { f(); } catch (e) { nKo++; console.log('ECHEC (bloc arrêté) ' + nom + ' — ' + String(e.message).slice(0, 160)); } };
const fin = (nom) => { console.log(nom + ' : ' + nOk + ' OK, ' + nKo + ' ECHEC'); process.exitCode = nKo ? 1 : 0; };
const J = o => JSON.parse(JSON.stringify(o === undefined ? null : o));

const K = 'KEVINCLETEST000001', X = 'XAVIERCLETEST00001', E = 'ELISECLETEST000001';
const NORM = {lait: 40, rumination: 500, ingestion: 300, temp_lait_max: 38.6};
const MAINT = '2026-12-22T08:00:00', LISTE = '2026-12-22T06:20:00';

function monde(maintenant = MAINT) {
  const g = F.creer().charger(FICHIERS), G = g.G;
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}, [E]: {prenom: 'Elise', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Elise', role: 'salarie'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  g.heure = h => g.executer('santeSignesMaintenant_ = function () { return new Date(' + JSON.stringify(h) + '); };');
  g.heure(maintenant);
  g.regler = (c, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(c) + ', ' + JSON.stringify(v) + ', "", "test")');
  g.liste = (vaches, o = {}) => {
    const L = Object.assign({genere_le: LISTE, passage: '5h', vaches}, o);
    g.drive.fichiers.LISTE2 = {getDataAsString: () => JSON.stringify(L)}; g.props.SANTE_LISTE_FICHIER = 'LISTE2'; delete g.cache.sante_v03;
  };
  /* la liste servie à une personne, comme « jour » */
  g.pour = (qui = 'E') => {
    const u = qui === 'K' ? {prenom: 'Kevin', role: 'kevin'} : qui === 'X' ? {prenom: 'Xavier', role: 'salarie'} : {prenom: 'Elise', role: 'salarie'};
    delete g.cache.sante_attention_ev; delete g.cache.sante_signes_soins; delete g.cache.sante_prelevements; delete g.cache.sante_retours_dus;
    return J(G.santeAttentionPour_(G.santeApi_(), u));
  };
  g.a = (numero, qui) => { const v = g.pour(qui).vaches.find(x => String(x.numero) === numero); return v ? v.attention : null; };
  g.note = (animal, o = {}) => G.santeAttentionNote_({prenom: o.qui || 'Elise', role: o.role || 'salarie'}, {animal, motif: 'note', texte: o.texte || 'vue', source: 'texte'},
    Object.assign({statut: 'compris', note_id: 'N' + Math.random().toString(36).slice(2), categorie: 'deja_vue', texte_propre: o.texte || 'vue', actions: []}, o.rep || {}));
  g.ecrire = (cle, action, d) => g.appel(cle, action, Object.assign({_ecriture: true, _id: 'id' + Math.random().toString(36).slice(2)}, d));
  return g;
}
/* une vache de la liste du PC. o : {jours, d (24 h), n (normale), q (quartiers), v6, criteres, pourquoi, niveau, series, traitement, reproduction} */
function vache(numero, o = {}) {
  const v = {numero, jours_lactation: o.jours === undefined ? 120 : o.jours, niveau_attention: o.niveau || 10, criteres: o.criteres || [], pourquoi: o.pourquoi || [],
    mesures: Object.assign({dernieres_24h: Object.assign({lait: 40, rumination: 500, ingestion: 300, temp_lait_max: 38.6}, o.d || {})}, o.series || {}),
    normale: Object.assign({}, NORM, o.n || {}), v6: Object.assign({quartiers: o.q || {AVG: {conductivite: 5}, AVD: {conductivite: 5}, ARG: {conductivite: 5}, ARD: {conductivite: 5}}}, o.v6 || {})};
  if (o.traitement) v.traitement = o.traitement;
  if (o.reproduction) v.reproduction = {etat: o.reproduction};
  return v;
}
/* séries des jours d'avant la liste du 22/12 (la dernière valeur = le 21/12) */
const series = (o) => Object.assign({jours: ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21']}, o);
const codes = a => (a && a.signes || []).filter(s => !s.neutralise).map(s => s.code).sort().join(',');
module.exports = {F, FICHIERS, ok, bloc, fin, J, K, X, E, NORM, MAINT, LISTE, monde, vache, series, codes};
