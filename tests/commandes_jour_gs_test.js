/* v0.7.3 – plusieurs commandes de Kevin par jour, numérotées (Api.gs + Refus.gs + Melangeuse.gs + Commande.gs, faux services Google).
   Données INVENTÉES, horloge figée (un mardi). Usage : node tests/commandes_jour_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), cp = require('child_process'), F = require('./faux_google'), fic = require('./alim_feuille_fictive');
let nOk = 0, nKo = 0, nSaute = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const egal = (a, b, m) => { const c = JSON.stringify(a) === JSON.stringify(b); ok(c, m + (c ? '' : ' : ' + JSON.stringify(a) + ' au lieu de ' + JSON.stringify(b))); };
const proche = (a, b, t, m) => ok(Math.abs(a - b) <= t, m + (Math.abs(a - b) <= t ? '' : ' : ' + a + ' au lieu de ' + b));
const refus = (r, re, m) => ok(r.ok === false && re.test(r.erreur), m + (r.ok === false && re.test(r.erreur) ? '' : ' : ' + JSON.stringify(r).slice(0, 200)));
const VD = Date, DEBUT = new VD(process.env.ARV_HEURE || '2026-12-22T08:00:00').getTime(), JOUR = 864e5;   // mardi : pas un jour de Plémy
let T0 = DEBUT;
const p2 = n => String(n).padStart(2, '0'), iso = t => { const d = new VD(t); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const a = (h, j = 0) => { const d = new VD(DEBUT + j * JOUR), [x, y] = h.split(':'); d.setHours(+x, +y, 0, 0); T0 = d.getTime(); };
function figer(V) { const D = function (...z) { return z.length ? new V(...z) : new V(T0); }; D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; return D; }
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', P = 'CLEPAUL0000000000001', KEV = '{prenom: "Kevin", role: "kevin"}';
const FICH = ['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs'], AVANT = '8d53f8b';
/* o.version : code d'avant ; o.nuit : distribution hier 9 h 30 (5 900 kg) et refus notés hier et ce matin */
function base(o = {}) {
  T0 = DEBUT; const g = F.creer({colonnes: 26}); g.G.Date = figer(vm.runInContext('Date', g.G));
  if (o.version) FICH.forEach(f => vm.runInContext(cp.execFileSync('git', ['show', o.version + ':' + f], {cwd: F.RACINE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}), g.G, {filename: o.version + '/' + f}));
  else g.charger(FICH.concat(o.sansFichier ? [] : ['apps-script/Commande.gs']));
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'chauffeur', actif: true}, [P]: {prenom: 'Paul', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}, {prenom: 'Paul', role: 'salarie'}]);
  g.executer(`ecrireReglageApi_(${KEV}, "acces.semaine_test", "non", "", "acces"); ecrireReglageApi_(${KEV}, "melangeuse.vl_heures_1", "09:30,11:00", "", "melangeuse"); ecrireReglageApi_(${KEV}, "melangeuse.prepa_mode", "vl", "", "melangeuse")`);   // 2 heures au lieu de 3 : même calcul, test plus rapide
  const ss = g.G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId(); g.ms = ss;
  const f = fic(); if (o.prepa !== false) f.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 8]];
  Object.keys(f).forEach(n => { const sh = ss.insertSheet(n); f[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? (/^1899/.test(v.__d) ? String(v.__d).slice(11, 16) : new (g.G.Date)(v.__d)) : v))); });
  if (o.nuit !== false) { const t = T0;
    [[-1, 60], [0, 120]].forEach(([j, reste], i) => { a('06:00', j); g.executer(`mel_ajouter_(REFUS_ONGLET, REFUS_ENTETES, {horodatage: new Date(), date: "'${iso(T0)}", heure: "'06:00", prenom: "Paul", id: "RS${i}", code_lot: "VL_BREHAND", lot: "VL", kg_restant: 400, reste_min: ${reste}, heure_fin: "'0${6 + reste / 60}:00", chauffe: "non", cas: 3, consigne: "ok"})`); });
    a('09:30', -1); g.appel(L, 'melangeuse.fin', {_ecriture: true, _id: 'nuit', id: 'HIER', tournee: 'VL', date: iso(T0), debut: '08:40', finChargement: '09:10', fin: '10:00', debutDistribution: '09:30', repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: 100}, lignes: [{code: 'A902', aliment: 'Ensilage de maïs', net: 5900, ms: 35}]});
    T0 = t; }
  return g;
}
const lignes = (g, n) => { const d = g.feuilles[n] ? g.feuilles[n].d : [[]]; return d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]]))); };
let nid = 0;
const env = (g, cle, action, d = {}) => g.appel(cle, 'melangeuse.' + action, {_ecriture: true, _id: 'e' + (++nid), _cree: T0, _envoi: T0, ...d});
const plan = (g, c = L) => g.appel(c, 'melangeuse.plan');
const LG = (paille, mais, herbe, corr, min) => [['A901', 'Paille', paille, 88], ['A902', 'Ensilage de maïs', mais, 35], ['A903', "Ensilage d'herbe", herbe, 30], ['A904', 'Correcteur azoté', corr, 88], ['A906', 'Minéral', min, 95]].filter(x => x[2] > 0).map(x => ({cle: x[0], code: x[0], aliment: x[1], kg: x[2], ms: x[3]}));
const tot = l => Math.round(l.reduce((s, x) => s + x.kg, 0) * 10) / 10, C1 = LG(70, 2160, 826, 216, 19.1);   // 3 291,1 kg
const cmd = (o = {}) => { const l = o.lignes || C1; return {id: 'cmd-1', date: iso(T0), depart: {type: 'poids', cle: 'A902', kg: 2160}, lignes: l, total: tot(l), prepaKg: 0, equilibre: {etat: 'vert'}, ...o}; };
const kgT = t => Object.fromEntries(t.lignes.map(l => [l.code, l.cible])), att = l => Object.fromEntries(l.map(x => [x.code, x.kg])), trier = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
const pes = (g, id, l, h, t = 'VL', o = {}) => l.forEach((x, i) => g.appel(L, 'melangeuse.pesee', {_ecriture: true, _id: id + i, id, tournee: t, ordre: i + 1, code: x.code, aliment: x.aliment, cible: x.kg, net: x.kg, saisi: x.kg, heure: h, marque: 'lu', _cree: T0, _envoi: T0, ...o}));
const finir = (g, id, l, debut, fin, t = 'VL', o = {}) => g.appel(L, 'melangeuse.fin', {_ecriture: true, _id: id + 'fin', id, tournee: t, date: iso(T0), debut, finChargement: fin, fin, debutDistribution: fin, repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: 100}, lignes: l.map(x => ({code: x.code, aliment: x.aliment, net: x.kg, ms: x.ms})), ...o});
const vl = P => P.tournees.filter(t => /^VL/.test(t.id));

/* ---------- outils ---------- */
const C2 = LG(60, 1900, 700, 190, 17), C3 = LG(40, 1200, 450, 120, 11);
const mel = (id, numero, l = C1, o = {}) => ({id, numero, lignes: l, total: tot(l), prepaKg: 0, ...o});
const jour = (g, mels, date = iso(T0), c = K) => env(g, c, 'commander_jour', {date, mels});
const vue = Q => vl(Q).map(t => [t.id, t.faitAilleurs ? 'faite' : t.commande ? t.commande.id : 'auto', t.faitAilleurs ? 0 : Math.round(t.lignes.reduce((s, l) => s + l.cible, 0) * 10) / 10]);
const etat = g => vue(plan(g));
const T1 = tot(C1), T2 = tot(C2), T3 = tot(C3);
const pese = (g, id, l, h, t, cmdId) => pes(g, id, l, h, t, {commandeId: cmdId, sur: l.length});
const deux = () => { const g = base(); g.appel(L, 'melangeuse.chauffeur', {_ecriture: true, _id: 'cj' + (++nid), prenom: 'Léa'}); const r = jour(g, [mel('A', 1, C1), mel('B', 2, C2)]); if (!r.ok) throw new Error(r.erreur); return g; };

/* ---------- 1. deux commandes posées ensemble ---------- */
let g = deux(), P0 = plan(g), r;
egal(vue(P0), [['VL1', 'A', T1], ['VL2', 'B', T2]], '2 commandes → 2 tournées VL1 et VL2 aux bons kilos');
egal(vl(P0).map(t => trier(kgT(t))), [trier(att(C1)), trier(att(C2))], 'aliment par aliment, au dixième');
egal(vl(P0).map(t => t.commande.numero), [1, 2], 'commande.numero');
egal(P0.vl.commandes.map(c => [c.id, c.numero, c.tournee, c.attend]), [['A', 1, 'VL1', false], ['B', 2, 'VL2', false]], 'vl.commandes');
egal([P0.vl.commande.id, P0.vl.semaine[0].mels, P0.vl.semaine[0].nb], ['A', [Math.round(T1), Math.round(T2)], 2], 'la semaine : ces deux kilos, 2 mélangeuses, aucune de plus');
egal([P0.prete && P0.prete.tournee, P0.prete && P0.prete.sure], ['VL1', true], '« prête » : la 1re');
{ const s = base(); jour(s, [mel('c', 1, C3)]); const Z = plan(s); egal([vl(Z).length, Z.vl.avertissements.some(x => /Il manque \d+ kg aujourd'hui/.test(x))], [1, true], 'une petite seule : aucune de plus, il manque des kilos : dit'); }
egal(lignes(g, 'Commandes_melangeuse').map(x => x.numero), [1, 2], 'colonne numero');

/* renvoi du même envoi */
r = jour(g, [mel('A', 1, C1), mel('B', 2, C2)]);
egal([r.ok, r.deja, lignes(g, 'Commandes_melangeuse').length], [true, true, 2], 'mêmes id renvoyés : rien en double');

/* tout ou rien */
g = base();
refus(jour(g, [mel('A', 1), mel('B', 2, C2, {total: 1})]), /Mélangeuse 2 : Le total/, '2e fausse : refus qui dit laquelle');
ok(!g.feuilles.Commandes_melangeuse || !lignes(g, 'Commandes_melangeuse').length, 'et rien d\'écrit');
refus(jour(g, [mel('A', 1), mel('B', 1)]), /même numéro/, 'numéro en double');
refus(jour(g, [mel('A', 4)]), /1 à 3/, 'numéro 4');
refus(jour(g, [mel('A', 1), mel('B', 2), mel('C', 3), mel('D', 3)]), /3 mélangeuses au plus/, '4 mélangeuses');
refus(jour(g, [mel('A', 1)], iso(T0), L), /Seul Kevin/, 'un chauffeur ne commande pas');
r = jour(g, [mel('A', 1, C1), mel('B', 2, C2), mel('C', 3, C3)]);
egal(etat(g), [['VL1', 'A', T1], ['VL2', 'B', T2], ['VL3', 'C', T3]], '3 commandes : 3 tournées');

/* ---------- 2. VL1 finie : VL2 garde exactement ses kilos ---------- */
g = deux(); a('08:30'); pese(g, 'V1', C1, '08:31', 'VL1', 'A'); a('09:10'); finir(g, 'V1', C1, '08:30', '09:05', 'VL1', {commande: 'A'});
let Q = plan(g); egal(vue(Q), [['VL1', 'faite', 0], ['VL2', 'B', T2]], 'VL1 finie, VL2 inchangée');
egal([Q.vl.commande.id, Q.vl.commandes.length, !!Q.faits.VL1, !!Q.faits.VL2], ['B', 1, true, false], 'il reste la commande B ; VL2 pas faite');
egal(trier(kgT(vl(Q)[1])), trier(att(C2)), 'aliment par aliment');

/* tout fait : pas de mélangeuse en plus */
g = base(); jour(g, [mel('A', 1, C3), mel('B', 2, C3)]); a('08:30'); finir(g, 'V1', C3, '08:05', '08:25', 'VL1', {commande: 'A'}); a('09:20'); finir(g, 'V2', C3, '08:40', '09:15', 'VL2', {commande: 'B'});
Q = plan(g); egal(vue(Q), [['VL1', 'faite', 0], ['VL2', 'faite', 0]], 'les 2 faites : l\'appli n\'en ajoute pas');
ok(!Q.vl.commande && Q.vl.avertissements.some(x => /Il manque \d+ kg/.test(x)), 'elle dit seulement qu\'il manque des kilos');

/* ---------- 3. VL2 chargée avant VL1 ---------- */
g = deux(); a('08:30'); pese(g, 'V2', C2, '08:31', 'VL2', 'B');
Q = plan(g); egal(vue(Q), [['VL1', 'A', T1], ['VL2', 'B', T2]], 'VL2 en cours : les deux restent à leurs places');
egal([Object.keys(Q.commencees || {}), Q.prete.commencee || null, Q.vl.commande.id], [['VL2'], null, 'A'], '« commencée » sur VL2 seulement, pas sur VL1');
a('09:10'); finir(g, 'V2', C2, '08:30', '09:05', 'VL2', {commande: 'B'});
Q = plan(g); egal(vue(Q), [['VL1', 'A', T1], ['VL2', 'faite', 0]], 'VL2 faite : VL1 garde ses kilos et son nom');
egal([!!Q.faits.VL1, !!Q.faits.VL2, Q.prete.tournee, Q.vl.commande.id, Q.vl.commande.tournee], [false, true, 'VL1', 'A', 'VL1'], 'VL1 pas marquée faite');
/* ancien téléphone : pesées sans numéro de commande → la 1re posée avant est faite, une seule */
g = deux(); a('09:10'); finir(g, 'V1', C1, '08:30', '09:05', 'VL1');
egal(etat(g), [['VL1', 'faite', 0], ['VL2', 'B', T2]], 'mélangeuse sans numéro : une seule commande faite');

/* ---------- 4. VL1 annulée ---------- */
g = deux(); env(g, K, 'commander', {id: 'A', annule: true});
egal(etat(g), [['VL', 'B', T2]], 'VL1 annulée : il reste la 2e, seule (« VL »)');
egal(plan(g).vl.commandes.map(c => c.numero), [2], 'elle garde son numéro de commande');

/* ---------- 5. VL1 refaite pendant que VL2 attend ---------- */
g = deux(); a('08:10'); jour(g, [mel('A2', 1, C3)]);
egal(etat(g), [['VL1', 'A2', T3], ['VL2', 'B', T2]], 'VL1 refaite : VL2 ne bouge pas');
env(g, K, 'commander', {id: 'A', annule: true}); egal(etat(g), [['VL1', 'A2', T3], ['VL2', 'B', T2]], 'annuler l\'ancienne VL1 ne change rien');
a('08:20'); env(g, K, 'commander', cmd({id: 'B2', numero: 2, lignes: C1}));
egal(etat(g), [['VL1', 'A2', T3], ['VL2', 'B2', T1]], 'commander avec numero 2 : ce rang');

/* ---------- 6. refaire pendant un chargement en cours ---------- */
g = deux(); a('08:30'); pese(g, 'V1', C1.slice(0, 2), '08:31', 'VL1', 'A'); g.appel(L, 'melangeuse.plan');
a('08:35'); r = jour(g, [mel('A2', 1, C3)]);
ok(/VL 1 est en cours de chargement : elle garde ses kilos\. Tes nouveaux kilos remplacent la VL 2\./.test(r.dit || ''), 'Kevin est prévenu : VL 1 en cours, la nouvelle remplace la VL 2' + (r.dit ? '' : ' : ' + JSON.stringify(r.erreur)));
Q = plan(g); egal(vue(Q), [['VL1', 'A', T1], ['VL2', 'A2', T3]], 'UN NUMÉRO = UNE MÉLANGEUSE : le chargement en cours garde ses kilos, la nouvelle prend la VL 2 (2 mélangeuses, pas 3)');
egal([Q.vl.commande.id, Q.vl.commande.attend, Object.keys(Q.commencees || {})], ['A2', true, ['VL1']], 'attend, et « commencée » sur la sienne');
a('09:10'); finir(g, 'V1', C1, '08:30', '09:05', 'VL1', {commande: 'A'});
egal(etat(g), [['VL1', 'faite', 0], ['VL2', 'A2', T3]], 'son « fait » se relie à SON numéro : rien d\'autre n\'est consommé');
egal(lignes(g, 'Commandes_melangeuse').filter(x => x.type === 'faite').map(x => x.id), ['A'], 'ligne « faite » sur A');

/* ---------- 7. ancien téléphone : commander sans numéro ---------- */
g = base(); env(g, K, 'commander', cmd({id: 'x1'})); env(g, K, 'commander', cmd({id: 'x2', lignes: C2}));
egal([etat(g).map(x => x[1]).filter(x => x !== 'auto'), lignes(g, 'Commandes_melangeuse').map(x => x.numero)], [['x2'], [1, 1]], 'remplace la commande à faire de ce rang');
g = deux(); env(g, K, 'commander', cmd({id: 'x3', lignes: C3}));
egal(etat(g), [['VL1', 'x3', T3], ['VL2', 'B', T2]], 'avec 2 posées : remplace la prochaine, l\'autre reste');
g = deux(); a('08:30'); pese(g, 'V1', C1.slice(0, 2), '08:31', 'VL1', 'A'); a('08:35'); env(g, K, 'commander', cmd({id: 'x4', lignes: C3}));
egal(etat(g), [['VL1', 'A', T1], ['VL2', 'x4', T3]], 'VL1 en cours de chargement : elle vaut pour la suivante à faire (VL2)');
g = base(); a('08:30'); pese(g, 'V1', C1.slice(0, 2), '08:31', 'VL', ''); a('08:35'); env(g, K, 'commander', cmd({id: 'x5', lignes: C3}));
egal([lignes(g, 'Commandes_melangeuse')[0].numero, etat(g)[1]], [2, ['VL2', 'x5', T3]], 'pendant un chargement sans commande : n° 2');

/* ---------- 8. jour de prémix avec 2 commandes (demain, mercredi) ---------- */
g = base(); jour(g, [mel('A', 1, C1), mel('B', 2, C2)], iso(T0 + JOUR));
Q = plan(g); egal([Q.vl.semaine[1].premix, Q.vl.semaine[1].mels, Q.vl.semaine[1].nb], [true, [Math.round(T1), Math.round(T2)], 2], 'jour de prémix : les 2 kilos de Kevin');
/* ---------- 9. commande pour demain ---------- */
egal([Q.vl.commande, Q.vl.commandes.map(c => [c.id, c.date]), vl(Q).some(t => t.commande)], [null, [['A', iso(T0 + JOUR)], ['B', iso(T0 + JOUR)]], false], 'rien de changé aujourd\'hui');
a('08:00', 1); egal(etat(g), [['VL1', 'A', T1], ['VL2', 'B', T2]], 'le lendemain : VL1 et VL2');

/* ---------- 10. anciennes lignes sans numéro (serveur d'avant, puis le neuf) ---------- */
g = base({version: 'd20bf41'}); vm.runInContext(cp.execFileSync('git', ['show', 'd20bf41:apps-script/Commande.gs'], {cwd: F.RACINE, encoding: 'utf8'}), g.G);
env(g, K, 'commander', cmd({id: 'v1'})); a('08:10'); env(g, K, 'commander', cmd({id: 'v2', lignes: C2}));
g.charger(['apps-script/Melangeuse.gs', 'apps-script/Commande.gs']);
egal(etat(g).filter(x => x[1] !== 'auto'), [[etat(g)[0][0], 'v2', T2]], 'sans numéro : la dernière du jour seule');
jour(g, [mel('n2', 2, C3)]); egal(etat(g), [['VL1', 'v2', T2], ['VL2', 'n2', T3]], 'l\'ancienne est au rang 1, la nouvelle n° 2 s\'ajoute');
env(g, K, 'commander', cmd({id: 'n1', numero: 1, lignes: C1})); egal(etat(g), [['VL1', 'n1', T1], ['VL2', 'n2', T3]], 'un n° 1 neuf remplace l\'ancienne');
env(g, K, 'commander', {id: 'n1', annule: true}); egal(etat(g), [['VL', 'n2', T3]], 'annulé : l\'ancienne ne revient pas');

/* ---------- 11. la part des box ---------- */
const prep = (p, x) => g.executer(`JSON.stringify(mel_autrePrepa_(${JSON.stringify(x)}, ${p}))`);
const X = {vaches: 12, jours: 2, kg: 600, paille: 30, zeo: 6, parBox: [{box: 2, vaches: 5, kg: 265}, {box: 3, vaches: 7, kg: 371}]};
let A = JSON.parse(prep(600, X)); egal([A.nom, A.paille, A.zeo, A.melangeMin, A.parBox.map(b => b.kg)], ['les box 2 et 3', 30, 6, 3, [265, 371]], 'autreLot : paille, ZeoBooster, par box, 3 min');
A = JSON.parse(prep(500, X)); egal([A.paille, A.zeo, A.parBox.map(b => b.kg), A.parBox.reduce((s, b) => s + b.kg, 0)], [25, 5, [221, 309], 530], '500 kg gardés sur 600 : paille et ZeoBooster au prorata, les box suivent, total juste');
A = JSON.parse(prep(600, {vaches: 8, jours: 2, kg: 600})); egal(A, {code: 'PREPA', nom: 'Prépa vêlage', kg: 600, vaches: 8, jours: 2}, 'Prepa.gs d\'avant : comme avant');

console.log(`commandes_jour_gs_test : ${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
