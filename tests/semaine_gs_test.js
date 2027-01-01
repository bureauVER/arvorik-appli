/* v0.6.5 – « La semaine » (melangeuse.semaine) et « Ta mélangeuse est prête » (bloc prete, pret(ctx)). Données INVENTÉES.
   Semaine : 18 mélangeuses qui imitent celles du 14 au 23/12 → 3 pesées, 0 déclarée, 15 reprises ; règle de l'étiquette ; poids tapés ;
   dates ; droits. Prête : bon chauffeur, autre salarié, plan d'hier, déjà faite, déjà commencée, refus pas notés, sans réseau, vieux serveur.
   Usage : node tests/semaine_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), vm = require('vm');
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const egal = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, m + (x === y ? '' : ' : ' + x + ' au lieu de ' + y)); };
const VraieDate = Date;
const figer = (V, t) => { const D = function (...a) { return a.length ? new V(...a) : new V(t.v); }; D.prototype = V.prototype; D.now = () => t.v; D.parse = V.parse; D.UTC = V.UTC; return D; };
const T = {v: new VraieDate('2026-12-24T09:00:00').getTime()};
const K = 'CLEKEV00000000000001', L = 'CLELEA00000000000001', X = 'CLEXAV00000000000001';
function base() {
  const g = F.creer({colonnes: 60});
  g.G.Date = figer(vm.runInContext('Date', g.G), T);
  g.charger(['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs']);
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'chauffeur', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}, {prenom: 'Xavier', role: 'salarie'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  const ss = g.G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
  const o = require('./alim_feuille_fictive')();
  Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
  return g;
}
/* écrit une ligne dans Chargements ; anciennes = seulement les 39 colonnes d'avant la 0.6.4 */
const ajouter = (g, o) => { g.G.__o = JSON.stringify(o); g.executer('mel_ajouter_(MEL_CHARG, MEL_ENT_CHARG, JSON.parse(__o))'); };
const fin = (id, date, tournee, o = {}) => ({type: 'fin', id_chargement: id + '#fin', date, tournee, chauffeur: 'Léa', heure: '11:00', fin_distribution: '10:30', pese_net_kg: 9000, ration: 'auto', ...o});
const al = (id, n, date, o = {}) => ({type: 'aliment', id_chargement: id + '#' + n, date, ordre: n, tournee: 'VL', chauffeur: 'Léa', aliment: 'Foin', cible_kg: 300, pese_net_kg: 300, lu_photo_kg: 300, saisi_kg: 300, corrige: 'non', ...o});

/* ---------- 1. les 18 ---------- */
let g = base();
ajouter(g, fin('A0', '2026-12-13', 'VL'));                                            // la veille : pas comptée
const jours = {14: 2, 15: 2, 16: 2, 17: 2, 18: 2, 19: 1, 20: 2, 21: 2, 22: 2, 23: 1}; let n = 0;
Object.keys(jours).forEach(j => { for (let k = 0; k < jours[j]; k++) {
  const d = '2026-12-' + j, id = 'M' + (++n);
  if (n <= 3) { for (let i = 1; i <= 7; i++) ajouter(g, al(id, i, d, n === 2 && i <= 2 ? {lu_photo_kg: ''} : {})); ajouter(g, fin(id, d, 'VL')); }
  else if (n % 2) ajouter(g, fin(id, d, 'VL', {ration: 'manuel', chauffeur: 'Léa'}));
  else ajouter(g, fin(id, d, k ? 'PREMIX' : 'VL', {ration: '', etapes: 'dicté par Kevin, repris par Claude le 19/12', chauffeur: 'Léa'}));
} });
const S = (c, o) => g.appel(c, 'melangeuse.semaine', o), P1 = {du: '2026-12-14', au: '2026-12-23'};
let avant = JSON.stringify(g.feuilles.Chargements.d), r = S(K, P1);
egal(r.compte, {total: 18, pesee: 3, declaree: 0, reprise: 15, autre: 0}, 'du 14 au 23/12 : 18 mélangeuses, 3 pesées, 0 déclarée, 15 reprises');
egal(r.jours.map(j => j.chargements.length), Object.values(jours), 'le bon nombre par jour, un jour par ligne');
egal(r.jours[0].chargements[0], {tournee: 'VL', etiquette: 'pesée', par: 'Léa', heure: '10:30', total: 9000, tapes: 0}, 'le contrat d\'un chargement');
egal(r.jours[0].chargements.map(c => c.tapes), [0, 2], 'vieille ligne sans marque, rien lu sur la photo : 2 poids tapés');
egal(JSON.stringify(g.feuilles.Chargements.d), avant, 'lecture seule : la base n\'a pas bougé');

/* ---------- 2. la règle de l'étiquette ---------- */
g = base(); const D = '2026-12-22';
ajouter(g, al('B1', 1, D, {marque: 'lu'})); ajouter(g, al('B1', 2, D, {marque: 'tapé'})); ajouter(g, al('B1', 3, D, {marque: 'tapé, sans photo'}));
ajouter(g, al('B1', 4, D, {marque: 'lu'})); ajouter(g, al('B1', 4, D, {type: 'correction', id_chargement: 'B1#4#1', marque: 'tapé'}));
ajouter(g, al('B1', 5, D, {marque: 'tapé'})); ajouter(g, al('B1', 5, D, {type: 'annulation', id_chargement: 'B1#5#1', marque: 'tapé', pese_net_kg: 0}));
ajouter(g, al('B1', 6, D, {exemple_choisi: 'poids tapé'}));
ajouter(g, fin('B1', D, 'VL1', {origine: 'pesée', debut_distribution: '07:50'})); ajouter(g, fin('B1', D, 'VL1', {origine: 'pesée'}));
ajouter(g, fin('B2', D, 'VL2', {origine: 'déclarée', debut_distribution: '09:15', ration: 'manuel'}));
ajouter(g, al('B3', 1, D)); ajouter(g, fin('B3', D, 'PREMIX', {origine: 'reprise', debut_distribution: '10:00'}));
ajouter(g, fin('B4', D, 'PLEMY', {debut_distribution: '11:00'}));
r = S(K, {du: D, au: D});
egal(r.jours[0].chargements.map(c => [c.tournee, c.etiquette, c.tapes]), [['VL1', 'pesée', 4], ['VL2', 'déclarée', 0], ['PREMIX', 'reprise', 0], ['PLEMY', 'à vérifier', 0]],
  'origine d\'abord ; tapés = dernière version, sans l\'annulé ; fin reçue deux fois = une ; rien d\'écrit = « à vérifier », pas deviné');
egal(r.compte, {total: 4, pesee: 1, declaree: 1, reprise: 1, autre: 1}, 'le compte suit');

/* ---------- 3. dates et droits ---------- */
r = S(K, {du: '2026-12-21', au: '2026-12-27'}); egal(r.jours.map(j => j.date.slice(8)), ['21', '22', '23', '24'], 'semaine en cours : pas de ligne pour les jours à venir');
r = S(K, {}); egal([r.du, r.au], ['2026-12-18', '2026-12-24'], 'sans dates : les 7 derniers jours');
ok(!S(K, {du: '2026-12-23', au: '2026-12-14'}).ok && !S(K, {du: '2026-10-01', au: '2026-12-24'}).ok, 'dates à l\'envers ou plus de 31 jours : refusé');
r = S(L, P1); ok(!r.ok && /Kevin/.test(r.erreur) && !r.jours, 'chauffeur : refusé (' + r.erreur + ')');
ok(S(X, P1).ok, 'responsable (Xavier, réglage) : accepté');
for (let i = 0; i < 1300; i++) ajouter(g, al('Z' + i, 1, '2026-12-23'));
egal(S(K, {du: D, au: D}).compte.total, 4, 'beaucoup de lignes après : la lecture remonte assez loin');

/* ---------- 4. prete côté serveur ---------- */
T.v = new VraieDate('2026-12-24T07:00:00').getTime(); g = base();
const plan = () => g.appel(L, 'melangeuse.plan', {});
egal(plan().prete, null, 'pas de chauffeur connu : null');
g.appel(L, 'melangeuse.chauffeur', {prenom: 'Léa', _ecriture: true, _id: 'c1'});
let p = plan(); egal(p.prete, {pour: 'Léa', tournee: p.tournees[0].id, sure: false, cause: 'refus'}, 'refus pas notés : sure = false, cause = refus');
g.G.refus_duJour_ = () => ({VL_BREHAND: {prenom: 'Tom', heure: '06:30', fin: '10:00', resteMin: 180, chauffe: '', paille: ''}});
p = plan(); ok(p.prete.sure === true && p.prete.cause === null, 'refus VL notés : sure = true, pas de cause');
const NP = p, essai = (...a) => { g.G.__a = JSON.stringify(a); return JSON.parse(JSON.stringify(g.executer('mel_prete_.apply(null, JSON.parse(__a))'))); };
const t1 = {id: 'VL1', lignes: [{}]}, t2 = {id: 'VL2', lignes: [{}]}, gen = {id: 'PREMIX', lignes: [{}]}, R = {VL_BREHAND: {}};
egal([essai([t1, t2], {VL1: {}}, 'Léa', R, {etat: 'auto'}).tournee, essai([t1, gen], {VL1: {}}, 'Léa', R, {etat: 'auto'})], ['VL2', null], 'la 1re est faite : la 2e ; plus de VL : null');
egal([essai([t1], {}, 'Léa', R, {etat: 'refusee'}), essai([t1], {}, 'Léa', R, {etat: 'attendre'}), essai([t1], {}, 'Léa', R, {etat: 'auto'}, {erreur: 'x'}), essai([t1], {}, 'Léa', R, {etat: 'attente'}).sure], [null, null, null, false], 'Kevin demande d\'attendre, ou ration pas calculée : null ; pas encore validée : provisoire');

egal([['auto', null], ['attente', null], ['attente', R], ['auto', R]].map(([etat, r]) => { const y = essai([t1], {}, 'Léa', r, {etat}); return [y.sure, y.cause]; }), [[false, 'refus'], [false, 'refus'], [false, 'validation'], [true, null]], 'cause : refus d\'abord, puis validation');

/* v0.6.7 : aliments déclarés ; mélangeuse déjà commencée ailleurs */
{ const s = base(), A = '2026-12-24', e = o => s.G.__p = JSON.stringify(o), c = () => { e({pour: 'Tom', tournee: 'VL', sure: true, cause: null}); return JSON.parse(JSON.stringify(s.executer('mel_enCours_(JSON.parse(__p), "Europe/Paris", "' + A + '")'))).commencee || null; };
  egal(c(), null, 'aucune pesée : rien'); ajouter(s, al('C1', 1, A, {heure: '06:40', marque: 'déclaré'})); ajouter(s, al('C1', 2, A, {heure: '06:50', marque: 'tapé'})); ajouter(s, al('C0', 1, '2026-12-23', {heure: '06:55'})); ajouter(s, al('CP', 1, A, {heure: '06:58', tournee: 'PREMIX'}));
  egal(c(), {id: 'C1', par: 'Léa', heure: '06:40'}, 'commencée par Léa : qui, et l\'heure de la 1re pesée (hier et prémix : pas comptés)');
  T.v += 40 * 60000; egal(c(), null, 'plus rien depuis 45 min : abandonnée'); T.v -= 40 * 60000;
  ajouter(s, fin('C1', A, 'VL')); egal(c(), null, 'finie : rien'); ajouter(s, al('C2', 1, A, {heure: '06:59'})); ajouter(s, al('C2', 1, A, {type: 'annulation', id_chargement: 'C2#1#1', pese_net_kg: 0, heure: '07:00'})); egal(c(), null, 'seule pesée annulée : rien');
  const x = s.appel(K, 'melangeuse.semaine', {du: A, au: A}).jours[0].chargements[0]; egal([x.etiquette, x.tapes, x.declares], ['pesée', 1, 1], '« déclaré » : compté à part, ni pesé ni tapé'); }

/* ---------- 5. pret(ctx) sur le téléphone ---------- */
/* rep : le plan gardé sur le téléphone puis celui du serveur ([gardé, serveur]), ou un seul pour les deux ; l'horloge avance à chaque attente finie */
async function tel(rep, prenom, prep, enLigne = true, lent = 0) {
  const mem = {}, evts = [], [garde, neuf] = Array.isArray(rep) ? rep : [rep, rep], t0 = T.v, c = {console, localStorage: {getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }}};
  c.window = c; const min = {}; let nm = 0; c.setTimeout = (f, ms) => { const k = ++nm; min[k] = 1; setImmediate(() => { if (min[k]) { T.v += ms; f(); } }); return k; }; c.clearTimeout = k => { delete min[k]; }; c.navigator = {onLine: enLigne};
  c.CustomEvent = function (t, o) { this.type = t; this.detail = o.detail; }; c.document = {addEventListener() {}, dispatchEvent: e => evts.push(e), body: {contains: () => false}};
  vm.createContext(c); c.Date = figer(vm.runInContext('Date', c), T);
  vm.runInContext(fs.readFileSync(path.join(F.RACINE, 'modules/melangeuse.js'), 'utf8'), c);
  if (prep) prep(mem);
  const appels = [], allers = [], ctx = {utilisateur: {prenom, role: 'chauffeur'}, reglage: (k, d) => d, aller: (...a) => allers.push(a),
    api: async (a, d) => { appels.push(d && d._frais ? 'neuf' : 'garde'); const x = d && d._frais ? (enLigne ? neuf : new Error('Pas de réseau')) : garde;
      if (d && d._frais) for (let i = 0; i < lent; i++) await new Promise(ok => setImmediate(ok)); if (x instanceof Error) throw x; return JSON.parse(JSON.stringify(x)); }};
  const r = await c.ARVORIK.modules.melangeuse.pret(ctx), attente = T.v - t0; T.v = t0;
  return {r, appels, allers, evts, attente};
}
(async () => {
  let x = await tel(NP, 'Léa');
  ok(x.appels.join() === 'neuf' && x.attente === 0 && x.r.aJour === true, 'un plan neuf est demandé, une seule fois ; à jour');
  ok(x.r && x.r.pour === 'Léa' && x.r.sure === true && x.r.tournee === NP.prete.tournee, 'bon chauffeur : la mélangeuse, sûre');
  egal(x.r && x.r.aliments.map(a => [a.nom, a.kg]), NP.tournees[0].lignes.map(l => [l.aliment, Math.round(l.cible)]), 'les aliments et les kilos du plan, sans cumul');
  egal(x.r && x.r.total, Math.round(NP.tournees[0].lignes.reduce((a, l) => a + l.cible, 0)), 'le total');
  x.r.ouvrir(); ok(x.allers[0][0] === 'melangeuse' && x.allers[0][1].page === 'charger' && x.allers[0][1].direct === false && x.allers[0][1].tournee === NP.prete.tournee && x.allers[0][1].t > 0, 'ouvrir() : ce chargement, sans départ direct même si la carte est sûre');
  const V2 = h => ({...NP, tournees: [{...NP.tournees[0], id: 'VL1', faitAilleurs: {}}, {...NP.tournees[0], id: 'VL2', heure: h}], prete: {...NP.prete, tournee: 'VL2'}});
  x = await tel(V2('18:00'), 'Léa'); x.r.ouvrir(); egal([x.r.deuxieme, x.r.prevue, x.r.direct, x.allers[0][1].direct], [true, '18 h 00', false, false], '2e mélangeuse plus tard : son heure, pas de départ en un toucher');
  x = await tel(V2(''), 'Léa'); egal([x.r.prevue, x.r.direct], ['', false], '2e mélangeuse sans heure : pas de départ non plus'); x = await tel(V2('06:55'), 'Léa'); egal(x.r.direct, true, '2e mélangeuse, heure passée : départ possible');
  const VC = {...NP, prete: {...NP.prete, commencee: {id: 'CX', par: 'Tom', heure: '06:40'}}}; x = await tel(VC, 'Léa'); egal([x.r.commencee, x.r.direct], ['Tom a commencé cette mélangeuse à 6 h 40.', false], 'commencée par un autre : dit, pas de départ');
  x = await tel({...VC, prete: {...VC.prete, commencee: {id: 'CX', par: 'Léa', heure: '06:40'}}}, 'Léa'); egal(x.r.commencee, 'Tu as commencé cette mélangeuse à 6 h 40.', 'son autre téléphone');
  ok((await tel(NP, 'lea ')).r !== null, 'prénom sans accent ni majuscule : reconnu');
  ok((await tel(NP, 'Tom')).r === null, 'autre salarié : rien');
  ok((await tel({...NP, date: '2026-12-23'}, 'Léa')).r === null, 'plan d\'hier : rien');
  x = await tel([{...NP, date: '2026-12-23'}, NP], 'Léa'); ok(x.r && x.attente <= 2000, 'plan d\'hier gardé, puis le frais arrive : la carte vient');
  x = await tel([{...NP, heure: '05:50', prete: {...NP.prete, sure: false}}, NP], 'Léa'); ok(x.r && x.r.sure === true, 'plan de 5 h 50 (provisoire), puis le frais : sûre');
  x = await tel([{...NP, prete: {...NP.prete, sure: false}}, NP], 'Léa'); ok(x.r && x.r.sure === true, 'plan gardé de la même minute (provisoire), puis le frais : sûre');
  x = await tel([{...NP, prete: {...NP.prete, sure: false, cause: 'refus'}}, NP], 'Léa', null, true, 5); ok(x.r.aJour === false && x.r.sure === false && x.r.heure === '7 h 00' && x.attente === 8000, 'serveur lent : après 8 s, la carte gardée, « pas à jour »');
  const y = await x.r.suite; ok(y && y.aJour === true && y.sure === true, 'puis la réponse arrive : la carte à jour');
  const MS = a => ({aliments: a}); x = await tel({...NP, ms_alerte: MS([{nom: 'Maïs', ms_utilisee: 35}])}, 'Léa'); ok(x.r.alerte === 'Analyse des matières sèches pas lue.', 'analyses pas lues : la carte le dit');
  x = await tel({...NP, ms_alerte: MS([{nom: 'Foin', ms_utilisee: 85, vl: false}])}, 'Léa'); ok(x.r.alerte === '', 'aliment qui n\'est pas pour les vaches : rien');
  ok((await tel({...NP, date: undefined}, 'Léa')).r === null, 'plan sans date : rien');
  ok((await tel({...NP, faits: {[NP.prete.tournee]: {chauffeur: 'Léa'}}}, 'Léa')).r === null, 'déjà faite : rien');
  const faitIci = {date: '2026-12-24', l: [{finId: 'f', tournee: NP.prete.tournee, chauffeur: 'Léa', fin: '08:00', total: 9000, env: 'garde'}]};
  ok((await tel(NP, 'Léa', m => { m.arvorik_mel_faits_v1 = JSON.stringify(faitIci); })).r === null, 'finie sur ce téléphone, pas encore partie : rien');
  ok((await tel(NP, 'Léa', m => { m.arvorik_mel_v03 = JSON.stringify({date: '2026-12-24', tournee: 'VL', fini: false, lignes: []}); })).r === null, 'chargement déjà commencé : rien');
  x = await tel({...NP, prete: {...NP.prete, sure: false}}, 'Léa'); ok(x.r && x.r.sure === false, 'refus pas notés : « provisoire »');
  const { prete, ...vieux } = NP; ok((await tel(vieux, 'Léa')).r === null, 'serveur d\'avant la 0.6.5 : rien');
  x = await tel({...NP, heure: '05:50'}, 'Léa', null, false); ok(x.r && x.attente === 0 && x.r.aJour === false && !x.r.suite, 'sans réseau, plan du jour gardé : la carte, sans attendre, « pas à jour »');
  x = await tel({...NP, date: '2026-12-23'}, 'Léa', null, false); ok(x.r === null, 'sans réseau, plan d\'hier gardé : rien');
  x = await tel(new Error('Pas de réseau'), 'Léa'); ok(x.r === null && x.appels.length === 2, 'sans réseau et sans plan gardé : rien, aucune erreur');
  console.log(`semaine_gs_test : ${nOk} OK, ${nKo} ECHEC`);
  process.exit(nKo ? 1 : 0);
})();
