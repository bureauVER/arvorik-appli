/* V2-F-b03b : deux restes de l'ancien calcul. Données INVENTÉES. Usage : node tests/reste_b03b_test.js (AVANT=<commit> : serveur d'avant) */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), cp = require('child_process'), F = require('./faux_google'), fic = require('./alim_feuille_fictive');
const FICH = ['Api', 'Refus', 'Melangeuse', 'Commande'].map(x => `apps-script/${x}.gs`), K = 'CLEKEVIN000000000001', KEV = {prenom: 'Kevin', role: 'kevin'};
let nOk = 0, nKo = 0, s = 20261226; const ok = (c, m) => { if (c) nOk++; else nKo++; if (!c) console.log((c ? 'OK    ' : 'ECHEC ') + m); };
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

/* Kevin commande plus que le besoin du jour : sa mélangeuse seule, pas une 2e de quelques dizaines de kilos. */
const lis = n => require('fs').readFileSync(F.RACINE + '/' + n, 'utf8');
let vus = 0;
for (const vaches of [175, 190, 205]) {
  const g = monde('2026-12-22T09:45:00', vaches, 0), P = plan(g), base = P.vl.base, B = somme(base.map(b => b.kgBrut)), besoin = P.vl.total;
  const parts = [besoin + 20, besoin + 300, besoin + 470, 9995, 10000, 10500].filter(T => T > besoin && T <= 11000);
  for (const T of parts) {
    const lignes = base.map(b => ({cle: b.cle, code: b.code, aliment: b.aliment, ms: b.ms, kg: Math.round(b.kgBrut / B * T * 10) / 10})), total = Math.round(somme(lignes.map(l => l.kg)) * 10) / 10;
    ecrire(g, 'commander', {id: 'x' + ++vus, lignes, total}); const Q = plan(g); ecrire(g, 'commander', {id: 'x' + vus, annule: true});
    const M = vl(Q), j0 = Q.vl.semaine[0], titre = `${vaches} vaches, besoin ${besoin}, commande ${total}`;
    ok(M.length === 1 && M[0].commande && Math.abs(poids(M[0]) - total) <= 1, `${titre} : sa mélangeuse seule (${M.map(t => Math.round(poids(t))).join(' + ')})`);
    ok(j0.mels.length === 1 && j0.nb === 1 && Math.abs(j0.kgVL - total) <= 1 && !Q.vl.deuxieme.faut && !Q.vl.avertissements.some(a => /^Il manque/.test(a)), `${titre} : la semaine dit pareil (${j0.mels.join(' + ')})`);
  }
}
ok(!/Appelle Kevin|appelé Kevin|À toi de décider|attend ta réponse/.test(lis('modules/melangeuse.js').replace(/\/\*[\s\S]*?\*\//g, '')), '« Je charge » (secours compris) : plus jamais « Appelle Kevin »');
console.log(`reste_b03b_test : ${nOk} OK, ${nKo} échec(s)`); process.exit(nKo ? 1 : 0);
