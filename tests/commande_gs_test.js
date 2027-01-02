/* v0.6.7 – commande de Kevin, mélangeuse déclarée, pluie, heures (Api.gs + Refus.gs + Melangeuse.gs + Commande.gs, faux services Google).
   Données INVENTÉES. L'horloge est figée et avance quand le test le dit (à('09:10')). Usage : node tests/commande_gs_test.js
   Autre jour : ARV_HEURE=2026-12-25T08:00:00 (l'heure doit rester entre 07:00 et 09:00). Partie 9 : comparaison avec le serveur
   d'avant (8d53f8b = v0.6.6) sur 100 appels d'un téléphone 0.6.4. */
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

/* ---------- 1. commande posée → le chauffeur la reçoit comme une tournée normale ---------- */
let g = base(); g.appel(L, 'melangeuse.chauffeur', {_ecriture: true, _id: 'cj', prenom: 'Léa', }); let P0 = plan(g), r;
ok(P0.ok && P0.vl.mode === 'semaine' && !P0.vl.commande && !P0.vl.commandes && !P0.vl.pluie && vl(P0).every(t => !t.commande), 'sans commande : rien de plus dans le plan (que vl.reperes)');
r = env(g, K, 'commander', cmd()); ok(r.ok && r.recu === true && r.deja === false && r.tournees, 'commande reçue, le plan revient : ' + (r.erreur || ''));
let P1 = plan(g), t = vl(P1).find(x => !x.faitAilleurs);
egal(trier(kgT(t)), trier(att(C1)), 'le chauffeur a les kilos de Kevin, au dixième');
egal([t.calcul, t.lots, t.commande.id, t.commande.par, t.plafond, t.plafondMax], ['appli', ['VL_BREHAND'], 'cmd-1', 'Kevin', 10000, 11000], 'une tournée VL normale, avec commande {id, par, heure}');
egal(Object.keys(t).filter(k => k !== 'commande'), Object.keys(vl(P0)[0]), 'mêmes champs qu\'une tournée normale');
egal([P1.vl.commande.id, P1.vl.commande.total, P1.vl.commande.tournee, P1.vl.commande.attend, P1.vl.commande.depart, P1.vl.commande.equilibre], ['cmd-1', 3291.1, t.id, false, {type: 'poids', cle: 'A902', kg: 2160}, {etat: 'vert'}], 'vl.commande : tout revient à l\'écran de Kevin');
egal([P1.vl.semaine[0].mels[0], P1.vl.melangeuses[0].total], [3291, 3291], 'ses kilos comptent dans la semaine');
ok(P1.vl.semaine.slice(0, 7).reduce((s, j) => s + j.kgVL, 0) > 0.85 * P0.vl.semaine.slice(0, 7).reduce((s, j) => s + j.kgVL, 0) && P1.vl.semaine[1].kgVL + P1.vl.semaine[0].kgVL >= P0.vl.semaine[0].kgVL, 'la semaine rattrape ce que la petite mélangeuse ne donne pas');
egal([P1.prete && P1.prete.tournee, P1.prete && P1.prete.sure], [t.id, true], '« prête » : sûre, c\'est Kevin qui l\'a faite');

/* même id deux fois ; une autre commande ; annulation */
r = env(g, K, 'commander', cmd()); egal([r.ok, r.deja, lignes(g, 'Commandes_melangeuse').length], [true, true, 1], 'même id deux fois : une seule ligne');
const C2 = LG(100, 3000, 1150, 300, 26); a('08:10'); env(g, K, 'commander', cmd({id: 'cmd-2', lignes: C2, total: tot(C2)}));
egal([plan(g).vl.commande.id, lignes(g, 'Commandes_melangeuse').length], ['cmd-2', 2], 'la dernière du jour gagne, la première reste écrite');
r = env(g, K, 'commander', {id: 'cmd-1', annule: true}); egal([r.ok, plan(g).vl.commande.id], [true, 'cmd-2'], 'annuler l\'ancienne ne touche pas la nouvelle');
r = env(g, K, 'commander', {id: 'cmd-2', annule: true}); let r2 = env(g, K, 'commander', {id: 'cmd-2', annule: true});
egal([r.ok, r2.deja, lignes(g, 'Commandes_melangeuse').map(x => x.type)], [true, true, ['commande', 'commande', 'annulée', 'annulée']], 'annulée : une ligne en plus, rien d\'effacé');
{ const Q = plan(g), s = base(), Z = plan(s); egal([Q.vl.commande, Q.tournees, Q.vl.semaine], [undefined, Z.tournees, Z.vl.semaine], 'annulée : le plan normal revient, mot pour mot'); }
/* annulation arrivée avant la commande (deux téléphones, réseau) */
g = base(); env(g, K, 'commander', {id: 'cmd-9', annule: true}); env(g, K, 'commander', cmd({id: 'cmd-9'})); ok(!plan(g).vl.commande, 'annulation arrivée avant sa commande : elle reste annulée');

/* ---------- 2. refus : rien n'est écrit ---------- */
g = base();
refus(env(g, L, 'commander', cmd()), /Seul Kevin/, 'un chauffeur ne commande pas'); refus(env(g, P, 'commander', cmd()), /Seul Kevin/, 'un salarié non plus');
refus(env(g, P, 'commander', {id: 'cmd-1', annule: true}), /Seul Kevin/, 'un salarié n\'annule pas');
/* V2 (décision 1 du 28/12) : une commande passe jusqu'à 11 000 kg (réglage vl_max_ajuste_kg), plus 10 000 */
const gros = LG(212, 7563.7, 2509.7, 656, 58.7); refus(env(g, K, 'commander', cmd({lignes: gros, total: tot(gros)})), /Trop lourd.*11000/, tot(gros) + ' kg : refusé');
g.executer(`ecrireReglageApi_(${KEV}, "melangeuse.vl_max_kg", "10500", "", "melangeuse")`); refus(env(g, K, 'commander', cmd({lignes: gros, total: tot(gros)})), /Trop lourd.*11000/, 'le réglage « préparer » (10 500) ne change pas le maximum');
g.executer(`ecrireReglageApi_(${KEV}, "melangeuse.vl_max_kg", "10000", "", "melangeuse")`);
refus(env(g, K, 'commander', cmd({total: 3500})), /Le total ne va pas/, 'total faux'); refus(env(g, K, 'commander', cmd({total: undefined})), /Total/, 'sans total');
refus(env(g, K, 'commander', cmd({lignes: C1.concat({cle: 'X', aliment: 'Betterave', kg: 0, ms: 20})})), /Aliment inconnu : Betterave/, 'aliment inconnu');
refus(env(g, K, 'commander', cmd({lignes: C1.concat(C1[0])})), /deux fois/, 'aliment en double'); refus(env(g, K, 'commander', cmd({lignes: C1.map((x, i) => i ? x : {...x, kg: -5})})), /Paille/, 'poids négatif');
refus(env(g, K, 'commander', cmd({lignes: [], total: 0})), /Aucun aliment/, 'vide'); refus(env(g, K, 'commander', cmd({prepaKg: 5000})), /plus grande/, 'prépa plus grosse que la mélangeuse');
refus(env(g, K, 'commander', cmd({id: ''})), /sans numéro/, 'sans id'); refus(env(g, K, 'commander', cmd({id: 'a#b'})), /sans numéro/, 'id avec #');
refus(env(g, K, 'commander', cmd({date: iso(DEBUT - JOUR)})), /aujourd'hui/, 'pour hier'); refus(env(g, K, 'commander', cmd({date: '2026-13-45'})), /illisible/, 'date fausse');
ok(!g.feuilles.Commandes_melangeuse, 'rien d\'écrit');
{ const l = LG(212, 7563.3, 2509.7, 656, 59); egal([tot(l), env(g, K, 'commander', cmd({lignes: l, total: 11000})).ok], [11000, true], '11 000 kg juste : accepté'); }
/* remplaçant hors de la ration des vaches, mais connu de la ferme (foin de la ration des génisses) */
{ g = base(); const l = LG(0, 2160, 826, 216, 19.1).concat({cle: 'A907', code: 'A907', aliment: 'n\'importe quel nom', kg: 70, ms: 88}); r = env(g, K, 'commander', cmd({lignes: l})); t = vl(plan(g))[0];
  egal([r.ok, t.lignes.find(x => x.code === 'A907').aliment, t.lignes.some(x => x.code === 'A901')], [true, 'Foin', false], 'paille remplacée par du foin : accepté, nom de la ferme'); }

/* ---------- 3. chargement et commande : qui passe avant ---------- */
g = base(); a('08:30'); pes(g, 'CH1', LG(110, 3400), '08:31'); a('08:40'); r = env(g, K, 'commander', cmd()); let Q = plan(g);
egal(vl(Q).map(x => [x.id, !!x.commande]), [['VL1', false], ['VL2', true]], 'commande pendant un chargement : elle vaut pour la suivante');
egal([Q.vl.commande.attend, Q.vl.commande.tournee, trier(kgT(vl(Q)[1]))], [true, 'VL2', trier(att(C1))], 'et l\'écran de Kevin peut le dire (attend)');
{ const s = base(); a('08:40'); proche(tot(vl(Q)[0].lignes.map(l => ({kg: l.cible}))), tot(vl(plan(s))[0].lignes.map(l => ({kg: l.cible}))), 1, 'celle en cours garde ses kilos'); }
const FAITE = LG(110, 3400, 1300, 340, 30); a('09:20'); finir(g, 'CH1', FAITE, '08:29', '09:15'); Q = plan(g);
egal([vl(Q).filter(x => x.faitAilleurs).length, Q.vl.commande.attend, vl(Q).find(x => x.commande).id], [1, false, 'VL2'], 'la 1re finie : la commande est la prochaine');
a('09:30'); pes(g, 'CH2', C1, '09:31', 'VL2'); Q = plan(g); egal([Q.vl.commande.id, Q.vl.commande.attend], ['cmd-1', false], 'en train d\'être chargée : toujours là');
a('10:00'); finir(g, 'CH2', C1, '09:29', '09:58', 'VL2'); Q = plan(g); ok(!Q.vl.commande && vl(Q).every(x => !x.commande) && vl(Q).filter(x => x.faitAilleurs).length === 2, 'chargée (vieux téléphone, sans lien) : la commande est finie, elle ne revient pas');
/* nouveau téléphone : le chargement dit quelle commande il a faite */
g = base(); a('08:30'); env(g, K, 'commander', cmd()); a('08:50'); finir(g, 'CH3', C1, '08:35', '08:50', 'VL', {commande: 'cmd-1'}); egal([plan(g).vl.commande, lignes(g, 'Commandes_melangeuse').pop().type, lignes(g, 'Commandes_melangeuse').pop().id_chargement], [undefined, 'faite', 'CH3'], 'fin avec « commande » : ligne « faite »');
/* commencée avec la 1re commande, sans réseau, pendant que Kevin en fait une autre : la 2e reste à faire */
g = base(); a('08:30'); env(g, K, 'commander', cmd()); a('08:35'); env(g, K, 'commander', cmd({id: 'cmd-2', lignes: C2, total: tot(C2)})); a('09:00'); finir(g, 'CH4', C1, '08:40', '09:00', 'VL', {commande: 'cmd-1'}); ok(!plan(g).vl.commande, 'UN NUMÉRO = UNE MÉLANGEUSE : l\'ancienne version chargée fait le n° 1, plus rien à charger'); ok(plan(g, K).vl.avertissements.indexOf('VL 1 a été chargée avec les kilos d\'avant ton changement.') >= 0, 'Kevin est prévenu'); ok(!plan(g, L).vl.avertissements.some(x => /avant ton changement/.test(x)), 'pas montré au chauffeur');
/* oubliée le lendemain ; posée la veille pour demain */
g = base(); env(g, K, 'commander', cmd()); a('07:30', 1); ok(!plan(g).vl.commande, 'commande d\'hier pas faite : oubliée le lendemain');
g = base(); const demain = iso(DEBUT + JOUR); env(g, K, 'commander', cmd({date: demain})); Q = plan(g); egal([Q.vl.commande, Q.vl.commandes.length, Q.vl.semaine[1].mels[0], vl(Q).some(x => x.commande)], [null, 1, 3291, false], 'pour demain : dans la semaine, pas chez le chauffeur aujourd\'hui');
a('07:30', 1); Q = plan(g); egal([Q.vl.commande && Q.vl.commande.id, !!vl(Q)[0].commande], ['cmd-1', true], 'le lendemain : chez le chauffeur');
/* envoi en retard */
g = base(); r = env(g, K, 'commander', {...cmd({date: undefined}), _cree: T0 - JOUR}); ok(r.ok && !r.vl.commande, 'commande faite hier, envoyée ce matin : gardée, pas chargée');
/* refus du matin notés après : elle reste */
g = base(); env(g, K, 'commander', cmd()); a('08:20'); g.appel(P, 'refus.enregistrer', {_ecriture: true, _id: 'rf', id: 'RF1', lot: 'VL_BREHAND', kgRestant: 1500, chauffe: 'non', cas: 3, fin: '13:00', resteMin: 280, consigne: 'x'}); egal(plan(g).vl.commande.id, 'cmd-1', 'refus notés après la commande : elle reste');

/* ---------- 4. part de la prépa ---------- */
g = base(); const due = plan(g).vl.prepa.kg; ok(due > 0 && vl(plan(g))[0].autreLot.kg === due, 'prépa à donner aujourd\'hui : ' + due + ' kg');
r = env(g, K, 'commander', cmd()); ok(!vl(r)[0].autreLot && r.vl.avertissements.some(x => /Prépa vêlage : à donner/.test(x)), 'commande sans part de prépa : suivie, et c\'est dit');
env(g, K, 'commander', cmd({id: 'cmd-p', prepaKg: 400})); t = vl(plan(g))[0]; egal([t.autreLot.kg, t.lots, Math.round(tot(t.lignes.map(l => ({kg: l.cible}))))], [400, ['VL_BREHAND', 'PREPA'], 3291], 'part de prépa de Kevin : 400 kg, comprise dans le total');
env(g, K, 'commander', cmd({id: 'cmd-q', prepaKg: undefined})); egal(vl(plan(g))[0].autreLot.kg, due, 'part pas dite : celle calculée comme avant');

/* ---------- 5. déclarer ---------- */
g = base(); a('10:00'); const dec = {id: 'dec-1', date: iso(T0), heure: '09:15', lignes: FAITE, auge: 'un_peu', chauffe: false}, PA = plan(g);
r = env(g, L, 'declarer', dec); ok(r.ok && r.recu && !r.deja, 'déclarée : ' + (r.erreur || ''));
let ch = lignes(g, 'Chargements').filter(x => /^dec-1/.test(x.id_chargement)), fin = ch.find(x => x.type === 'fin');
egal([ch.length, ch.filter(x => x.type === 'aliment').map(x => [x.id_chargement, x.code_ferme, x.pese_net_kg])], [6, FAITE.map((x, i) => ['dec-1#' + (i + 1), x.code, x.kg])], 'une ligne par aliment + la ligne « fin »');
egal([fin.origine, fin.auge_avant, fin.auge_chauffe, fin.debut_distribution, fin.pese_net_kg, fin.tournee, fin.chauffeur, fin.photo], ['déclarée', 'un_peu', 'non', "'09:15", 5180, 'VL', 'Léa', ''], 'fin : origine, auge, heure, total');
let co = lignes(g, 'Consommations_jour').filter(x => x.id_chargement === 'dec-1'); egal([co.length, co.reduce((s, x) => s + x.kg_brut_charge, 0), co[0].source, co[0].ms_pct], [5, 5180, 'appli mélangeuse (déclarée)', 88], 'Consommations_jour : par aliment, source « déclarée »');
r = env(g, L, 'declarer', dec); egal([r.ok, r.deja, lignes(g, 'Chargements').filter(x => /^dec-1/.test(x.id_chargement)).length, lignes(g, 'Consommations_jour').filter(x => x.id_chargement === 'dec-1').length], [true, true, 6, 5], 'même id deux fois : une seule fois');
/* la 2e mélangeuse du jour : la même qu'après une mélangeuse pesée dans l'appli */
{ const s = base(); a('09:15'); pes(s, 'CH1', FAITE, '08:40'); finir(s, 'CH1', FAITE, '08:39', '09:15'); a('10:00');
  const x = env(g, K, 'vljour', {nb: 2}), y = env(s, K, 'vljour', {nb: 2}), A = vl(x).find(z => !z.faitAilleurs), B = vl(y).find(z => !z.faitAilleurs);
  egal(kgT(A), kgT(B), '2e mélangeuse du jour : mêmes kilos, aliment par aliment, qu\'après une mélangeuse pesée');
  const J = x.vl.total, bt = 51.8, brut = {A901: 1.1, A902: 34, A903: 13, A904: 3.4, A906: 0.3}; FAITE.forEach(f => proche(kgT(A)[f.code] + f.kg, J * brut[f.code] / bt, 1, 'jour complet juste pour ' + f.aliment)); }
r = g.appel(K, 'melangeuse.semaine', {du: iso(T0), au: iso(T0)}); egal([r.compte.declaree, r.jours[0].chargements[0].etiquette, r.jours[0].chargements[0].total, r.jours[0].chargements[0].heure], [1, 'déclarée', 5180, '09:15'], 'la semaine de Kevin : « déclarée »');
env(g, L, 'corriger', {id: 'dec-1', ordre: 2, n: 1, tournee: 'VL', code: 'A902', aliment: 'Ensilage de maïs', net: 3000, saisi: 3000, marque: 'tapé'}); egal(plan(g).vl.melangeuses[0].total, 4780, 'une mélangeuse déclarée se corrige comme une autre');
/* hier ; un aliment hors de la ration ; commande faite comme prévu ; coupure au milieu */
r = env(g, K, 'declarer', {...dec, id: 'dec-h', date: iso(DEBUT - JOUR), heure: '16:00'}); egal([r.ok, lignes(g, 'Chargements').filter(x => x.id_chargement === 'dec-h#fin')[0].tournee, plan(g).vl.melangeuses.filter(x => x.fait).length], [true, 'VL2', 1], 'déclarée pour hier : 2e d\'hier, pas comptée aujourd\'hui');
g = base(); env(g, K, 'commander', cmd({prepaKg: 300})); a('10:00'); const foin = LG(0, 3400, 1300, 340, 30).concat({cle: 'A907', code: 'A907', aliment: 'Foin', kg: 110, ms: 88});
r = env(g, L, 'declarer', {...dec, id: 'dec-c', lignes: foin, commande: 'cmd-1'}); egal([r.ok, r.vl.commande, r.vl.melangeuses[0].total, lignes(g, 'Commandes_melangeuse').pop().type], [true, undefined, 5180, 'faite'], 'commande déclarée faite ; le foin hors ration compte dans le total');
egal(lignes(g, 'Consommations_jour').filter(x => x.id_chargement === 'dec-c' && x.code_lot === 'PREPA').length, 5, 'et la part de prépa de la commande est notée');
g = base(); a('10:00'); g.executer('var FIN0 = mod_melangeuse_fin_; mod_melangeuse_fin_ = function () { throw new Error("coupure"); }'); r = env(g, L, 'declarer', dec); g.executer('mod_melangeuse_fin_ = FIN0'); r2 = env(g, L, 'declarer', dec);
function compteDec() { return lignes(g, 'Chargements').filter(x => /^dec-1/.test(x.id_chargement)).length; }
egal([r.ok, r2.ok, compteDec(), lignes(g, 'Consommations_jour').filter(x => x.id_chargement === 'dec-1').length], [false, true, 6, 5], 'coupure au milieu puis renvoi : rien en double, rien ne manque');
const nCh = g.feuilles.Chargements.d.length;
refus(env(g, L, 'declarer', {...dec, id: 'd2', heure: ''}), /quelle heure/, 'sans heure'); refus(env(g, L, 'declarer', {...dec, id: 'd2', heure: '18:00'}), /pas encore passée/, 'heure à venir'); refus(env(g, L, 'declarer', {...dec, id: 'd2', date: iso(DEBUT + JOUR)}), /déjà faite/, 'demain');
refus(env(g, L, 'declarer', {...dec, id: 'd2', lignes: LG(1000, 12000)}), /Trop lourd/, '13 000 kg'); refus(env(g, L, 'declarer', {...dec, id: 'd2', lignes: [{aliment: 'Betterave', kg: 5}]}), /inconnu/, 'aliment inconnu'); refus(env(g, L, 'declarer', {...dec, id: 'd2', total: 9999}), /Le total ne va pas/, 'total faux'); refus(env(g, L, 'declarer', {...dec, id: 'd2', auge: 'pleine'}), /Auge/, 'auge');
egal(g.feuilles.Chargements.d.length, nCh, 'refusée : rien d\'écrit');
/* trop d'un aliment dans la 1re : la 2e ne passe jamais 10 000 kg */
g = base(); a('10:00'); env(g, L, 'declarer', {...dec, lignes: LG(3000, 2000, 0, 0, 0)}); r = env(g, K, 'vljour', {nb: 2}); g.executer(`ecrireReglageApi_(${KEV}, "melangeuse.vl_max_kg", "2000", "", "melangeuse")`); ok(vl(plan(g)).filter(x => !x.faitAilleurs).every(x => tot(x.lignes.map(l => ({kg: l.cible}))) <= 2005), 'un aliment trop chargé avant : la suivante reste sous le plafond');

/* ---------- 6. pluie ---------- */
g = base(); g.executer(`mel_ajouter_(MEL_MS, MEL_ENT_MS, {horodatage: new Date(), date: "'2026-12-01", code_ferme: "A903", ms_pct: 30})`); const ms0 = JSON.stringify(g.feuilles.MS_fourrages.d), B0 = plan(g).vl.base.find(x => x.code === 'A902');
r = env(g, K, 'pluie', {code: 'A902', baisse: 2}); let b = r.vl.base.find(x => x.code === 'A902');
egal([r.ok, B0.ms, b.ms, b.kgMS], [true, 35, 33, 12], 'pluie −2 : maïs à 33 %, mêmes kg de matière sèche'); proche(b.kgBrut, 12 / 0.33, 0.001, 'kilos bruts recalculés');
egal(r.vl.pluie, [{cle: 'A902', code: 'A902', aliment: 'Ensilage de maïs', baisse: 2, ms: 33, msNormale: 35, par: 'Kevin', heure: '08:00'}], 'vl.pluie'); ok(r.vl.avertissements.some(x => /Pluie.*33 %.*35 %/.test(x)), 'et c\'est dit');
r = env(g, K, 'pluie', {code: 'A902', baisse: 2}); egal([r.deja, lignes(g, 'MS_pluie').length], [true, 1], 'deux fois la même : une ligne');
env(g, K, 'pluie', {code: 'A902', baisse: '0,5'}); egal(plan(g).vl.base.find(x => x.code === 'A902').ms, 34.5, '« 0,5 » à la place de 2 : la dernière gagne, on n\'ajoute pas');
r = env(g, K, 'pluie', {code: 'A902', baisse: 0}); egal([r.vl.pluie, r.vl.base.find(x => x.code === 'A902')], [undefined, B0], '0 : retour à l\'analyse');
env(g, K, 'pluie', {code: 'A902', baisse: 1}); egal(plan(g).vl.base.find(x => x.code === 'A902').ms, 34, 'remise à −1');
egal([JSON.stringify(g.feuilles.MS_fourrages.d), lignes(g, 'MS_pluie').map(x => x.baisse_points)], [ms0, [2, 0.5, 0, 1]], 'MS_fourrages intact, tout est dans MS_pluie');
a('07:00', 1); egal([plan(g).vl.base.find(x => x.code === 'A902'), plan(g).vl.pluie], [B0, undefined], 'le lendemain : oubliée');
r = env(g, K, 'pluie', {code: 'A902', baisse: 2, _cree: T0 - JOUR}); ok(r.ok && !r.vl.pluie, 'baisse d\'hier arrivée ce matin : ignorée');
refus(env(g, L, 'pluie', {code: 'A902', baisse: 1}), /Seul Kevin/, 'un chauffeur ne change pas la matière sèche'); refus(env(g, K, 'pluie', {code: 'A903', baisse: 1}), /seulement pour les maïs/, 'herbe : non'); refus(env(g, K, 'pluie', {code: 'A902', baisse: 5}), /Baisse/, '5 points : non'); refus(env(g, K, 'pluie', {code: 'A902'}), /Baisse/, 'sans baisse'); refus(env(g, K, 'pluie', {code: 'ZZZ', baisse: 1}), /pas dans la ration/, 'autre aliment');
/* une commande garde ses kilos quand la pluie arrive après */
g = base(); env(g, K, 'commander', cmd()); r = env(g, K, 'pluie', {code: 'A902', baisse: 2}); egal(trier(kgT(vl(r)[0])), trier(att(C1)), 'pluie après la commande : ses kilos ne bougent pas'); ok(r.vl.avertissements.some(x => /changée depuis la mélangeuse préparée/.test(x)), 'et c\'est dit');

/* ---------- 7. les heures : hier, auge vide, demain ---------- */
g = base(); P0 = plan(g); egal([P0.vl.reperes.hier.heure, P0.vl.reperes.hier.kg, P0.vl.reperes.hier.donnee, P0.vl.reperes.augeVide.donnee, P0.vl.reperes.demain.donnee, P0.vl.reperes.nb.portee], ['09:30', 5900, false, false, false, ''], 'vl.reperes : ce que l\'écran montre en haut');
egal(P0.vl.reperes.augeVide.heure, '08:00', 'auge vide d\'après les refus (2 h à 6 h)');
r = env(g, L, 'vljour', {augeVide: '11:00'}); proche(r.vl.stock.heures, 3, 0.05, 'auge vide à 11 h, dit à 8 h : 3 h de ration'); egal([r.vl.reperes.augeVide, r.vl.stock.jusqua], [{heure: '11:00', joursPlus: 0, donnee: true}, '11:00'], 'et l\'écran le montre');
a('09:00'); proche(plan(g).vl.stock.heures, 2, 0.05, 'une heure après : 2 h'); r = env(g, L, 'vljour', {augeVide: '08:30'}); egal(r.vl.stock.kg, 0, 'vide depuis 8 h 30 : plus rien');
r = env(g, L, 'vljour', {augeVide: 'auto'}); egal([r.vl.reperes.augeVide.donnee, r.vl.stock.kg], [false, 0], 'auto : retour aux refus');
{ const s = base(); a('09:00'); env(s, L, 'vljour', {augeVide: '11:00'}); a('09:20'); g.appel(P, 'refus.jour'); s.appel(P, 'refus.enregistrer', {_ecriture: true, _id: 'rq', id: 'RQ', lot: 'VL_BREHAND', kgRestant: 100, chauffe: 'non', cas: 3, fin: '09:50', resteMin: 30, consigne: 'x'}); proche(plan(s).vl.stock.heures, 0.5, 0.05, 'refus notés APRÈS : ils gagnent'); }
{ const s = base(); a('08:00'); const m = plan(s).vl.semaine[0].kgVL; r = env(s, L, 'vljour', {augeVide: '12:00'}); ok(r.vl.semaine.slice(0, 2).reduce((x, j) => x + j.kgVL, 0) !== P0.vl.semaine.slice(0, 2).reduce((x, j) => x + j.kgVL, 0) || r.vl.semaine[0].kgVL !== m, 'auge vide plus tard : les kilos de la semaine suivent'); a('08:00', 1); ok(!plan(s).vl.reperes.augeVide.donnee, 'le lendemain : oubliée'); }
/* hier : change l'appétit mesuré quand la distribution tombe d'un côté ou de l'autre d'un refus, et la ration qui reste sans refus */
{ const s = base({nuit: false}); a('08:00', -1); finir(s, 'H1', LG(100, 3700, 1400, 370, 30), '07:20', '08:00'); a('08:00'); const x = plan(s), y = env(s, L, 'vljour', {debutVeille: '14:00'}); ok(y.vl.stock.kg > x.vl.stock.kg + 500, 'hier à 14 h au lieu de 8 h : il reste plus à l\'auge (' + x.vl.stock.kg + ' → ' + y.vl.stock.kg + ' kg)'); egal([y.vl.reperes.hier.heure, y.vl.reperes.hier.donnee], ['14:00', true], 'hier : l\'heure donnée est montrée');
  proche(y.vl.stock.kg - x.vl.stock.kg, 6 * y.vl.C, 25, '6 h de ration de plus, exactement'); const z = env(s, L, 'vljour', {debutVeille: 'auto'}); egal([z.vl.stock.kg, z.vl.reperes.hier.heure], [x.vl.stock.kg, '08:00'], 'auto : l\'heure enregistrée revient'); }
{ const s = base({nuit: false}); r = env(s, L, 'vljour', {debutVeille: '09:00'}); ok(r.ok && r.vl.avertissements.some(x => /déclare-la/.test(x)), 'heure d\'hier sans mélangeuse enregistrée : c\'est dit'); }
g = base(); r = env(g, L, 'vljour', {demain: '08:00'}); egal([r.vl.semaine[1].heure, r.vl.reperes.demain.heure, r.vl.reperes.demain.donnee], ['08:00', '08:00', true], 'demain à 8 h : la semaine suit');
{ const x = env(g, L, 'vljour', {demain: '15:00'}); ok(x.vl.semaine[0].kgVL > r.vl.semaine[0].kgVL + 500, 'demain plus tard : plus de kilos aujourd\'hui (' + r.vl.semaine[0].kgVL + ' → ' + x.vl.semaine[0].kgVL + ')'); }
env(g, L, 'vljour', {demain: '08:00'}); a('07:00', 1); Q = plan(g); egal([Q.vl.semaine[0].heure, Q.vl.reperes.aujourdhui], ['08:00', {heure: '08:00', donnee: true}], 'le lendemain, l\'heure annoncée hier est gardée'); r = env(g, L, 'vljour', {mel1: 'auto'}); ok(!r.vl.reperes.aujourdhui.donnee, 'sauf si on remet « auto »');
refus(env(g, L, 'vljour', {augeVide: '25:00'}), /Heure invalide/, 'heure fausse');

/* ---------- 8. 1 ou 2 distributions : aujourd'hui, ou tous les jours ---------- */
g = base(); const nbs = x => x.vl.semaine.slice(0, 7).map(j => j.nb), pr = P0.vl.semaine.slice(0, 7).map(j => j.premix);
r = env(g, K, 'vljour', {nb: 2, portee: 'jour'}); egal([nbs(r)[0], r.vl.reperes.nb.portee], [2, 'jour'], '2 aujourd\'hui'); a('08:00', 1); egal(plan(g).vl.reperes.nb.portee, '', 'le lendemain : oublié');
g = base(); r = env(g, K, 'vljour', {nb: 2, portee: 'toujours'}); egal([nbs(r), r.vl.reperes.nb.portee, r.vl.reperes.nb.toujours], [pr.map(x => x ? 1 : 2), 'toujours', 2], '2 tous les jours, sauf les jours de Plémy (1)');
ok(r.vl.semaine.every(j => j.nb < 2 || j.mels[1] >= 1) && vl(r).every(x => x.lignes.length), '2 distributions : jamais une mélangeuse de 0 kg (' + r.vl.semaine[0].mels.join(' + ') + ')');
a('08:00', 2); Q = plan(g); egal([Q.vl.reperes.nb.portee, nbs(Q)[0]], ['toujours', 2], 'deux jours après : toujours là');
r = env(g, K, 'vljour', {nb: 1}); egal([nbs(r)[0], nbs(r)[2]], [1, 2], '1 aujourd\'hui seulement (vieux téléphone, sans portée) : les autres jours restent à 2');
env(g, K, 'vljour', {nb: 'auto', portee: 'toujours'}); a('08:00', 7); egal(plan(g).vl.reperes.nb, {valeur: plan(g).vl.nb, choisi: false, portee: '', toujours: null}, '« auto » pour toujours : l\'appli choisit de nouveau');
g = base(); r = env(g, K, 'vljour', {nb: 1, portee: 'toujours'}); egal(nbs(r), [1, 1, 1, 1, 1, 1, 1], '1 tous les jours'); ok(!r.vl.avertissements.some(x => /Même avec 2/.test(x)), 'jamais « même avec 2 mélangeuses »');
refus(env(g, L, 'vljour', {nb: 2, portee: 'toujours'}), /C'est Kevin/, 'un chauffeur ne change pas tous les jours'); refus(env(g, K, 'vljour', {portee: 'toujours'}), /d'abord 1 ou 2/, 'portée sans nombre'); refus(env(g, K, 'vljour', {nb: 2, portee: 'mois'}), /tous les jours/, 'portée inconnue');

/* feuilles à la largeur maximale : VL_jour d'avant (20 colonnes sur 20), Chargements 39 sur 39 */
g = base({nuit: false}); { const sh = g.G.SpreadsheetApp.getActive().insertSheet('VL_jour').largeur(20); sh.appendRow(g.executer('MEL_ENT_VLJOUR.slice(0, 20)')); r = env(g, K, 'vljour', {augeVide: '10:00', nb: 2, portee: 'toujours'}); egal([r.ok, sh.d[0].slice(-2), sh.d[1].length], [true, ['auge_vide', 'portee'], 22], 'VL_jour pleine : agrandie avant les 2 colonnes');
  const c = g.G.SpreadsheetApp.getActive().insertSheet('Chargements').largeur(39); c.appendRow(g.executer('MEL_ENT_CHARG.slice(0, 39)')); a('10:00'); r = env(g, L, 'declarer', dec); egal([r.ok, c.d.length, c.d[0].length], [true, 7, 66], 'Chargements pleine (39 sur 39) : déclarée quand même'); }
/* réglages coupés, fichier absent */
g = base(); g.executer(`ecrireReglageApi_(${KEV}, "melangeuse.vl_planning", "jour", "", "melangeuse")`); refus(env(g, K, 'commander', cmd()), /planning de la semaine est coupé/, 'mode « jour » : refusé au lieu d\'être perdu');
g = base({sansFichier: true}); Q = plan(g); ok(Q.ok && Q.vl.mode === 'semaine' && !Q.vl.reperes, 'Commande.gs pas encore copié : le plan marche comme avant'); refus(env(g, K, 'commander', cmd()), /Action inconnue/, 'et la commande dit « Action inconnue »');
/* 9 jours, une commande par jour possible : jamais plus de 10 000 kg, jamais d'exception */
for (let j = 0; j < 7; j++) { T0 = DEBUT + j * JOUR; g = base(); [LG(20, 700, 270, 70, 6), C1, C2, LG(212, 6563.3, 2509.7, 656, 59)].forEach((l, i) => { const x = env(g, K, 'commander', cmd({id: 'j' + i, lignes: l, total: tot(l), prepaKg: i % 2 ? undefined : 0})); if (!x.ok || x.vl.erreur || x.vl.semaine[0].mels[0] !== Math.round(tot(l)) || !vl(x)[0].commande || x.vl.semaine.some(s => s.mels.some(m => m > 10000))) ok(false, 'jour ' + j + ', commande ' + i + ' : ' + JSON.stringify(x.erreur || x.vl.erreur || x.vl.semaine[0].mels)); }); }
ok(true, '7 jours de la semaine × 4 commandes, de 1 066 à 10 000 kg'); T0 = DEBUT;

/* ---------- 8 ter. une mélangeuse arrêtée avec des aliments qui manquent n'est pas « faite » ---------- */
{ const deb = o => { const s = base(o); s.appel(K, 'melangeuse.chauffeur', {_ecriture: true, _id: 'cj', prenom: 'Paul'}); return s; }, F5 = {sur: 5};
  let s = deb(); const neuf = plan(s); a('08:05'); pes(s, 'P1', FAITE.slice(0, 1), '08:05', 'VL', F5); a('08:25'); let x = plan(s);
  egal([x.prete.commencee, x.vl.pasFinies], [{id: 'P1', par: 'Léa', heure: '08:05'}, undefined], 'dernière pesée il y a 20 min : « déjà commencée », comme avant');
  a('08:55'); x = plan(s); egal([vl(x).filter(t => t.faitAilleurs).length, x.prete.tournee, vl(x).length], [0, vl(neuf)[0].id, vl(neuf).length], '50 min après, 1 aliment sur 5 : pas « faite », le plan garde sa mélangeuse');
  egal(x.prete.commencee, {id: 'P1', par: 'Léa', heure: '08:05', pasFinie: {n: 1, sur: 5, kg: FAITE[0].kg}}, 'la carte de la suivante le sait');
  ok(x.vl.avertissements.some(t => t.includes('Mélangeuse de Léa, commencée à 8 h 05 : pas finie (1 aliment sur 5, ' + FAITE[0].kg + ' kg)')), 'et Kevin le lit : ' + x.vl.avertissements.find(t => /pas finie/.test(t)));
  pes(s, 'P2', FAITE, '08:56', 'VL', F5); a('09:20'); finir(s, 'P2', FAITE, '08:56', '09:15'); x = plan(s); egal([x.vl.pasFinies, vl(x).filter(t => t.faitAilleurs).length, x.vl.avertissements.some(t => /pas finie/.test(t))], [undefined, 1, false], 'une autre est distribuée après : on n\'en parle plus');
  s = deb(); a('08:05'); pes(s, 'P1', FAITE, '08:05', 'VL', F5); a('08:55'); egal(vl(plan(s)).filter(t => t.faitAilleurs).length, 1, 'tous les aliments, « Terminé » oublié : faite, comme avant');
  s = deb(); a('08:05'); pes(s, 'P1', FAITE.slice(0, 1), '08:05'); a('08:55'); egal(vl(plan(s)).filter(t => t.faitAilleurs).length, 1, 'vieux téléphone (il ne dit pas combien d\'aliments) : comme avant');
  s = deb(); env(s, K, 'commander', cmd({id: 'kj'})); a('08:10'); pes(s, 'P1', C1.slice(0, 2), '08:10', 'VL', F5); a('09:00'); x = plan(s); egal([x.vl.commande.id, x.vl.commande.attend, vl(x)[0].commande.id, x.prete.commencee.pasFinie.n], ['kj', false, 'kj', 2], 'la commande de Kevin arrêtée en route : toujours à charger, et la carte dit « pas finie »');
  s = deb(); a('08:05'); pes(s, 'P1', FAITE.slice(0, 2), '08:05', 'VL', F5); env(s, L, 'corriger', {id: 'P1', ordre: 1, n: 1, annule: true, tournee: 'VL', aliment: 'Paille', sur: 5}); a('08:55'); egal(plan(s).prete.commencee.pasFinie, {n: 1, sur: 5, kg: FAITE[1].kg}, 'pesée annulée : pas comptée');
}

/* ---------- 8 quater. après « Terminé », Kevin corrige un aliment déclaré ---------- */
{ const s = base({nuit: false}); a('09:00'); pes(s, 'D', FAITE.slice(0, 1), '08:40', 'VL', {marque: 'déclaré', sur: 5}); pes(s, 'Dx', [], '08:40'); FAITE.slice(1).forEach((x, i) => env(s, L, 'pesee', {id: 'D', tournee: 'VL', ordre: i + 2, code: x.code, aliment: x.aliment, cible: x.kg, net: x.kg, saisi: x.kg, heure: '08:4' + i, marque: 'lu', sur: 5}));
  finir(s, 'D', FAITE, '08:40', '08:55', 'VL', {autreLot: {code: 'PREPA', kg: 518}, joursLots: {PREPA: 2}, animauxLots: {VL_BREHAND: 100, PREPA: 8}});
  const sem = () => s.appel(K, 'melangeuse.semaine', {du: iso(DEBUT), au: iso(DEBUT)}).jours[0].chargements[0], kc = (lot) => Math.round(lignes(s, 'Consommations_jour').filter(x => x.id_chargement === 'D' && x.code_ferme === 'A901' && (!lot || x.code_lot === lot)).reduce((t, x) => t + x.kg_brut_charge, 0) * 10) / 10;
  let c = sem(); const tot0 = tot(FAITE), P0 = FAITE[0]; egal([c.id, c.declare, c.declares, c.total, kc()], ['D', [{ordre: 1, aliment: 'Paille', kg: P0.kg, n: 1}], 1, tot0, P0.kg], '« La semaine » dit QUEL aliment est déclaré');
  egal(plan(s).vl.melangeuses[0].declares, [{aliment: 'Paille', kg: P0.kg}], 'et l\'écran de Kevin aussi');
  const avant = {ch: JSON.stringify(s.feuilles.Chargements.d), co: JSON.stringify(s.feuilles.Consommations_jour.d)}, fix = o => env(s, K, 'corriger', {apresFin: true, id: 'D', ordre: 1, n: 1, net: 60, ...o});
  refus(env(s, L, 'corriger', {apresFin: true, id: 'D', ordre: 1, n: 1, net: 60}), /seul Kevin/, 'le chauffeur ne corrige pas après « Terminé »'); refus(fix({id: 'ZZ'}), /pas retrouvée/, 'mélangeuse inconnue'); refus(fix({ordre: 9}), /pas retrouvée/, 'aliment inconnu'); refus(fix({net: 'abc'}), /Poids/, 'poids illisible');
  a('08:00', 1); r = fix({}); c = sem(); egal([r.ok, r.deja, c.total, c.declare, c.corriges, c.tapes, kc(), kc('PREPA')], [true, false, tot0 - 50, undefined, 1, 0, 60, 6], 'corrigé le lendemain, 110 → 60 kg : « La semaine » et Consommations_jour suivent, part de la prépa comprise');
  ok(JSON.stringify(s.feuilles.Chargements.d).startsWith(avant.ch.slice(0, -1)) && JSON.stringify(s.feuilles.Consommations_jour.d).startsWith(avant.co.slice(0, -1)), 'des lignes en plus, rien de changé ni d\'effacé');
  const u = lignes(s, 'Chargements').pop(), w = lignes(s, 'Consommations_jour').pop(); egal([u.type, u.id_chargement, String(u.date).replace("'", ''), u.origine, u.pese_net_kg, w.source, String(w.date).replace("'", '')], ['correction', 'D#1#1', iso(DEBUT), 'après fin', 60, 'correction de Kevin', iso(DEBUT)], 'écrites à la date de la mélangeuse');
  egal(plan(s).vl.melangeuses.filter(x => x.fait).length, 0, 'et pas comptée comme une mélangeuse d\'aujourd\'hui'); const n0 = s.feuilles.Consommations_jour.d.length;
  r = fix({}); egal([r.ok, r.deja, s.feuilles.Consommations_jour.d.length], [true, true, n0], 'renvoyée : une seule fois'); s.feuilles.Consommations_jour.d.length = n0 - 2; r = fix({}); egal([r.deja, kc()], [true, 60], 'coupure entre les deux écritures, puis renvoi : Consommations_jour est complété');
  r = fix({n: 2, net: 200}); egal([r.ok, kc(), sem().total], [true, 200, tot0 + 90], 'corrigé une 2e fois, à la hausse'); refus(fix({n: 1, net: 5}), /déjà été corrigé/, 'numéro dépassé : refusé, rien n\'est perdu en silence'); }

/* ---------- 8 bis. saisie trafiquée : une commande chargée ne revient pas, une commande pas chargée ne disparaît pas ---------- */
{ const etat = P => [P.ok, (P.vl.commandes || []).map(c => c.id), vl(P).map(t => [t.id, !!t.faitAilleurs, !!t.commande]), P.vl.melangeuses.map(x => x.total), vl(P).map(t => t.pct)];
  const deux = () => { const s = base(); env(s, K, 'commander', cmd({id: 'kj'})); env(s, K, 'commander', cmd({id: 'kd', date: iso(DEBUT + JOUR)})); return s; }, ids = s => (plan(s).vl.commandes || []).map(c => c.id);
  const essai = (nom, f) => { const s = deux(); f(s, nom); const x = plan(s); return JSON.stringify(etat(x)).split(nom).join('NOM'); };
  [['chargée après la commande, sans lien', (s, w) => { a('09:20'); finir(s, w, C1, '08:29', '09:15'); }], ['pesées seulement', (s, w) => { a('08:30'); pes(s, w, C1, '08:31'); }], ['liée à une commande qui n\'existe pas', (s, w) => { a('09:20'); finir(s, 'F7', C1, '08:29', '09:15', 'VL', {commande: w}); }]].forEach(([titre, f]) => {
    const bon = essai('ordinaire', f), faux = ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty'].filter(w => essai(w, f) !== bon);
    ok(!faux.length && !/null/.test(bon), `numéro piégé, ${titre} : même plan qu'avec un numéro ordinaire` + (faux.length ? ' ; cassé par ' + faux.join(', ') : '')); });
  const reste = (titre, f, attendu = ['kj', 'kd']) => { const s = deux(); a('09:20'); const r = f(s); egal([r.ok, ids(s)], [true, attendu], titre); return s; };
  let s = reste('fin vide reliée à la commande du jour : elle reste à charger', s => finir(s, 'V1', [], '08:29', '09:15', 'VL', {commande: 'kj'}));
  s.executer('journalTamponViderApi_()'); ok(JSON.stringify(s.journal()).includes('elle reste à charger'), 'et c\'est au journal');
  reste('fin vide sans numéro : pareil', s => finir(s, 'V1', [], '08:29', '09:15'));
  reste('fin vide reliée à celle de demain : pareil', s => finir(s, 'V1', [], '08:29', '09:15', 'BOX3', {commande: 'kd'}));
  reste('pleine, mais reliée à celle de demain : c\'est celle d\'aujourd\'hui qui est faite, demain reste', s => finir(s, 'V1', C1, '08:29', '09:15', 'VL', {commande: 'kd'}), ['kd']);
  reste('« déclarée » 1 kg avec le numéro de la commande : elle reste', s => env(s, L, 'declarer', {id: 'D1', heure: '09:00', lignes: LG(1), commande: 'kj'}));
  reste('chargée à moitié au moins : faite', s => finir(s, 'V1', C1.map(x => ({...x, kg: x.kg * 0.6})), '08:29', '09:15', 'VL', {commande: 'kj'}), ['kd']);
  reste('numéro de commande inventé : la commande chargée est faite quand même', s => finir(s, 'V1', C1, '08:29', '09:15', 'VL', {commande: 'zzz'}), ['kd']);
  s = deux(); a('09:20'); s.executer(`(function () { for (var i = 0; i < 450; i++) mel_ajouter_(CMD_ONGLET, CMD_ENT, {horodatage: new Date(), date: "'${iso(DEBUT)}", heure: "'09:20", prenom: "Paul", id: "zzz", type: "faite", id_chargement: "Z" + i}); })()`);
  egal(ids(s), ['kj', 'kd'], '450 fausses lignes « faite » : les commandes ne sortent pas de la lecture'); }

/* ---------- 9. téléphone 0.6.4 : 100 appels normaux, mêmes réponses qu'avant (sauf vl.reperes, nouveau) ----------
   V2 : deux différences voulues, et elles seules. (a) Plus de report (décision 2 : la mélangeuse suivante garde les proportions de la
   ration) : les kg par aliment des tournées VL changent, leur somme non (à 10 kg près), les totaux à 5 kg près. (b) « BOX2 » et « BOX3 »
   ajoutés aux lots de ration.ms (contrat V2 § c). */
let v = null; try { v = base({version: AVANT}); } catch (e) { nSaute++; console.log('SAUTE  comparaison avec ' + AVANT + ' : ' + String(e.message).split('\n')[0]); }
if (v) {
  const n = base(); n.executer(`ecrireReglageApi_(${KEV}, "melangeuse.vl_max_ajuste_kg", "10500", "", "melangeuse")`); let gr = 20261226, diff = 0, nb = 0; const al = () => { gr = (gr * 1103515245 + 12345) % 2147483648; return gr / 2147483648; }, un = l => l[Math.floor(al() * l.length)];
  const net = x => { const y = JSON.parse(JSON.stringify(x)); delete y.version; delete y.versions; if (y.vl) delete y.vl.reperes; if (y.prete) delete y.prete.commencee; delete y.commencees; if (Array.isArray(y.auges) && !y.auges.length) delete y.auges; return JSON.stringify(y); };
  const etapes = []; for (let j = 0; j < 5; j++) { const id = 'S' + j, d = al() * 0.1 + 0.95, l = LG(110, 3400, 1300, 340, 30).map(x => ({...x, kg: Math.round(x.kg * d)}));
    etapes.push([j, '07:10', P, 'refus.enregistrer', {id: 'R' + j, lot: 'VL_BREHAND', kgRestant: 300, chauffe: un(['oui', 'non']), cas: 3, fin: '09:00', resteMin: un([60, 110, 200]), consigne: 'x'}], [j, '07:20', K, 'melangeuse.plan', {}], [j, '07:30', L, 'melangeuse.vljour', un([{ajustH: 1}, {vaches: 105}, {nb: 2}, {heures: 20}, {dixT: 1}, {mel1: '09:30'}])], [j, '07:40', L, 'melangeuse.plan', {}]);
    l.forEach((x, i) => etapes.push([j, '08:0' + i, L, 'melangeuse.pesee', {id, tournee: 'VL', ordre: i + 1, code: x.code, aliment: x.aliment, cible: x.kg, net: x.kg, saisi: x.kg, lu: x.kg, heure: '08:0' + i}]));
    etapes.push([j, '08:10', L, 'melangeuse.corriger', {id, ordre: 2, n: 1, tournee: 'VL', code: 'A902', aliment: 'Ensilage de maïs', net: 3300, saisi: 3300}], [j, '08:15', L, 'melangeuse.plan', {}],
      [j, '08:40', L, 'melangeuse.fin', {id, tournee: 'VL', date: iso(DEBUT + j * JOUR), debut: '08:00', finChargement: '08:10', fin: '08:40', debutDistribution: '08:20', repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: 100}, lignes: l.map(x => ({code: x.code, aliment: x.aliment, net: x.kg, ms: x.ms})), autreLot: j % 2 ? null : {code: 'PREPA', kg: 300}, origine: 'pesée', augeAvant: 'vide'}],
      [j, '08:45', K, 'melangeuse.plan', {}], [j, '09:00', K, 'melangeuse.vljour', un([{mel2Quand: 'soir', mel2Heure: '17:00', nb: 2}, {nb: 'auto', ajustH: 'auto'}, {pctForce: 105}])], [j, '09:05', K, 'melangeuse.ordre', {ordre: ['A902', 'A901']}], [j, '09:10', L, 'refus.jour', {avecVL: true}], [j, '09:15', K, 'melangeuse.semaine', {}],
      [j, '09:20', L, 'melangeuse.bouses', {niveau: un(['liquides', 'normales']), raison: 'x'}], [j, '09:30', K, 'ration.ms', {code: 'A903', fourrage: 'Herbe', ms: un([29, 30, 31]), msVigueur: 30}], [j, '10:00', K, 'melangeuse.plan', {}]); }
  const sommeVL = y => (y.tournees || []).filter(t => /^VL/.test(t.id)).map(t => t.lignes.reduce((z, l) => z + l.cible, 0));
  const voulu = (y, z) => { if (y.lots && !Array.isArray(y.lots)) { delete y.lots.BOX2; delete y.lots.BOX3; }
    const s = [sommeVL(y), sommeVL(z)]; let bon = s[0].length === s[1].length && s[0].every((v, k) => Math.abs(v - s[1][k]) <= 10);
    const pres = (p, q, t) => p && q && Math.abs(p[t] - q[t]) <= 5 && (q[t] = p[t], true);
    (y.tournees || []).forEach((t, k) => { const u = (z.tournees || [])[k]; if (!u || !/^VL/.test(t.id) || t.lignes.length !== u.lignes.length) return; if (Math.abs(t.pct - u.pct) <= 0.002) u.pct = t.pct; u.lignes.forEach((l, m) => { if (l.code === t.lignes[m].code) l.cible = t.lignes[m].cible; }); });
    if (y.vl && z.vl) { if (y.vl.deuxieme) pres(y.vl.deuxieme, z.vl.deuxieme, 'kg'); (y.vl.melangeuses || []).forEach((m, k) => pres(m, (z.vl.melangeuses || [])[k], 'total')); }
    return bon; };
  let sommes = 0;
  etapes.forEach(([j, h, cle, act, d], i) => { a(h, j); const e = act.split('.')[1], q = /plan|jour$|semaine/.test(e) && e !== 'vljour' ? d : {_ecriture: true, _id: 'n' + i, _cree: T0, _envoi: T0, ...d}, rv = v.appel(cle, act, q), rn = n.appel(cle, act, q); nb++;
    if (rn.lots && !Array.isArray(rn.lots)) { delete rn.lots.BOX2; delete rn.lots.BOX3; }
    if (!voulu(rv, rn)) sommes++;
    const x = net(rv), y = net(rn);
    if (x !== y) { diff++; if (diff < 4) { let k = 0; while (x[k] === y[k]) k++; console.log('  écart ' + i + ' ' + act + ' : ' + x.slice(k - 60, k + 80) + '\n     neuf : ' + y.slice(k - 60, k + 80)); } } });
  ok(nb >= 100 && diff === 0, `téléphone 0.6.4 : ${nb} appels sur 5 jours, ${diff} réponse différente (hors report et BOX2 / BOX3)`);
  egal(sommes, 0, 'kilos VL à charger : même somme qu\'avant, à 10 kg près');
  const sans = (s, nom) => JSON.stringify(s.feuilles[nom].d.map(l => l.slice(0, {VL_jour: 20, Chargements: 43}[nom]))); ['Chargements', 'Consommations_jour', 'VL_jour', 'Refus'].forEach(x => egal(sans(n, x) === sans(v, x), true, 'base identique : ' + x));
  ok(!n.feuilles.Commandes_melangeuse && !n.feuilles.MS_pluie, 'aucun onglet neuf tant que personne ne s\'en sert');
}
console.log(`commande_gs_test : ${nOk} OK, ${nKo} ECHEC, ${nSaute} sauté`); process.exit(nKo ? 1 : 0);
