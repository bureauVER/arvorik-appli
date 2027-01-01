/* v0.6.4 – corriger ou annuler une pesée de la mélangeuse, côté serveur (Api.gs + Melangeuse.gs, faux services Google).
   Données INVENTÉES. Vérifie : ajout de lignes seulement (la pesée d'origine reste intacte), même correction reçue deux fois = une
   ligne, correction arrivée avant sa pesée, annuler puis repeser = compté une fois, pesée envoyée le lendemain = datée du bon jour,
   limite de colonnes de la feuille (39 sur 39, agrandie à 66), marque d'un téléphone 0.6.3, fin (origine, auge), versions,
   et, pour le téléphone en ligne (1f4bb75), mêmes réponses que le serveur en ligne sauf la 2e mélangeuse : plus de report
   (consignes-refonte, décision 2 ; contrat V2 § c). Comparé au code 1f4bb75 si git l'a.
   Usage : node tests/corriger_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
const F = require('./faux_google');
let nOk = 0, nKo = 0, nSaute = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const egal = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' : ' + JSON.stringify(a) + ' au lieu de ' + JSON.stringify(b)));
/* horloge figée : même instant pour les deux serveurs comparés (le stock à l'auge baisse avec l'heure) et pour le test.
   Autre heure : ARV_HEURE=2026-12-25T23:58:00 node tests/corriger_gs_test.js */
const VraieDate = Date, T0 = new VraieDate(process.env.ARV_HEURE || '2026-12-22T10:00:00').getTime();
function figer(V) { const D = function (...a) { return a.length ? new V(...a) : new V(T0); }; D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; return D; }
Date = figer(VraieDate);   // eslint-disable-line no-global-assign
/* contrat V2 § a : les 19 colonnes de la refonte, à la fin, après les 47 en ligne */
const COLS_V2 = ['mode_calcul', 'total_demande_kg', 'objectif_fin', 'reste_nord_h', 'reste_sud_h', 'reste_confirme_kg', 'plafond_prevu_kg', 'plafond_max_kg', 'kg_nord', 'kg_sud',
  'origine_norme', 'heure_estimee', 'date_saisie_reelle', 'cible_depart_kg', 'ms_figee_pct', 'version_ration', 'source_ration', 'auteur', 'commande_id'];
/* avant elles : 4 colonnes en ligne (0.6.4), puis les 4 de la photo lue deux fois (base de la refonte, pas encore en ligne) */
const COLS_064 = ['marque', 'origine', 'auge_avant', 'auge_chauffe'], COLS_LOT3 = ['confiance', 'cas', 'lu_tel_kg', 'nb_aliments'];
const p2 = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const L = 'CLELEA00000000000001', JOUR = 864e5;
const FICHIERS = ['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs'];
const AUJ = iso(new Date());

/* une base neuve ; code : 'neuf' ou une version git */
function base(version, colonnes) {
  const g = F.creer({colonnes: colonnes || 26});
  g.G.Date = figer(vm.runInContext('Date', g.G));
  if (!version) g.charger(FICHIERS);
  else FICHIERS.forEach(f => vm.runInContext(cp.execFileSync('git', ['show', version + ':' + f], {cwd: F.RACINE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}), g.G, {filename: version + '/' + f}));
  g.props.API_CLES = JSON.stringify({[L]: {prenom: 'Léa', role: 'chauffeur', actif: true}});
  g.personnes([{prenom: 'Léa', role: 'chauffeur'}]);
  const kev = '{prenom: "Kevin", role: "kevin"}';
  g.executer(`ecrireReglageApi_(${kev}, "acces.semaine_test", "non", "", "acces"); ecrireReglageApi_(${kev}, "melangeuse.prepa_mode", "vl", "", "melangeuse"); ecrireReglageApi_(${kev}, "melangeuse.vl_max_ajuste_kg", "10500", "", "melangeuse")`);
  /* feuille en service inventée */
  const ss = g.G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
  const o = require('./alim_feuille_fictive')();
  Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
  return g;
}
const pesee = (o = {}) => ({_ecriture: true, _id: 'p' + Math.random(), _cree: Date.now(), _envoi: Date.now(), id: 'CH1', tournee: 'VL', ordre: 1, code: 'A902', aliment: 'Ensilage de maïs', lot: '',
  cible: 3000, lu: 3010, saisi: 3010, net: 3010, ecart: 0.3, horsTolerance: false, tolerance: 2, lecture: 'net', corrige: false, heure: '07:15', photo: {base64: 'AAAA', type: 'image/jpeg'}, raison: '', exemple: 'poids lu', ration: 'auto', ...o});
const fin = (o = {}) => ({_ecriture: true, _id: 'f' + Math.random(), _cree: Date.now(), _envoi: Date.now(), id: 'CH1', tournee: 'VL', date: AUJ, debut: '07:10', finChargement: '07:40', fin: '08:00', debutDistribution: '07:50', horsTolerance: 0,
  ration: 'auto', repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: 100}, jours: 1, lignes: [{code: 'A902', aliment: 'Ensilage de maïs', net: 3010, ms: 35}], etapes: [{etape: 'Distribuer aux VL', heure: '08:00'}], ...o});
const charg = g => { const d = g.feuilles.Chargements ? g.feuilles.Chargements.d : [[]]; return d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]]))); };
const faits = g => JSON.parse(JSON.stringify(g.executer(`mel_vlFaitsJour_({histoRations: []}, "Europe/Paris", "${AUJ}", [{code: "A902", aliment: "Ensilage de maïs", kgBrut: 30}, {code: "A901", aliment: "Paille", kgBrut: 1}])`)));

/* ---------- 1. corriger : une ligne de plus, l'origine intacte, une seule fois ---------- */
let g = base(), r = g.appel(L, 'melangeuse.pesee', pesee());
ok(r.ok && r.recu === true && !r.deja, 'pesée reçue : ' + JSON.stringify(r));
egal(r.versions, {api: '0.7.2', melangeuse: '0.7.2'}, 'versions {api, melangeuse}'); ok(r.version === '0.7.2', 'version 0.7.2');
egal(Array.from(g.executer('MEL_ENT_CHARG')).slice(39), COLS_064.concat(COLS_LOT3, COLS_V2), 'après les 39 : les 8 d\'avant, puis les 19 du contrat V2 § a, à la fin');
egal(g.executer('MEL_ENT_CHARG.slice(0, 39).join().length') > 0 && g.executer('MEL_ENT_CHARG[38]'), 'autre_lot_kg', 'les 39 premières ne bougent pas');
const origine = JSON.stringify(g.feuilles.Chargements.d[1]);
const c1 = {...pesee(), n: 1, annule: false, net: 2400, saisi: 2400, marque: 'tapé', exemple: 'poids tapé'};
r = g.appel(L, 'melangeuse.corriger', {...c1, _id: 'a'}); ok(r.ok && r.recu === true && !r.deja, 'correction reçue : ' + JSON.stringify(r));
r = g.appel(L, 'melangeuse.corriger', {...c1, _id: 'b'}); ok(r.ok && r.recu === true && r.deja === true, 'même n, autre envoi : {recu, deja}');
egal(charg(g).map(o => o.type + ' ' + o.id_chargement + ' ' + o.pese_net_kg), ['aliment CH1#1 3010', 'correction CH1#1#1 2400'], 'une seule ligne « correction » en plus');
ok(charg(g)[1].photo && charg(g)[1].marque === 'tapé' && charg(g)[1].cible_kg === 3000 && charg(g)[1].ordre === 1, 'correction : photo, marque, cible et ordre gardés');
egal(JSON.stringify(g.feuilles.Chargements.d[1]), origine, 'la pesée d\'origine reste intacte');
ok(!g.appel(L, 'melangeuse.corriger', {...c1, _id: 'c', n: 0}).ok && !g.appel(L, 'melangeuse.corriger', {...c1, _id: 'd', n: undefined}).ok && !g.appel(L, 'melangeuse.corriger', {...c1, _id: 'e', n: 2, net: ''}).ok, 'sans n, n = 0 ou sans poids : refusé, rien d\'écrit');

/* ---------- 2. compté une fois ---------- */
r = g.appel(L, 'melangeuse.pesee', pesee({ordre: 2, code: 'A901', aliment: 'Paille', net: 110, cible: 100}));
r = g.appel(L, 'melangeuse.corriger', {id: 'CH1', ordre: 2, n: 1, annule: true, tournee: 'VL', code: 'A901', aliment: 'Paille', _ecriture: true, _id: 'an1'});
ok(r.ok && r.recu && charg(g).pop().type === 'annulation' && charg(g).pop().pese_net_kg === 0, 'annulation (sans poids ni cible) : acceptée, 0 kg');
g.appel(L, 'melangeuse.fin', fin());
egal(faits(g)[0].kg, {A902: 2400, A901: 0}, 'maïs corrigé et paille annulée : dernière version seulement');
r = g.appel(L, 'melangeuse.corriger', {...pesee({ordre: 2, code: 'A901', aliment: 'Paille', net: 95, cible: 100}), n: 2, annule: false});
egal([faits(g)[0].kg, faits(g)[0].total], [{A902: 2400, A901: 95}, 2495], 'annuler puis repeser : compté une fois (2 400 + 95)');
g.appel(L, 'melangeuse.pesee', pesee({ordre: 3, net: 500}));
egal(faits(g)[0].kg.A902, 2900, 'même aliment chargé à deux endroits de la liste : les deux comptent');

/* correction arrivée AVANT sa pesée, et versions reçues dans le désordre */
g = base();
r = g.appel(L, 'melangeuse.corriger', {...pesee({net: 2500}), n: 2, annule: false}); ok(r.ok && r.recu, 'correction arrivée avant la pesée : acceptée');
g.appel(L, 'melangeuse.corriger', {...pesee({net: 9999}), n: 1, annule: false});
r = g.appel(L, 'melangeuse.pesee', pesee()); ok(r.ok && r.recu && !r.deja, 'la pesée arrive ensuite : écrite aussi');
g.appel(L, 'melangeuse.fin', fin());
egal(faits(g)[0].kg, {A902: 2500}, 'la plus grande version gagne, pas la dernière arrivée');
/* lignes sans le format <id>#<ordre> (reprises à la main) : additionnées comme avant */
egal(g.executer('mel_dernieresVersions_([{type: "aliment", id_chargement: "R1"}, {type: "aliment", id_chargement: "R1"}, {type: "fin", id_chargement: "R1#fin"}]).length'), 3, 'lignes reprises à la main : aucune n\'est écartée');

/* ---------- 3. dates ---------- */
g = base();
const hier = Date.now() - JOUR;
g.appel(L, 'melangeuse.pesee', pesee({_cree: hier, _envoi: Date.now()}));
g.appel(L, 'melangeuse.pesee', pesee({ordre: 2, _cree: hier, _envoi: undefined}));
g.appel(L, 'melangeuse.corriger', {...pesee({_cree: hier}), n: 1});
egal(faits(g), [], 'les pesées d\'hier ne comptent pas dans la mélangeuse d\'aujourd\'hui');
g.appel(L, 'melangeuse.pesee', pesee({ordre: 3, _cree: undefined, _envoi: undefined}));
g.appel(L, 'melangeuse.pesee', pesee({ordre: 4, _cree: Date.now() + 5 * JOUR, _envoi: Date.now() + 5 * JOUR}));
g.appel(L, 'melangeuse.pesee', pesee({ordre: 5, _cree: Date.now() + 5 * JOUR, _envoi: undefined}));
const J1 = iso(new Date(hier));
egal(charg(g).map(o => String(o.date).replace(/^'/, '')), [J1, J1, J1, AUJ, AUJ, AUJ], 'envoyée le lendemain : datée du jour du geste ; sans _cree, ou horloge du téléphone fausse : jour du serveur');
egal(charg(g)[0].heure, "'07:15", 'heure de la pesée : celle du téléphone');

/* ---------- 4. limite de colonnes : onglet existant de 39 colonnes sur 39 ---------- */
g = base();
const sh = g.G.SpreadsheetApp.getActive().insertSheet('Chargements').largeur(39), ent39 = Array.from(g.executer('MEL_ENT_CHARG')).slice(0, 39);
sh.d.push(ent39.slice()); const vieille = ent39.map((e, i) => 'v' + i); sh.d.push(vieille.slice());
let leve = false; try { sh.getRange(1, 40).setValue('x'); } catch (e) { leve = true; } ok(leve, 'la fausse feuille refuse la colonne 40 sur 39');
r = g.appel(L, 'melangeuse.pesee', pesee()); ok(r.ok && r.recu, 'pesée acceptée sur l\'onglet de 39 colonnes : ' + (r.erreur || 'oui'));
egal([sh.getMaxColumns(), sh.d[0].slice(38)], [66, ['autre_lot_kg'].concat(COLS_064, COLS_LOT3, COLS_V2)], 'feuille agrandie à 66 (47 + 19, contrat V2 § a), en-têtes à la suite, sans trou');
egal(sh.d[1], vieille, 'anciennes lignes intactes'); egal(charg(g)[1].marque, 'lu', 'marque écrite dans la nouvelle colonne');
g.appel(L, 'melangeuse.pesee', pesee({ordre: 2})); egal(sh.getMaxColumns(), 66, '2e pesée : la feuille ne grandit plus');
/* Google refuse d'agrandir : le poids est écrit quand même, et le journal le dit */
g = base(); { const s = g.G.SpreadsheetApp.getActive().insertSheet('Chargements').largeur(39); s.d.push(ent39.slice()); s.insertColumnsAfter = () => { throw new Error('refus'); };
  r = g.appel(L, 'melangeuse.pesee', pesee()); ok(r.ok && charg(g).length === 1 && charg(g)[0].pese_net_kg === 3010, 'agrandir impossible : le poids n\'est pas perdu');
  ok(g.journal().some(l => /colonnes manquantes|marque/.test(l.join(' '))), 'et le journal le dit'); }
g = base(); g.appel(L, 'melangeuse.pesee', pesee()); egal(g.feuilles.Chargements.getMaxColumns(), 66, 'base neuve (onglet de 26 colonnes) : créé à la bonne largeur');

/* ---------- 5. marque ---------- */
g = base();
[{exemple: 'poids lu'}, {exemple: 'poids tapé'}, {exemple: 'poids tapé, sans photo'}, {exemple: ''}, {exemple: 'photo 3'}, {marque: 'tapé', exemple: 'poids lu'}].forEach((o, i) => g.appel(L, 'melangeuse.pesee', pesee({ordre: i + 1, ...o})));
egal(charg(g).map(o => o.marque), ['lu', 'tapé', 'tapé, sans photo', '', '', 'tapé'], 'marque : p.marque d\'abord, sinon tirée de « exemple » (téléphone 0.6.3)');
egal(charg(g)[0].exemple_choisi, 'poids lu', '« exemple_choisi » toujours écrit');

/* ---------- 6. fin ---------- */
g = base();
[{}, {augeAvant: 'un_peu', augeChauffe: true, origine: 'déclarée'}, {augeAvant: 'vide', augeChauffe: false}, {augeAvant: 'n\'importe quoi', augeChauffe: null}].forEach((o, i) => { r = g.appel(L, 'melangeuse.fin', fin({id: 'F' + i, ...o})); });
egal(charg(g).map(o => [o.origine, o.auge_avant, o.auge_chauffe]), [['pesée', '', ''], ['déclarée', 'un_peu', 'oui'], ['pesée', 'vide', 'non'], ['pesée', '', '']], 'fin : origine, auge_avant, auge_chauffe');
ok(r.ok && Array.isArray(r.tournees) && r.faits, 'fin : répond le plan, comme avant');
egal(g.executer('mel_vlCaps_()').capMax, 10500, 'plafond après erreur 10 500'); delete g.feuilles.Reglages; Object.keys(g.cache).forEach(k => delete g.cache[k]);
egal(g.executer('mel_vlCaps_()').capMax, 11000, 'plafond après erreur : 11 000 aussi sans réglage');

/* ---------- 7. le téléphone en ligne (1f4bb75) sur le serveur neuf ---------- */
/* ses envois : mêmes champs que champsPesee() et terminer() de modules/melangeuse.js à 1f4bb75 */
const tel = (o = {}) => pesee({seq: 1, marque: 'lu', exemple: 'poids lu', chauffeur: 'Léa', ...o});
const telFin = (o = {}) => fin({chauffeur: 'Léa', dureeChargementMin: 30, dureeMelangeMin: 5, dureeTotaleMin: 50, facteurRefus: 1, noteRefus: '', dureeDistributionMin: 10, pauseMin: '', autreLot: null,
  joursLots: {}, augeAvant: 'vide', augeChauffe: '', origine: 'pesée', lignes: [{ordre: 1, code: 'A902', aliment: 'Ensilage de maïs', lot: '', ms: 35, net: 3010}], ...o});
const r1 = x => Math.round(x * 10) / 10;
let vieux = null; try { vieux = base('1f4bb75', 200); } catch (e) { nSaute++; console.log('SAUTE  comparaison avec 1f4bb75 : ' + String(e.message).split('\n')[0]); }
if (vieux) {
  const neuf = base(null, 200), net = x => { const y = JSON.parse(JSON.stringify(x)); delete y.version; delete y.versions; delete y.heure; if (y.ms_alerte === null) delete y.ms_alerte; delete y.prete; if (Array.isArray(y.auges) && !y.auges.length) delete y.auges; if (y.vl) delete y.vl.heure; return y; };
  /* seule différence permise (décision 2, contrat V2 § c « Plus aucun report ») : la 2e mélangeuse VL, une fois la 1re finie */
  const sansMel2 = y => { const z = JSON.parse(JSON.stringify(y)); if (z.tournees) { delete z.tournees[1].pct; delete z.tournees[1].lignes; delete z.vl.deuxieme.kg; delete z.vl.melangeuses[1].total; } return z; };
  const envois = [['melangeuse.plan', {}], ['melangeuse.pesee', tel({_id: 'x1'})], ['melangeuse.pesee', tel({_id: 'x1'})], ['melangeuse.pesee', tel({_id: 'x2'})],
    ['melangeuse.pesee', tel({_id: 'x3', ordre: 2, marque: '', exemple: '', _envoi: undefined})], ['melangeuse.pesee', tel({_id: 'x4', ordre: 3, net: 'abc'})], ['melangeuse.pesee', tel({_id: 'x5', ordre: 0})], ['melangeuse.pesee', tel({_id: 'x6', ordre: 4, cible: ''})],
    ['melangeuse.fin', telFin({_id: 'x7'})], ['melangeuse.fin', telFin({_id: 'x8'})], ['melangeuse.bouses', {_ecriture: true, _id: 'x9', niveau: 'normales'}], ['melangeuse.plan', {}], ['refus.jour', {}]];
  let nReport = 0;
  envois.forEach(([a, d], i) => {
    const n = net(neuf.appel(L, a, d)), v = net(vieux.appel(L, a, d)), apres = i >= 8 && !!n.tournees;
    if (!apres) return egal(JSON.stringify(n), JSON.stringify(v), `téléphone en ligne, appel ${i + 1} (${a}) : même réponse`);
    nReport++;
    egal(JSON.stringify(sansMel2(n)), JSON.stringify(sansMel2(v)), `téléphone en ligne, appel ${i + 1} (${a}) : même réponse hors 2e mélangeuse`);
    /* ses kilos : le reste à charger, dans les proportions de la ration (base inventée), maïs compris */
    const reste = n.vl.resteACharger, bt = n.vl.base.reduce((s, b) => s + b.kgBrut, 0), m2 = n.tournees[1];
    const veut = n.vl.ordre.map(o => n.vl.base.find(b => b.cle === o.cle)).map(b => [b.code, r1(reste * b.kgBrut / bt)]).filter(l => l[1] > 0.5);
    /* à 0,6 kg près par aliment : le serveur arrondit et fait tomber la somme juste */
    const juste = m2.lignes.length === veut.length && veut.every(([c, x], k) => m2.lignes[k].code === c && Math.abs(m2.lignes[k].cible - x) <= 0.6), somme = m2.lignes.reduce((s, l) => s + l.cible, 0);
    ok(juste && Math.abs(somme - reste) <= 0.5, `appel ${i + 1} : 2e mélangeuse sans report, proportions de la ration ${JSON.stringify(m2.lignes.map(l => [l.code, l.cible]))}, somme ${r1(somme)} pour ${reste}`);
    egal([n.vl.deuxieme.kg, n.vl.melangeuses[1].total, m2.pct], [reste, reste, Math.round(reste / (n.vl.vaches * bt) * 1000) / 1000], `appel ${i + 1} : son total est le reste à charger`);
    ok(reste === v.vl.resteACharger && !v.tournees[1].lignes.some(l => l.code === 'A902') && m2.lignes.some(l => l.code === 'A902'),
      `appel ${i + 1} : même reste que le serveur en ligne, qui, lui, reportait (plus de maïs dans sa 2e mélangeuse)`);
  });
  egal(nReport, 4, 'la comparaison après la fin a bien porté sur 4 réponses');
  /* Chargements : rien d'effacé ni de changé dans les 43 colonnes en ligne ; les neuves (4 de la photo, 19 du contrat) sont à part */
  const cols = g2 => charg(g2).map(o => { const x = {...o}; ['horodatage', 'photo'].concat(COLS_LOT3, COLS_V2).forEach(k => delete x[k]); return x; });
  egal(cols(neuf), cols(vieux), 'mêmes lignes dans Chargements sur les 43 colonnes en ligne');
  egal([vieux.feuilles.Chargements.d[0].length, neuf.feuilles.Chargements.d[0].slice(0, 43)], [43, vieux.feuilles.Chargements.d[0]], 'les 43 en-têtes en ligne ne bougent pas, les neufs sont à la suite');
  egal(neuf.feuilles.Consommations_jour.d.map(l => l.slice(0, 15)), vieux.feuilles.Consommations_jour.d.map(l => l.slice(0, 15)), 'et mêmes lignes dans Consommations_jour');
}
console.log(`corriger_gs_test : ${nOk} OK, ${nKo} ECHEC, ${nSaute} sauté`);
process.exit(nKo ? 1 : 0);
