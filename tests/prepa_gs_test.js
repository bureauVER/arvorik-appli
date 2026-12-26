/* La prépa par box (v0.6.8) : apps-script/Prepa.gs, le calcul de modules/prepa.js, le plan de la mélangeuse, jour 1 / jour 2, alertes. Vrais fichiers, faux Google,
   chiffres INVENTÉS. Usage : node tests/prepa_gs_test.js
   1. droits par appel direct ; 2. saisies, dates, ordre des gestes ; 3. 200 tirages comparés à un calcul écrit à part ;
   4. le plan : box 3 seul, avant toute autre source (demande le branchement dans mel_vlPrepa_ ; MELANGEUSE_GS=<fichier> pour l'essayer). */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), vm = require('vm'), F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', X = 'CLEXAVIER00000000001', C = 'CLECHAUFFEUR00000001', FICHIER_MEL = process.env.MELANGEUSE_GS || path.join(F.RACINE, 'apps-script/Melangeuse.gs');
const iso = k => { const d = new Date(); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

function monde(o = {}) {
  const g = F.creer(), G = g.G, V = vm.runInContext('Date', G);
  g.charger(['apps-script/Api.gs', 'apps-script/Stocks.gs', 'apps-script/Refus.gs', 'apps-script/Prepa.gs']);
  vm.runInContext(fs.readFileSync(FICHIER_MEL, 'utf8'), G, {filename: 'Melangeuse.gs'});
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'salarie', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}, [C]: {prenom: 'Tom', role: 'chauffeur', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa'}, {prenom: 'Xavier'}, {prenom: 'Tom', role: 'chauffeur'}]);
  g.regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
  g.regler('acces.semaine_test', 'non'); g.regler('equipe.responsables', 'Xavier');
  const fm = G.SpreadsheetApp.create('Feuille de test'), f = require('./alim_feuille_fictive')(); g.props.MEL_SHEET_ID = fm.getId();
  f.Prepa = [['RATION PREPA-VELAGE (fictive)'], ['Jours couverts', 2], ['Total vaches', o.feuille ?? 16]];
  Object.keys(f).forEach(n => { const sh = fm.insertSheet(n); f[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? new V(v.__d) : v))); });
  let i = 0; g.dire = (cle, action, d) => g.appel(cle, action, {_ecriture: true, _id: 'x' + (++i) + Math.random(), ...d});
  g.lignes = () => (g.feuilles.Prepa_box || {d: [[]]}).d.slice(1);
  return g;
}
const carte = (r, b) => r.cartes.find(c => c.box === b);

/* ---------- 1. droits ---------- */
let g = monde(), r = g.appel(L, 'prepa.box', {});
ok(r.ok && r.vide && carte(r, '3').vaches === null && carte(r, '2').ration === 'maguelo' && !('zeo' in carte(r, '2')) && r.cartes.length === 2 && !g.feuilles.Prepa_box, 'vide : un salarié lit les cartes, « à remplir », rien n\'est écrit');
for (const [n, c] of [['salarié', L], ['chauffeur', C]]) {
  ok(/Kevin et le responsable/.test(g.dire(c, 'prepa.box', {box: '3', vaches: 6}).erreur) && /Kevin et le responsable/.test(g.dire(c, 'prepa.box', {box: '2', vaches: 6}).erreur), n + ' : ne change pas le nombre');
  ok(/Seul Kevin/.test(g.dire(c, 'prepa.box', {box: '3', zeo: 2}).erreur), n + ' : ne change pas le ZeoBooster');
}
ok(!g.feuilles.Prepa_box, 'refusé : aucune ligne');
ok(/Dis d'abord/.test(g.dire(K, 'prepa.box', {box: '3', zeo: 1.5}).erreur), 'ZeoBooster avant le nombre de vaches : refusé (une ligne box 3 a toujours donné le nombre avant)');
r = g.dire(X, 'prepa.box', {box: '3', vaches: 6}); ok(r.ok && !r.vide && carte(r, '3').vaches === 6 && carte(r, '3').vuPar === 'Xavier' && carte(r, '3').vuLe === iso(0) && carte(r, '3').zeo.kg === 1.6, 'Xavier : 6 vaches au box 3, ZeoBooster à la dose de Kevin');
for (const d of [{zeo: 0}, {zeo: 1.6}, {revoir: iso(3)}, {vaches: 7, zeo: 1}, {vaches: 7, depuis: iso(0)}]) ok(/Seul Kevin/.test(g.dire(X, 'prepa.box', {box: '3', ...d}).erreur), 'Xavier ne change pas le ZeoBooster : ' + JSON.stringify(d));
ok(g.lignes().length === 1, 'une seule ligne écrite');
ok(/incomplète/.test(g.appel(K, 'prepa.box', {box: '3', vaches: 2}).erreur), 'sans _ecriture (ni verrou, ni anti-doublon) : refusé');

/* ---------- 2. saisies ---------- */
r = g.dire(X, 'prepa.box', {box: '2', vaches: '9'}); ok(carte(r, '2').vaches === 9 && carte(r, '3').vaches === 6, 'changer le box 2 ne change pas le box 3');
ok(/Pas de ZeoBooster au box 2/.test(g.dire(K, 'prepa.box', {box: '2', zeo: 1.6}).erreur), 'box 2 : pas de ZeoBooster, même pour Kevin');
r = g.dire(K, 'prepa.box', {box: '3', zeo: 0}); ok(carte(r, '3').zeo.kg === 0 && carte(r, '3').zeo.depuis === iso(0) && carte(r, '3').zeo.revoir === '' && carte(r, '3').vaches === 6, 'Kevin arrête le ZeoBooster ; le nombre de vaches reste');
r = g.dire(K, 'prepa.box', {box: '3', zeo: 0, depuis: iso(-3), revoir: iso(4)}); ok(carte(r, '3').zeo.depuis === iso(-3) && carte(r, '3').zeo.revoir === iso(4), 'arrêté depuis…, à revoir le…');
r = g.dire(X, 'prepa.box', {box: '3', vaches: 5}); ok(carte(r, '3').zeo.kg === 0 && carte(r, '3').zeo.revoir === iso(4), 'Xavier change le nombre : le ZeoBooster reste arrêté');
r = g.dire(K, 'prepa.box', {box: '3', zeo: '1,4'}); ok(carte(r, '3').zeo.kg === 1.4 && carte(r, '3').vaches === 5, 'virgule acceptée');
const avant = g.lignes().length;
for (const d of [{box: '4', vaches: 1}, {box: 'velage', vaches: 1}, {box: ['3'], vaches: 1}, {box: '3', vaches: -1}, {box: '3', vaches: 6.5}, {box: '3', vaches: 201}, {box: '3', vaches: 'six'}, {box: '3', vaches: '=6'}, {box: '3', vaches: [6]}, {box: '3'}, {box: '3', zeo: 16},
  {box: '3', zeo: -1}, {box: '3', zeo: 'oui'}, {box: '3', revoir: iso(4)}, {box: '3', zeo: 0, depuis: iso(1)}, {box: '3', zeo: 0, depuis: '2026-02-30'}, {box: '3', zeo: 0, depuis: iso(0), revoir: iso(-1)}, {box: '3', zeo: 1.6, revoir: iso(4)}, {box: 'constructor', vaches: 1}])
  ok(g.dire(K, 'prepa.box', d).ok === false, 'refusé : ' + JSON.stringify(d));
ok(g.lignes().length === avant, 'refusé : rien d\'écrit');
{ const t = Date.now(), id = 'meme'; g.appel(X, 'prepa.box', {_ecriture: true, _id: id, box: '3', vaches: 8, _cree: t, _envoi: t}); g.appel(X, 'prepa.box', {_ecriture: true, _id: id, box: '3', vaches: 8, _cree: t, _envoi: t}); ok(g.lignes().length === avant + 1, 'même envoi reçu deux fois : une seule ligne');
  r = g.dire(K, 'prepa.box', {box: '3', vaches: 3, _cree: t - 26 * 36e5, _envoi: t}); ok(carte(r, '3').vaches === 8 && g.lignes().length === avant + 2, 'comptage d\'hier resté sans réseau : écrit, mais il ne passe pas devant celui d\'aujourd\'hui');
  r = g.dire(K, 'prepa.box', {box: '3', vaches: 4, _cree: t + 9 * 864e5, _envoi: t}); ok(carte(r, '3').vaches === 4 && carte(r, '3').vuLe === iso(0), 'téléphone mal réglé : heure du serveur'); }
g.feuilles.Prepa_box.d.push([new Date(), new Date(Date.now() + 1000), 'main', 3, 'plein', '', '', '']); ok(carte(g.appel(K, 'prepa.box', {}), '3').vaches === 4, 'case illisible dans la feuille : le dernier vrai nombre reste');
g.feuilles.Prepa_box.d[0][3] = 'boite'; ok(/en-têtes/.test(g.dire(K, 'prepa.box', {box: '3', vaches: 2}).erreur), 'en-têtes changés : rien n\'est écrit');

/* dernière prépa, sac, export Horizon */
g = monde(); g.executer('ongletApi_(MEL_CONSO, MEL_ENT_CONSO)');
const conso = (d, lot, kg, j, n) => { const e = g.feuilles.Consommations_jour.d[0], l = e.map(() => ''); Object.entries({date: d, code_lot: lot, kg_brut_charge: kg, jours_couverts: j, animaux: n}).forEach(([k, v]) => { l[e.indexOf(k)] = v; }); g.feuilles.Consommations_jour.d.push(l); };
conso(iso(-4), 'PREPA', 500, 2, 9); conso(iso(-1), 'PREPA', 200, 2, 7); conso(iso(-1), 'PREPA', 101.4, 2, 7); conso(iso(0), 'VL_BREHAND', 9000, 1, 100);
r = g.appel(C, 'prepa.box', {}); ok(JSON.stringify(r.derniere) === JSON.stringify({date: iso(-1), jours: 2, kg: 301, vaches: 7, jusqua: iso(1)}) && r.sacZeoKg === null, 'dernière prépa : date, vaches, durée, fin ; poids du sac inconnu = null');
g.executer('STOCKS_DEFAUTS.silos.filter(function (s) { return s.codes[0] === "A123"; })[0].poids_sac_kg = 40'); ok(g.appel(C, 'prepa.box', {}).sacZeoKg === 40, 'poids du sac rempli dans les stocks : repris');
g.executer(`stocksEffectifsHorizon_ = function () { return {date: "${iso(-1)}", valeurs: {"Ferme – Box vêlage": 2, "Ferme – Box 3": 7, "Prépa vêlage": 99}}; }`); r = g.appel(C, 'prepa.box', {});
ok(carte(r, 'velage').vaches === 2 && carte(r, '3').horizon.vaches === 7 && carte(r, '3').vaches === null && r.vide, 'Horizon : le box vêlage a sa carte ; le box 3 est montré, jamais compté tout seul');
g.executer(`stocksEffectifsHorizon_ = function () { return {date: "${iso(-9)}", valeurs: {"Ferme – Box vêlage": 2}}; }`); ok(!carte(g.appel(C, 'prepa.box', {}), 'velage'), 'export de plus de 3 jours : pas de carte');

/* ---------- 3. 200 tirages : calcul écrit à part, en kilos par jour, sans regarder le code ---------- */
const c = {localStorage: {getItem: () => null, setItem() {}}, document: {}, console}; c.window = c; vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(F.RACINE, 'modules/prepa.js'), 'utf8'), c, {filename: 'prepa.js'}); const T = c.ARVORIK.prepaBox._test;
const branche = /prepa_pourPlan_/.test(fs.readFileSync(FICHIER_MEL, 'utf8'));
let graine = 68; const hasard = (a, b) => { graine = (graine * 1103515245 + 12345) % 2147483648; return a + (b - a) * graine / 2147483648; };
g = monde(); g.dire(K, 'prepa.box', {box: '3', vaches: 1});
let tel = 0, srv = 0, plan = 0; const vus = new Set();
for (let i = 0; i < 200; i++) {
  const N = i % 21, ms = hasard(30, 45), p1 = hasard(5, 30), base = [{kgBrut: p1, ms}, {kgBrut: 50 - p1, ms}]; vus.add(N);
  const parJour = {vl: N * 10 / (ms / 100), paille: N * 2, zeo: N * 1.6}, att = {vl: Math.round(parJour.vl * 2), paille: parJour.paille * 2, zeo: Math.round(parJour.zeo * 2 * 10) / 10};
  const k = T.calculer(N, T.msRation(base), 1.6); if (k.vl !== att.vl || k.paille !== att.paille || k.zeo !== att.zeo) tel++;
  g.feuilles.Prepa_box.d.push([new Date(), new Date(Date.now() + 1000), 'Kevin', '3', N, '', '', '']);
  const s = g.executer('prepa_pourPlan_()'); if (s.vaches !== N || s.paille !== att.paille || s.zeo !== att.zeo || s.kgMs !== 10 || s.jours !== 2 || s.manque || s.vieux) srv++;
  if (branche) { const p = g.executer('mel_vlPrepa_')({prepa: {vaches: 16}}, 'Europe/Paris', iso(0), base); if (p.kg !== att.vl || p.vaches !== N || p.box !== 3) plan++; }
}
ok(vus.size === 21 && tel === 0, `200 tirages (0 à 20 vaches, MS de 30 à 45 %) : téléphone, ${tel} écart`); ok(srv === 0, `200 tirages : serveur, ${srv} écart`);
ok(T.msRation([]) === null && T.msRation([{kgBrut: 10, ms: 0}]) === null && T.msRation([{kgBrut: 10, ms: 40}, {kgBrut: 1, ms: ''}]) === null && T.calculer(6, null, 1.6).vl === null && T.calculer(6, null, 1.6).paille === 24, 'matière sèche inconnue : pas de kilos de ration, pas de chiffre deviné');
ok(JSON.stringify(T.REGLES) === JSON.stringify(g.executer('PREPA_REGLES')), 'mêmes règles sur le téléphone et le serveur');

/* ---------- 4. le plan de la mélangeuse ---------- */
if (!branche) console.log('PAS FAIT : 4. le plan (branchement pas encore dans Melangeuse.gs)');
else {
  ok(plan === 0, `200 tirages : mel_vlPrepa_, ${plan} écart`);
  g = monde(); const P = () => g.appel(K, 'melangeuse.plan', {}).vl, v0 = P(), T0 = g.appel(C, 'melangeuse.plan', {}).tournees.filter(x => x.calcul === 'appli');
  ok(v0.prepa.box === 3 && v0.prepa.manque && v0.prepa.vaches === 0 && v0.prepa.kg === 0 && v0.prepaJour === 0 && v0.semaine.every(j => j.prepaKg === 0), 'vide : rien de deviné, 0 kg gardé (la feuille dit 16, box 2 compris : pas pris)');
  ok(T0.length > 0 && T0.every(x => !x.autreLot && !x.lots.includes('PREPA') && x.etapesFin.join(' | ') === 'Distribuer aux VL | Box 3 : nombre de vaches pas rempli. Appelle Kevin.') && v0.avertissements.some(t => /nombre de vaches pas rempli/.test(t)), 'vide : le chauffeur le lit avant de charger et à la distribution');
  g.dire(X, 'prepa.box', {box: '2', vaches: 9}); ok(JSON.stringify(P().prepa) === JSON.stringify(v0.prepa), 'box 2 seulement : rien ne change');
  g.regler('melangeuse.prepa_vaches', '12'); g.regler('melangeuse.prepa_jours', '1'); g.regler('melangeuse.prepa_kg_ms_vache', '14');
  g.dire(L, 'melangeuse.vljour', {prepaVaches: 16}); { const v = P(); ok(v.prepa.vaches === 0 && v.avertissements.some(t => /Le nombre 16.*n'est pas pris/.test(t)), 'vide : le 16 de la page « Avant », des réglages ou de la feuille n\'est pas pris, et c\'est dit'); }
  g.dire(X, 'prepa.box', {box: '3', vaches: 6}); const v1 = P(), ms = v1.base.reduce((a, x) => a + x.kgBrut * x.ms / 100, 0) / v1.base.reduce((a, x) => a + x.kgBrut, 0);
  ok(v1.prepa.vaches === 6 && v1.prepa.jours === 2 && v1.prepa.kg === Math.round(6 * 10 / ms * 2) && v1.prepaJour === v1.prepa.kg, `box 3 = 6 : ${v1.prepa.kg} kg pour 2 jours (avant : ${v0.prepa.kg}), devant les réglages, la feuille et la page « Avant »`);
  ok(v1.avertissements.some(t => /16.*n'est pas pris/.test(t)), 'le 16 de la page « Avant » n\'est pas pris, et c\'est dit');
  const t = g.appel(K, 'melangeuse.plan', {}).tournees.find(x => x.autreLot); ok(t.autreLot.kg === v1.prepa.kg && t.animauxLots.PREPA === 6 && t.etapesFin.join(' | ') === `Garder ${v1.prepa.kg} kg pour la prépa vêlage | Distribuer le reste aux VL | Ajouter 24 kg de paille et 19,2 kg de ZeoBooster | Mélanger, puis distribuer au box 3`, 'étapes du chauffeur : ' + t.etapesFin.join(' | '));
  ok(v1.semaine.every(j => j.mels.every(m => m <= 10000)), 'jamais plus de 10 000 kg par mélangeuse');
  g.dire(K, 'prepa.box', {box: '3', zeo: 0}); ok(/24 kg de paille \(pas de ZeoBooster\)/.test(P().prepa.etapes[0]) && P().prepa.kg === v1.prepa.kg, 'ZeoBooster arrêté : dit au chauffeur, la ration ne change pas');
  g.dire(K, 'prepa.box', {box: '3', vaches: 0}); const vz = P(); ok(vz.prepa.vaches === 0 && vz.prepa.kg === 0 && vz.prepaJour === 0, 'box 3 vide (0 vache) : pas de prépa, le box 2 ne revient pas');

  /* ---------- 5. jour 1, jour 2, nombre qui date, matière sèche inconnue ; Kevin prévenu ---------- */
  const compte = (n, k) => g.feuilles.Prepa_box.d.push([new Date(), new Date(Date.now() + k * 864e5), 'Xavier', '3', n, '', '', '']);
  const donnee = k => { g.feuilles.Consommations_jour.d.splice(1); const e = g.feuilles.Consommations_jour.d[0], l = e.map(() => ''); Object.entries({date: iso(k), code_lot: 'PREPA', kg_brut_charge: 600, jours_couverts: 2, animaux: 14}).forEach(([a, b]) => { l[e.indexOf(a)] = b; }); g.feuilles.Consommations_jour.d.push(l); };
  const neuf = () => { g = monde(); g.executer('ongletApi_(MEL_CONSO, MEL_ENT_CONSO); ongletApi_(PREPA_ONGLET, PREPA_ENTETES)'); };
  const vl = () => { const x = g.appel(C, 'melangeuse.plan', {}); return {v: x.vl, t: x.tournees.filter(y => y.calcul === 'appli' && !y.faitAilleurs)}; };
  const jj = k => iso(k).slice(8, 10) + '/' + iso(k).slice(5, 7), aKevin = () => ((g.feuilles.Messages || {d: []}).d).filter(l => l.some(x => /Box 3 :/.test(String(x)))).length;
  neuf(); compte(14, 0); let x = vl(), pr = x.v.prepa;
  ok(pr.aFaire && pr.jour === 0 && pr.note === '' && pr.alerte === '' && x.t.filter(y => y.autreLot).length === 1 && /Ajouter 56 kg de paille et 44,8 kg de ZeoBooster/.test(x.t[0].etapesFin[2]), 'jour 1, avant : garder, puis 56 kg de paille et 44,8 kg de ZeoBooster pour 14 vaches');
  ok(x.v.semaine.map(j => j.prepaKg > 0 ? 1 : 0).slice(0, 6).join('') === '101010', 'semaine : une part tous les 2 jours, jamais deux jours de suite');
  donnee(0); x = vl(); ok(x.v.prepa.jour === 1 && x.v.prepaJour === 0 && x.t.every(y => !y.autreLot && y.etapesFin[1] === `Box 3 : rien à garder, la prépa d'aujourd'hui est faite. Prochaine le ${jj(2)}.`), 'jour 1, après : faite, prochaine dans 2 jours');
  donnee(-1); x = vl(); ok(x.v.prepa.jour === 2 && x.v.prepaJour === 0 && x.t.length > 0 && x.t.every(y => !y.autreLot && y.etapesFin.join(' | ') === `Distribuer aux VL | Box 3 : rien à garder, jour 2 sur 2 de la prépa du ${jj(-1)}. Prochaine le ${jj(1)}.`), 'jour 2 : rien à garder, rien à ajouter, et c\'est dit');
  donnee(-2); x = vl(); ok(x.v.prepa.aFaire && x.v.prepaJour === x.v.prepa.kg && x.v.prepa.kg > 0, 'jour 3 : une nouvelle prépa est à faire');
  ok(aKevin() === 0, 'nombre compté aujourd\'hui : aucun message');
  neuf(); compte(14, -1); x = vl(); ok(!x.v.prepa.vieux && !x.v.prepa.alerte, 'compté hier : pas d\'alerte');
  neuf(); compte(14, -5); donnee(-1); x = vl(); ok(x.v.prepa.vieux && !x.v.prepa.alerte && aKevin() === 0, 'compté il y a 5 jours, mais jour 2 : on attend la prochaine prépa pour le dire');
  donnee(-2); x = vl(); ok(x.v.prepa.vaches === 14 && x.v.prepa.kg > 0 && x.v.prepa.alerte === 'Box 3 : 14 vaches, compté il y a 5 jours. Recompte avant de charger.' && x.v.avertissements.includes(x.v.prepa.alerte), 'compté il y a 5 jours, prépa à faire : le dernier nombre compte, et c\'est dit');
  vl(); g.appel(K, 'melangeuse.plan', {}); ok(aKevin() === 1, 'Kevin prévenu une seule fois, même après 3 lectures du plan');
  neuf(); compte(0, -5); x = vl(); ok(x.v.prepa.alerte && aKevin() === 0, 'box vide depuis 5 jours : dit sur le plan, pas de message chaque jour');
  neuf(); vl(); vl(); ok(aKevin() === 1, 'nombre pas rempli : Kevin prévenu une fois');
  { const l = g.feuilles.Alertes.d, k = l[0].indexOf('Statut'); l.slice(1).forEach(y => { y[k] = 'vue'; }); Object.keys(g.cache || {}).forEach(c => delete g.cache[c]); vl(); ok(aKevin() === 1, 'alerte lue par Kevin : pas renvoyée le même jour'); }
  g.dire(K, 'prepa.box', {box: '3', vaches: 14}); x = vl(); ok(x.v.prepa.vaches === 14 && !x.v.prepa.alerte && x.v.prepaJour > 0, 'Kevin remplit : la part revient, l\'alerte part');
  { const b = [{aliment: 'Maïs inventé', kgBrut: 40, ms: 36}, {aliment: 'Foin inventé', kgBrut: 5, ms: ''}], p = g.executer('mel_vlPrepa_')({prepa: {}}, 'Europe/Paris', iso(0), b);
    ok(p.kg === 0 && /matière sèche pas connue \(Foin inventé\)/.test(p.alerte) && p.paille === 56, 'une matière sèche manque : ration à garder pas calculée (pas 40 % par défaut), dit'); }

  /* ---------- 5 bis. la mélangeuse préparée par Kevin (Commande.gs), puis le box 3 recompté ---------- */
  if (!fs.existsSync(path.join(F.RACINE, 'apps-script/Commande.gs')) || process.env.MELANGEUSE_GS) console.log('PAS FAIT : 5 bis (pas de Commande.gs)');
  else {
    g = monde(); g.charger(['apps-script/Commande.gs']); g.dire(X, 'prepa.box', {box: '3', vaches: 6});
    const p6 = g.appel(K, 'melangeuse.plan', {}), l = p6.tournees.find(y => y.autreLot).lignes.map(y => ({cle: y.cle, code: y.code, aliment: y.aliment, kg: Math.round(y.cible), ms: y.ms})), part = p6.vl.prepaJour;
    const e = g.dire(K, 'melangeuse.commander', {id: 'CMDPREPA01', date: p6.date, depart: 'plein', lignes: l, total: l.reduce((a, y) => a + y.kg, 0), prepaKg: part}), dit = () => g.appel(K, 'melangeuse.plan', {}).vl.avertissements.filter(t => /Kevin doit la refaire/.test(t));
    ok(e.ok && dit().length === 0, 'mélangeuse préparée pour 6 vaches : rien à dire' + (e.ok ? '' : ' ' + e.erreur));
    g.dire(X, 'prepa.box', {box: '3', vaches: 9}); const n = g.appel(K, 'melangeuse.plan', {}).vl.prepa.kg; ok(n > part && dit()[0] === `Prépa vêlage : la mélangeuse préparée par Kevin garde ${part} kg pour le box 3, il en faut maintenant ${n} kg. Kevin doit la refaire.`, 'box 3 recompté à 9 : l\'appli dit de refaire la mélangeuse préparée');
  }

  /* ---------- 6. la vraie ration du 22/12, 14 vaches (fichier HORS dépôt : ARVORIK_RATION_REF ; clé ms_2312 = matières sèches de la mélangeuse du 22/12) ---------- */
  if (!process.env.ARVORIK_RATION_REF) console.log('SAUTÉ : 6. vraie ration (donner ARVORIK_RATION_REF, hors dépôt)');
  else {
    neuf(); compte(14, 0);
    const R = JSON.parse(fs.readFileSync(process.env.ARVORIK_RATION_REF, 'utf8')), L6 = R.lignes.map(([cle, nom, ms, kgMS]) => ({cle, aliment: nom, ms: R.ms_2312[cle] || ms, kgMS}));
    /* 2e calcul, aliment par aliment : 14 vaches × 10 kg × 2 jours = 280 kg de MS, partagés comme dans la ration, chacun divisé par sa matière sèche */
    const totMS = L6.reduce((a, l) => a + l.kgMS, 0), att = L6.reduce((a, l) => a + 280 * l.kgMS / totMS / (l.ms / 100), 0), base = L6.map(l => ({aliment: l.aliment, ms: l.ms, kgBrut: l.kgMS * 100 / l.ms}));
    const p = g.executer('mel_vlPrepa_')({prepa: {}}, 'Europe/Paris', iso(0), base), k = T.calculer(14, T.msRation(base), 1.6);
    ok(p.vaches === 14 && Math.abs(p.kg - att) <= 0.5 && k.vl === p.kg && p.paille === 14 * 2 * 2 && p.zeo === Math.round(14 * 16 * 2) / 10 && k.paille === p.paille && k.zeo === p.zeo, `14 vaches, 2 jours : ${p.kg} kg de ration (2e calcul : ${att.toFixed(1)}), ${p.paille} de paille, ${p.zeo} de ZeoBooster`);
  }
}
console.log(`prepa_gs_test : ${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
