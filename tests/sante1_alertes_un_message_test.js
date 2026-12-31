/* Santé 1, E4 – décision de Kevin du 26/12 : UN message URGENT par relevé, avec la liste des vaches. Aucune alerte nouvelle n'est tue.
   Même décor que sante1_alertes_troupeau_test.js (lignes INVENTÉES, horloge et services Google imités, aucun message réel).
   Usage : node tests/sante1_alertes_un_message_test.js */
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module');
const autre = path.join(__dirname, 'sante1_alertes_troupeau_test.js');
let src = fs.readFileSync(autre, 'utf8'); src = src.slice(0, src.indexOf('/* ---------- 1. le cas réel'));
const mod = new Module(autre); mod.filename = autre; mod.paths = module.paths;
mod._compile(src + '\nmodule.exports = {serveur, heure, robots, onglet, mois, PAQUET};', autre);
const {serveur, heure, robots, onglet, mois, PAQUET} = mod.exports;
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const paquet = n => { const P = JSON.parse(JSON.stringify(PAQUET)); P.declencheurs = [];
  const K = ['fievres_lait_pct', 'non_delivrances_pct', 'metrites_pct', 'cetoses_pct', 'caillettes_pct'];
  for (let i = 0; i < n; i++) P.declencheurs.push(Object.assign(mois('T-4a/D' + (i + 1), K[i % 5]), {titre: 'FAUX taux ' + (i + 1), rouge: 10, orange: null}));
  P.declencheurs.push(Object.assign(mois('T-7.1/D2', 'mammites'), {titre: 'FAUX mammites', mesure: 'mammites_cliniques', fenetre_j: 7, orange: null, rouge: 3, unite: ''}));
  P.declencheurs.push(Object.assign(mois('T-9a/D5', 'malades'), {titre: 'FAUX malades', mesure: 'animaux_malades', fenetre_j: 7, orange: null, rouge: 3, unite: ''}));
  P.declencheurs.forEach(d => { P.arbres[d.fiche] = P.arbres[d.fiche] || {id: d.fiche, type: 'T', titre: 'FAUX', cases: {}}; }); return P; };
const cas = l => 'H_TEST = ' + JSON.stringify(l.map(n => ({animal: String(n), date: '2026-12-22', maladie: 'Mammite'})));
const suite = (a, n) => Array.from({length: n}, (_, i) => a + i);
const pour = g => onglet(g, 'Messages').filter(m => /^URGENT/.test(m[4]) && /kevin/i.test(m[3])).map(m => m[4]);
const releve = (g, h) => { heure(g, 22, h); g.executer('sante6TroupeauVeille_(null)'); return pour(g); };
const depart = (n, vaches) => { const g = serveur(paquet(n)); heure(g, 22, '05:40'); robots(g, 22); g.executer(cas(vaches)); return g; };

{
  const g = depart(5, [8801, 8802, 8803]), m = releve(g, '05:40'), rouges = onglet(g, 'Sante6_troupeau').filter(l => l[6] === 'rouge');
  ok(rouges.length >= 6, `PREALABLE : ${rouges.length} alertes rouges au même relevé`);
  ok(m.length === 1, `un seul message URGENT par personne pour le relevé (${m.length})`);
  ok([1, 2, 3, 4, 5].every(i => m[0].includes('FAUX taux ' + i)) && /FAUX mammites/.test(m[0]) && m[0].includes(rouges.length + ' alertes'), 'le message cite chaque alerte et leur nombre');
  ok(['8801', '8802', '8803'].every(n => m[0].includes(n)), 'et chaque vache');
  ok(onglet(g, 'Messages').filter(x => /^URGENT/.test(x[4])).every(x => x[5] === 'troupeau'), 'le message ouvre « Santé du troupeau »');
  ok(releve(g, '10:00').length === 1, 'relevé suivant, rien de nouveau : aucun message');
  g.executer(cas([8801, 8802, 8803, 8804])); const m2 = releve(g, '13:00');
  ok(m2.length === 2 && /du nouveau : 8804/.test(m2[1]) && !/FAUX taux/.test(m2[1]), 'une vache de plus à 13 h : un message, avec elle, sans redire les taux');
}
{
  const V = suite(8801, 40), g = depart(5, V.slice(0, 30)); releve(g, '05:40'); g.executer(cas(V)); const m = releve(g, '13:00')[1] || '';
  ok(V.every(n => m.includes(String(n))) && !/autres/.test(m) && m.length <= 999, `10 vaches de plus sur 40 : les 40 sont citées, texte pas coupé (${m.length} signes)`);
}
{
  const l = suite(1, 25).map(i => ({titre: 'FAUX titre assez long pour ne pas tenir n° ' + i + '.', fiche: 'T-4a', detail: 'x'.repeat(200), qui: i % 2 ? suite(8800, 12).map(String) : [], neuf: ''}));
  const g = serveur(), r = n => JSON.parse(g.executer('JSON.stringify(s6tTextesUrgent_(' + JSON.stringify(l.slice(0, n)) + '))')), t = r(25), tout = t.map(x => x.texte).join(' ');
  ok(l.every(a => tout.includes(a.titre)) && t.reduce((n, x) => n + x.alertes.length, 0) === 25 && t.every(x => x.texte.length <= 980), `25 alertes d'un coup (jamais vu) : ${t.length} messages, aucun titre tu, aucun texte coupé`);
  ok([1, 2, 5, 7].every(n => r(n).length === 1), 'jusqu\'à 7 alertes à titre long : un seul message');
}
/* réserve B : Kevin veut la liste complète, jamais « +n autres » quand le message peut la porter ; l'écran donne tous les numéros */
[6, 12, 25].forEach(n => {
  const V = suite(8801, n), g = depart(5, V), m = releve(g, '05:40'), a = onglet(g, 'Alertes').slice(-1)[0];
  ok(m.length === 1 && V.every(v => m[0].includes(String(v))) && !/autres|…/.test(m[0]) && a && m[0] === 'URGENT : ' + a[4], `${n} cas au même relevé : un message, toutes les vaches, pas coupé (${m[0].length} signes)`);
  const e = JSON.parse(g.executer('JSON.stringify(mod_troupeau_etat_({prenom: "Kevin", role: "kevin"}, {}).alertes)')).filter(x => (x.qui || []).length);
  ok(e.length > 0 && e.every(x => V.every(v => x.detail.includes(String(v)))), `${n} cas : l'écran « Santé du troupeau » écrit tous les numéros`);
});
{
  const g = depart(5, [8801, 8802, 8803]); g.executer('var VRAIE_ALERTE = alerteApi_; alerteApi_ = function () { throw new Error("panne inventée"); };');
  const a = releve(g, '05:40').length; g.executer('alerteApi_ = VRAIE_ALERTE; ' + cas([8801, 8802, 8803]) + '; PropertiesService.getScriptProperties().setProperty("S6T_SIGNATURE", "");');
  const m = releve(g, '10:00');
  ok(a === 0 && m.length === 1 && [1, 2, 3, 4, 5].every(i => m[0].includes('FAUX taux ' + i)), 'envoi en panne : tout est redit au relevé suivant');
}
console.log(`sante1_alertes_un_message_test : ${nOk} OK, ${nKo} ECHEC`);
process.exit(nKo ? 1 : 0);
