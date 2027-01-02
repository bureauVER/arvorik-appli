/* v0.7.3 – corrections F1 après la relecture R1 (Melangeuse.gs, Commande.gs). Ferme et chiffres INVENTÉS.
   Usage : node tests/corrections_073_1_gs_test.js   (PARTIE=n pour une seule partie) */
'use strict';
const vm = require('vm'), cp = require('child_process'), path = require('path'), fs = require('fs');
const M = require('./serveur_073_monde');
const {monde, K, L, h, a, iso, LG, tot, mel, commander, vls, kg, total, peser, finir} = M;
const {performance} = require('perf_hooks');
let nOk = 0, nKo = 0;
const ok = (c, m, recu) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && recu !== undefined ? ' · reçu : ' + JSON.stringify(recu).slice(0, 400) : '')); };
const egal = (x, y, m) => ok(JSON.stringify(x) === JSON.stringify(y), m, {recu: x, attendu: y});
const partie = (n, titre, f) => { if (process.env.PARTIE && Number(process.env.PARTIE) !== n) return; console.log('--- ' + n + '. ' + titre); try { f(); } catch (e) { ok(false, 'partie ' + n + ' arrêtée : ' + String(e.stack || e).slice(0, 600)); } };
const C1 = LG(70, 2160, 826, 216, 19.1), C2 = LG(60, 1900, 700, 190, 17), C3 = LG(40, 1200, 450, 120, 11);
const att = l => Object.fromEntries(l.map(x => [x.code, x.kg])), trie = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
const GROS = LG(80, 2300, 860, 240, 20);   // 3 500 kg
const chrono = g => { g.G.mel_chrono_ = () => performance.now(); };   // la vraie horloge pour la limite de temps (celle du test est figée)
const mesure = f => { const t = performance.now(); f(); return (performance.now() - t) / 1000; };
const vue = g => vls(g.plan()).map(t => [t.id, t.faitAilleurs ? 'faite' : t.commande ? t.commande.id : 'auto', t.faitAilleurs ? 0 : total(t)]);

partie(1, 'B1 : cas lourds de R1 et T2a sous 3 s', () => {
  /* R1 : 150 vaches, 3 × 3 500 kg posés, VL 1 finie */
  let g = monde(); chrono(g); g.fait(K, 'melangeuse.vljour', {id: 'VACHES150', vaches: 150});
  ok(commander(g, [mel('A', 1, GROS), mel('B', 2, GROS), mel('C', 3, GROS)]).ok, '3 × 3 500 kg posés');
  a('2027-01-05', '08:00'); let [v1] = vls(g.plan()); peser(g, 'M1', v1);
  a('2027-01-05', '08:30');
  let s = mesure(() => finir(g, 'M1', v1)); ok(s < 3, '« fin » sous 3 s : ' + s.toFixed(1) + ' s');
  a('2027-01-05', '08:32'); let p; s = mesure(() => { p = g.plan(); }); ok(s < 3, 'plan sous 3 s : ' + s.toFixed(1) + ' s');
  egal(vls(p).map(t => [!!t.faitAilleurs, t.faitAilleurs ? 0 : total(t)]), [[true, 0], [false, 3500], [false, 3500]], 'limite de temps : les kilos des commandes ne bougent pas');
  const t1 = g.plan(L), t2 = g.plan(K); egal(JSON.stringify(t1.vl.semaine), JSON.stringify(t2.vl.semaine), 'deux téléphones : même semaine');
  /* le cas le plus lourd trouvé ici (3,8 s avant) : peu de vaches, 3 grosses commandes */
  g = monde(); chrono(g); g.fait(K, 'melangeuse.vljour', {id: 'VACHES060', vaches: 60});
  const LOURD = LG(200, 5750, 2150, 600, 50);
  commander(g, [mel('A', 1, LOURD), mel('B', 2, LOURD), mel('C', 3, LOURD)]);
  a('2027-01-05', '08:00'); [v1] = vls(g.plan()); peser(g, 'M1', v1);
  a('2027-01-05', '08:30'); s = mesure(() => finir(g, 'M1', v1)); ok(s < 3, '60 vaches, 3 × 8 750 kg : « fin » sous 3 s : ' + s.toFixed(1) + ' s');
  /* la limite atteinte tout de suite (horloge qui court) : les kilos des commandes ne changent pas */
  g = monde(); let faux = 0; g.G.mel_chrono_ = () => (faux += 500);
  commander(g, [mel('A', 1, GROS), mel('B', 2, C2)]); p = g.plan();
  egal([p.vl.erreur || '', vls(p).map(total)], ['', [tot(GROS), tot(C2)]], 'limite atteinte : plan rendu, kilos de Kevin au kilo');
  /* VL 1 refaite pendant son chargement */
  g = monde(); chrono(g); g.fait(K, 'melangeuse.vljour', {id: 'VACHES150', vaches: 150});
  commander(g, [mel('A', 1, GROS), mel('B', 2, GROS), mel('C', 3, GROS)]);
  a('2027-01-05', '08:00'); [v1] = vls(g.plan()); peser(g, 'M1', v1, 1);
  commander(g, [mel('A2', 1, GROS)]); peser(g, 'M1', v1);
  a('2027-01-05', '08:30'); s = mesure(() => finir(g, 'M1', v1)); ok(s < 3, 'refaite pendant le chargement : « fin » sous 3 s : ' + s.toFixed(1) + ' s');
  a('2027-01-05', '08:32'); s = mesure(() => g.plan()); ok(s < 3, 'plan sous 3 s : ' + s.toFixed(1) + ' s');
  /* T2a : VL 1 + VL 2, 1 photo, VL 1 refaite, « Terminé » */
  g = monde(); chrono(g); commander(g, [mel('A', 1, C1), mel('B', 2, C2)]);
  a('2027-01-05', '08:00'); [v1] = vls(g.plan()); peser(g, 'M1', v1, 1); commander(g, [mel('A2', 1, C1)]); peser(g, 'M1', v1);
  a('2027-01-05', '08:30'); s = mesure(() => finir(g, 'M1', v1)); ok(s < 3, 'T2a : « fin » sous 3 s : ' + s.toFixed(1) + ' s');
});

partie(2, 'B1 : 300 tirages faciles, mêmes réponses qu\'avant', () => {
  const charger = src => { const c = {console}; vm.createContext(c); vm.runInContext(src, c); return c; };
  const avant = charger(cp.execFileSync('git', ['show', '9ff6d2f:apps-script/Melangeuse.gs'], {cwd: M.F.RACINE, encoding: 'utf8'}));
  const neuf = charger(fs.readFileSync(path.join(M.F.RACINE, 'apps-script/Melangeuse.gs'), 'utf8'));
  neuf.mel_chrono_ = () => performance.now();
  let s = 20270102; const alea = () => (s = (s * 48271) % 2147483647) / 2147483647, entre = (x, y) => Math.round(x + alea() * (y - x));
  const diff = []; let lent = 0, impose = 0;
  let faciles = 0, n = 0;
  for (; faciles < 300 && n < 600; n++) {
    const C = entre(150, 340), jours = [];
    for (let d = 0; d < 6; d++) {
      const j = {date: '2027-01-' + String(5 + d).padStart(2, '0'), premix: d === 1 || d === 3 || d === 5, maxMel: 2, heures1: [570, 630, 690], heures2: [570, 630], heuresExc: [510], prepaKg: alea() < 0.4 ? entre(100, 600) : 0};
      if (d < 2 && alea() < 0.35) { j.kgFixes = [entre(2500, 7000)]; j.forceNb = 1; j.trouOk = true; impose++; }
      jours.push(j);
    }
    const o = {t0: entre(360, 500), stock0: entre(4, 12) * C, C, cap: 10000, capMax: 10500, compte: 5, jours, resteMaxH: 14, marge: 0.03};
    const t = performance.now(), x = JSON.stringify(neuf.mel_planifier_(Object.assign({budgetMs: 1700}, o))); const ms = performance.now() - t;
    if (ms > 1000) { lent++; continue; }   // pas « facile »
    faciles++;
    if (x !== JSON.stringify(avant.mel_planifier_(o))) diff.push(n);
  }
  egal(diff.slice(0, 5), [], faciles + ' tirages faciles (' + impose + ' jours aux kg imposés, ' + lent + ' non faciles écartés) : réponses identiques');
  egal(faciles, 300, '300 tirages faciles comparés');
});

partie(3, 'B2 : prépa partagée, paille et ZeoBooster une seule fois', () => {
  const g = monde(), p0 = g.plan().vl.prepa, besoin = p0.kg, gros = Math.round(besoin * 0.6);
  commander(g, [mel('A', 1, C1, {prepaKg: gros}), mel('B', 2, C2, {prepaKg: besoin - gros})]);
  const [v1, v2] = vls(g.plan()), x = v1.autreLot, y = v2.autreLot, r = v => Math.round(v * 10) / 10;
  egal([r(x.paille + y.paille), r(x.zeo + y.zeo)], [p0.paille, p0.zeo], 'paille et ZeoBooster des 2 mélangeuses = le besoin');
  egal([x, y].map(al => al.parBox.reduce((s, b) => s + b.kg, 0)), [x, y].map(al => Math.round(al.kg + al.paille + al.zeo)), 'parBox de chacune : kg gardés + sa paille + son Zeo');
  ok(v1.etapesFin.join(' ').indexOf(String(x.paille).replace('.', ',') + ' kg de paille') >= 0, 'etapesFin : sa paille à elle', v1.etapesFin);
  ok(v2.etapesFin.join(' ').indexOf(String(y.paille).replace('.', ',') + ' kg de paille') >= 0, 'etapesFin VL 2 : la sienne', v2.etapesFin);
  const g2 = monde(); commander(g2, [mel('A', 1, C1, {prepaKg: Math.round(besoin / 2)})]);
  const al = vls(g2.plan())[0].autreLot; egal([al.paille, al.zeo], [r(p0.paille * al.kg / besoin), r(p0.zeo * al.kg / besoin)], 'part réduite de moitié : paille et Zeo réduits');
});

partie(4, 'B3 : prémix de l\'ancienne feuille avec une part box 2 ou 3', () => {
  const alerte = g => (g.plan().tournees.filter(t => t.id === 'PREMIX')[0] || {}).alerte || '';
  const part = g => { const o = g.executer('mel_lireFeuille_(true)'); return o.premix.lots.filter(l => l.code === 'PREPA' && l.premix > 0).length; };
  let g = monde(); ok(part(g) > 0, 'la feuille inventée porte une part prépa dans son prémix');
  ok(/Box 2 et 3 : ils ont déjà la ration des vaches\. Ne leur donne pas de prémix\. Préviens Kevin\./.test(alerte(g)), 'mode « vl » : alerte claire', alerte(g));
  g = monde({mode: 'maguelo'}); ok(!/Ne leur donne pas/.test(alerte(g)), 'mode « maguelo » : pas d\'alerte', alerte(g));
});

partie(5, 'D1 : VL 1 refaite, l\'ancienne chargée sans réseau arrivée après', () => {
  const g = monde(), besoin = g.plan().vl.prepa.kg;
  commander(g, [mel('A', 1, C1, {prepaKg: besoin}), mel('B', 2, C2)]);
  const [v1] = vls(g.plan());
  a('2027-01-05', '08:05'); commander(g, [mel('A2', 1, C3, {prepaKg: besoin})]);
  egal(vue(g), [['VL1', 'A2', tot(C3)], ['VL2', 'B', tot(C2)]], 'avant l\'arrivée : A2 puis B');
  a('2027-01-05', '09:00'); peser(g, 'M1', v1);
  let q = g.plan(); egal(vls(q).map(t => [t.id, t.commande && t.commande.id, total(t)]), [['VL1', 'A', tot(C1)], ['VL2', 'B', tot(C2)]], 'pesées arrivées : VL 1 en cours avec SES kilos');
  finir(g, 'M1', v1);
  q = g.plan(K);
  egal(vls(q).map(t => [t.id, !!t.faitAilleurs, t.faitAilleurs ? 0 : total(t)]), [['VL1', true, 0], ['VL2', false, tot(C2)]], 'le n° 1 est fait, VL 2 garde ses kilos, pas de 3e');
  egal(vls(q).map(t => t.autreLot), [null, null], 'prépa pas redemandée');
  ok(q.vl.avertissements.indexOf('VL 1 a été chargée avec les kilos d\'avant ton changement.') >= 0, 'avertissement pour Kevin', q.vl.avertissements);
  ok(!g.plan(L).vl.avertissements.some(x => /avant ton changement/.test(x)), 'pas montré au chauffeur');
});

partie(5, 'R2 : refaite pendant son chargement', () => {
  const ouvrir = (mels) => { const g = monde(); commander(g, mels); const v1 = vls(g.plan())[0]; a('2027-01-05', '08:00'); peser(g, 'M1', v1, 2); return [g, v1]; };
  let besoin = monde().plan().vl.prepa.kg;
  let [g, v1] = ouvrir([mel('A', 1, C1, {prepaKg: besoin}), mel('B', 2, C2)]);
  let r = commander(g, [mel('A2', 1, C3, {prepaKg: besoin})]);
  ok(/VL 1 est en cours de chargement.*remplacent la VL 2/.test(r.dit || ''), 'dit : remplace la VL 2', r.dit || r.erreur);
  egal(vue(g), [['VL1', 'A', tot(C1)], ['VL2', 'A2', tot(C3)]], '2 mélangeuses, pas 3');
  egal(vls(g.plan()).map(t => !!t.autreLot), [true, false], 'prépa sur la mélangeuse en cours seulement');
  [g, v1] = ouvrir([mel('A', 1, C1)]);
  r = commander(g, [mel('A2', 1, C3)]);
  ok(/deviennent la VL 2/.test(r.dit || ''), 'pas d\'autre pas commencée : VL 2', r.dit || r.erreur);
  egal(vue(g).map(x => x.slice(0, 2)), [['VL1', 'A'], ['VL2', 'A2']], 'VL 1 en cours puis VL 2');
  [g, v1] = ouvrir([mel('A', 1, C1), mel('B', 2, C2)]);
  r = commander(g, [mel('A2', 1, C3), mel('B2', 2, C3)]);
  ok(/VL 1 est en cours.*pas pris/.test(r.dit || ''), 'envoyée avec VL 2 : VL 1 laissée, dit', r.dit || r.erreur);
  egal(vue(g), [['VL1', 'A', tot(C1)], ['VL2', 'B2', tot(C3)]], 'VL 2 posée');
  finir(g, 'M1', v1);
  r = commander(g, [mel('A3', 1, C2), mel('B3', 2, C1)]);
  ok(/VL 1 est déjà faite/.test(r.dit || ''), 'faite, envoyée avec VL 2 : laissée, dit', r.dit);
  egal(vue(g), [['VL1', 'faite', 0], ['VL2', 'B3', tot(C1)]], 'toujours 2');
  r = commander(g, [mel('A4', 1, C2)]);
  egal(vue(g), [['VL1', 'faite', 0], ['VL2', 'A4', tot(C2)]], 'faite, envoyée seule : remplace la VL 2');
  /* sans commande au départ : un chargement en cours porte le n° 1 */
  g = monde(); v1 = vls(g.plan())[0]; a('2027-01-05', '08:00'); peser(g, 'M0', v1, 2); a('2027-01-05', '08:05');
  r = commander(g, [mel('A', 1, C1), mel('B', 2, C2)]);
  ok(/VL 1 est en cours/.test(r.dit || ''), 'chargement sans commande : VL 1 en cours, dit', r.dit || r.erreur);
  egal(vls(g.plan()).map(t => t.commande ? t.commande.id : 'auto'), ['auto', 'B'], 'Kevin voulait 2 mélangeuses : 2');
});

console.log(`corrections_073_1_gs_test : ${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
