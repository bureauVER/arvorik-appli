/* v0.6.7 – règle de Kevin : jamais plus de 10 000 kg dans une mélangeuse, même après une petite commande (contrôle B1).
   Commande tirée au hasard (1 500 à 9 000 kg, aliments à ± 15 %), 1 ou 2 distributions ou libre, 4 heures de la journée, 3 jours, 150 à 240 vaches.
   Aucune mélangeuse au-dessus de 10 000 kg ; le TOTAL du jour = le besoin du jour, ou le manque est écrit.
   V2 (décision 2 de Kevin, 28/12 : jamais de report) : avant, on exigeait le jour juste ALIMENT PAR ALIMENT ; maintenant la mélangeuse de
   Kevin garde ses kilos et chaque autre mélangeuse a les proportions de la ration (à 5 kg près par aliment).
   Données INVENTÉES. Usage : node tests/plafond_commande_gs_test.js (N=300 : nombre de tirages ; AVANT=<commit> : serveur d'avant) */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), cp = require('child_process'), F = require('./faux_google'), fic = require('./alim_feuille_fictive');
const FICH = ['Api', 'Refus', 'Melangeuse', 'Commande'].map(x => `apps-script/${x}.gs`), N = Number(process.env.N) || 300, K = 'CLEKEVIN000000000001', KEV = {prenom: 'Kevin', role: 'kevin'};
let nOk = 0, nKo = 0, s = 20261226; const ok = (c, m) => { if (c) nOk++; else nKo++; if (!c || !/^#/.test(m)) console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const al = () => (s = (s * 48271) % 2147483647) / 2147483647, ent = (a, b) => Math.round(a + al() * (b - a)), un = l => l[Math.floor(al() * l.length)];
const PLANS = {};
function monde(quand, vaches, nb) {
  const g = F.creer({colonnes: 60}), V = vm.runInContext('Date', g.G), D = function (...z) { return z.length ? new V(...z) : new V(g.T); };
  g.T = new Date(quand).getTime(); D.prototype = V.prototype; D.now = () => g.T; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  FICH.forEach(f => process.env.AVANT ? vm.runInContext(cp.execFileSync('git', ['show', process.env.AVANT + ':' + f], {cwd: F.RACINE, encoding: 'utf8'}), g.G) : g.charger([f]));
  const pl = g.G.mel_planifier_; g.G.mel_planifier_ = o => { const c = JSON.stringify(o); return JSON.parse(PLANS[c] = PLANS[c] || JSON.stringify(pl(o))); };   // même calcul : fait une fois
  g.props.API_CLES = JSON.stringify({[K]: {...KEV, actif: true}}); g.personnes([KEV]);
  const regler = (c, v) => g.executer('ecrireReglageApi_')(KEV, c, v, '', 'test'); regler('acces.semaine_test', 'non'); regler('melangeuse.vl_heures_1', '09:30,11:00');
  const ss = g.G.SpreadsheetApp.create('Feuille'), f = fic(); g.props.MEL_SHEET_ID = ss.getId(); f['Réglage vache'][0][1] = vaches; f.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 8]];
  Object.keys(f).forEach(n => { const sh = ss.insertSheet(n); f[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? (/^1899/.test(v.__d) ? String(v.__d).slice(11, 16) : new D(v.__d)) : v))); });
  if (nb) ecrire(g, 'vljour', {nb, portee: 'jour'});
  return g;
}
let id = 0;
const ecrire = (g, a, d) => { const r = g.appel(K, 'melangeuse.' + a, {_ecriture: true, _id: 'e' + (++id), _cree: g.T, _envoi: g.T, sansPlan: true, ...d}); if (!r.ok) throw new Error(a + ' : ' + r.erreur); return r; };
const plan = g => g.appel(K, 'melangeuse.plan'), vl = P => P.tournees.filter(t => /^VL/.test(t.id) && !t.faitAilleurs), somme = l => l.reduce((a, x) => a + x, 0), poids = t => somme(t.lignes.map(l => l.cible));
const parAl = T => { const o = {}; T.forEach(t => t.lignes.forEach(l => { o[l.cle] = (o[l.cle] || 0) + l.cible; })); return o; };

const mondes = []; for (const h of ['06:30', '08:00', '09:45', '13:00']) for (const nb of [0, 1, 2]) for (const j of ['2026-12-22', '2026-12-24', '2026-12-21']) { const g = monde(j + 'T' + h + ':00', ent(150, 240), nb && (j < '2026-12-22' ? 1 : nb)); mondes.push({g, P: plan(g), titre: `${j.slice(8)}/12 ${h}, ${nb || 'libre'}`}); }
let lourdes = 0, pire = 0, ecrits = 0, justes = 0;
for (let i = 0; i < N; i++) {
  const {g, P, titre} = mondes[i % mondes.length], base = P.vl.base, B = somme(base.map(b => b.kgBrut)), T = ent(1500, 9000), biais = i % 3 === 0;
  const lignes = base.map(b => ({cle: b.cle, code: b.code, aliment: b.aliment, ms: b.ms, kg: Math.round(b.kgBrut / B * T * (biais ? 0.85 + al() * 0.3 : 1) * 10) / 10})), total = Math.round(somme(lignes.map(l => l.kg)) * 10) / 10;
  ecrire(g, 'commander', {id: 'c' + i, lignes, total}); const Q = plan(g); ecrire(g, 'commander', {id: 'c' + i, annule: true});
  const M = vl(Q), max = Math.max(...M.map(poids), ...Q.vl.semaine.flatMap(x => x.mels)); pire = Math.max(pire, max); if (max > 10000.05) lourdes++;
  ok(max <= 10000.05, `#${i} ${titre}, commande de ${total} kg : ${M.map(t => Math.round(poids(t))).join(' + ')}`);
  const besoin = Object.fromEntries(base.map(b => [b.cle, P.vl.total * b.kgBrut / B])), dit = Q.vl.avertissements.find(x => /^Il manque \d+ kg aujourd'hui : prépares-en une autre, ou une plus grosse/.test(x)), autres = M.filter(t => !t.commande), faux = autres.flatMap(t => base.filter(b => Math.abs((parAl([t])[b.cle] || 0) - b.kgBrut / B * poids(t)) > 5.05).map(b => b.cle + ' ' + parAl([t])[b.cle] + ' au lieu de ' + Math.round(b.kgBrut / B * poids(t))));
  const sienne = M.filter(t => t.commande), vrai = somme(Object.values(besoin)) - somme(M.map(poids));
  ok(sienne.length === 1 && lignes.every(l => Math.abs((parAl(sienne)[l.cle] || 0) - l.kg) <= 0.05), `#${i} ${titre} : la mélangeuse de Kevin garde ses kilos`);
  ok(!faux.length, `#${i} ${titre}, commande de ${total} kg : autres mélangeuses aux proportions de la ration ${faux.join(', ')}`);
  if (dit) ecrits++; else justes++;
  if (dit) ok(Math.abs(Number(/\d+/.exec(dit)[0]) - vrai) <= 6, `#${i} ${titre} : le manque écrit est le bon (${dit.slice(0, 60)}… ; compté ${Math.round(vrai)})`);
  else ok(M.length === 1 ? vrai < 2 : Math.abs(vrai) <= 10, `#${i} ${titre}, ${total} kg, ${M.length} mélangeuses : total du jour juste (écart ${Math.round(vrai)} kg)`);
}
ok(!lourdes, `${N} commandes : ${lourdes} plan(s) au-dessus de 10 000 kg (la plus grosse : ${Math.round(pire)} kg)`);
ok(process.env.AVANT || (ecrits > N / 20 && justes > N / 20), `jour juste au kilo : ${justes} ; manque écrit : ${ecrits}`);
console.log(`plafond_commande_gs_test : ${nOk} OK, ${nKo} échec(s)`); process.exit(nKo ? 1 : 0);
