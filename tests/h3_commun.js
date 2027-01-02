/* Outils des essais H-3 (ATTENDRE et suivi par Horizon). Données INVENTÉES (vaches 98xx, veaux 991xx). */
'use strict';
const C = require('./sante2_commun');
const EXTRA = ['Pharmacie', 'SanteAttente', 'SanteSuivi'].map(f => 'apps-script/' + f + '.gs');

/* un monde santé 2 + les deux fichiers neufs ; paquet C-03 inventé (doses 111 et 222 mL, fausses exprès) */
function monde(maintenant) {
  const g = C.monde(maintenant);
  g.charger(EXTRA);
  g.executer('sante6PaquetPrepare_ = function () { return {cartes: {"C-03": {lignes: [{produit: "P-900", produit_nom: "Propylene essai", dose_fixe: 111, unite: "mL"}, {produit: "P-900", produit_nom: "Propylene essai", dose_fixe: 222, unite: "mL"}]}}}; };');
  const heure = g.heure;
  g.heure = h => { heure(h); for (const k of Object.keys(g.cache)) if (/^sante/.test(k)) delete g.cache[k]; };
  g.frais = () => { for (const k of Object.keys(g.cache)) if (/^sante/.test(k)) delete g.cache[k]; };
  return g;
}
const QN = (c = {}, al = {}) => Object.fromEntries(['AVG', 'AVD', 'ARG', 'ARD'].map(k => [k, {conductivite: c[k] === undefined ? 70 : c[k], conductivite_normale: 70, alerte: !!al[k]}]));
/* une vache soignée d'une mammite le 19/12, tout revenu sauf ce que dit o */
function soignee(numero, o = {}) {
  const v = C.vache(numero, Object.assign({q: QN(o.cond, o.al), traitement: {maladie: 'Mammite', debut: '2026-12-19', quartiers: ['AVD']}}, o));
  v.categorie = o.categorie || 'vache en lactation';
  v.niveau_attention = o.niveau || 0;   // 0 : plus dans les Attentions Santé
  if (o.traitement === null) delete v.traitement;
  return v;
}
/* la liste du PC : vaches à voir et vaches suivies */
function liste(g, vaches, suivi, o = {}) { g.liste(vaches || [], Object.assign({suivi: suivi || []}, o)); g.frais(); }
const pour = g => { g.frais(); return C.J(g.G.santeSuiviPour_(null)); };
const etat = (g, numero) => { const r = pour(g); return [].concat(r.suivies, r.a_revoir, r.degradees).find(x => x.animal === numero) || null; };
const veille = (g, s) => { g.frais(); return C.J(g.G.santeSuiviVeille_(s || {})); };
const lignes = (g, onglet) => g.feuilles[onglet] ? g.feuilles[onglet].d.slice(1) : [];
const journal = (g, animal) => lignes(g, 'Sante_suivi').filter(r => String(r[0]).startsWith('sv_') && (!animal || String(r[2]).replace("'", '') === animal));
module.exports = Object.assign({}, C, {monde, QN, soignee, liste, pour, etat, veille, lignes, journal});
