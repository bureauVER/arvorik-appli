/* V2-T2 – mélangeuse, serveur, vague 2 (V2-S1, S2, S3) : vrais .gs, faux Google, horloge figée. Ration INVENTÉE (50 kg brut par vache).
   Attentes : CONTRAT-V2 § a et c, décisions de Kevin (points 1, 2, 11 à 19), § 5 des ordres. Usage : node tests/melangeuse_v2_gs_test.js
   Sert aussi de socle à preparer_gs_test.js et lots_v2_gs_test.js (require). AVANT=<commit> : le serveur d'avant pour la vieille base. */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), cp = require('child_process'), fs = require('fs'), path = require('path'), F = require('./faux_google'), fic = require('./alim_feuille_fictive');

let nOk = 0, nKo = 0;
const ok = (c, m, vu) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && vu !== undefined ? ' : ' + String(JSON.stringify(vu)).slice(0, 300) : '')); };
const egal = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, {obtenu: a, attendu: b});
const fin_ = nom => { console.log(`${nom} : ${nOk} OK, ${nKo} échec(s)`); process.exit(nKo ? 1 : 0); };
const partie = (nom, f) => { try { f(); } catch (e) { ok(false, nom + ' : arrêt en cours de route', String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); } };

const QUI = {kevin: ['CLEKEVIN000000000001', 'Kevin'], responsable: ['CLEREMI0000000000001', 'Rémi'], chauffeur: ['CLELEA00000000000001', 'Léa'], salarie: ['CLEPAUL0000000000001', 'Paul'], nutritionniste: ['CLENUTRI000000000001', 'Nora']};
const K = QUI.kevin[0], R = QUI.responsable[0], C = QUI.chauffeur[0], S = QUI.salarie[0], N = QUI.nutritionniste[0];
const VD = Date, AUJ = '2027-03-09';   // un mardi
let T0 = 0, nid = 0;
const p2 = n => String(n).padStart(2, '0');
const iso = (t = T0) => { const d = new VD(t); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const hm = () => p2(new VD(T0).getHours()) + ':' + p2(new VD(T0).getMinutes());
const a = (h, jour = AUJ) => { T0 = new VD(jour + 'T' + h + ':00').getTime(); };
const plusJ = (j, base = AUJ) => iso(new VD(base + 'T12:00:00').getTime() + j * 864e5);

/* code, nom, kg MS par vache, MS % → kg brut par vache : 2,5 · 2 · 1 · 20 · 2 · 16 · 6,5 = 50 */
const INV = [['A901', 'Foin inventé', 2, 80], ['A902', 'Orge inventée', 1.8, 90], ['A903', 'Minéral inventé', 0.9, 90], ['A904', 'Herbe inventée', 5, 25],
  ['A905', 'Soja inventé', 1.8, 90], ['A906', 'Maïs du bas inventé', 5.6, 35], ['A907', 'Maïs du haut inventé', 2.6, 40]];
const BRUT = {A901: 2.5, A902: 2, A903: 1, A904: 20, A905: 2, A906: 16, A907: 6.5};
const lignesVL = () => INV.map((x, i) => ({ordre: i + 1, code: x[0], aliment: x[1], type_valeur: 'kg_ms_vache', valeur: x[2], max_brut_kg: x[0] === 'A906' ? 16 : '', compense_par: x[0] === 'A906' ? 'A907' : '', ou: 'melangeuse', role: ''}));
const GS = ['Api', 'Assistant', 'Refus', 'Moteur', 'Aliments', 'RationRef', 'MelSource', 'Effectifs', 'Melangeuse', 'Commande', 'Prepa', 'Auge', 'Preparer', 'Lots', 'Historique', 'Bilan'];
const charger = (g, liste) => liste.forEach(n => { if (fs.existsSync(path.join(F.RACINE, 'apps-script', n + '.gs'))) g.charger(['apps-script/' + n + '.gs']); });

/* o : sans (fichiers non chargés), version (commit du serveur), ration (false : ancienne feuille seule), msSans (code sans MS), vaches */
function monde(o = {}) {
  a('06:00', '2027-03-01'); const g = F.creer({colonnes: 26}), V = vm.runInContext('Date', g.G), D = function (...z) { return z.length ? new V(...z) : new V(T0); };
  D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  if (o.version) ['Api', 'Refus', 'Melangeuse', 'Commande'].filter(n => { try { cp.execFileSync('git', ['cat-file', '-e', o.version + ':apps-script/' + n + '.gs'], {cwd: F.RACINE, stdio: 'ignore'}); return true; } catch (e) { return false; } }).forEach(n => vm.runInContext(cp.execFileSync('git', ['show', o.version + ':apps-script/' + n + '.gs'], {cwd: F.RACINE, encoding: 'utf8', maxBuffer: 1 << 26}), g.G, {filename: o.version + '/' + n}));
  else charger(g, GS.filter(n => !(o.sans || []).includes(n)));
  g.props.API_CLES = JSON.stringify(Object.fromEntries(Object.entries(QUI).map(([role, [cle, prenom]]) => [cle, {prenom, role, actif: true}])));
  g.personnes(Object.entries(QUI).map(([role, [, prenom]]) => ({prenom, role})));
  g.regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
  g.regler('acces.semaine_test', 'non'); g.regler('melangeuse.vl_heures_1', '09:30,11:00');
  const ss = g.G.SpreadsheetApp.create('Feuille de test'), f = fic(); g.props.MEL_SHEET_ID = ss.getId(); g.feuilleMel = ss;
  const l = v => { const r = new Array(11).fill(''); Object.keys(v).forEach(k => { r[k] = v[k]; }); return r; };
  /* ancienne feuille : mêmes codes, mais l'herbe à 4 kg MS (16 kg brut) au lieu de 5, pour voir d'où vient la ration */
  f.Ration_100 = [['Ration de base'], ['Aliment']].concat(INV.map(x => { const ms = x[0] === 'A904' ? 4 : x[2]; return l({0: x[1], 1: x[3] / 100, 6: ms, 7: ms * 100 / x[3], 10: x[0]}); }), [['TOTAL']]);
  f['Réglage vache'][0][1] = o.vaches || 150; f.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 0]]; f['Analyse MS'] = [['Fourrage']];
  Object.keys(f).forEach(n => { const sh = ss.insertSheet(n); f[n].forEach(x => sh.d.push(x.map(v => v && v.__d ? (/^1899/.test(v.__d) ? String(v.__d).slice(11, 16) : new V(v.__d)) : v))); });
  g.lignes = n => { const d = g.feuilles[n] ? g.feuilles[n].d : [[]]; return d.slice(1).map(r => Object.fromEntries((d[0] || []).map((e, i) => [e, r[i] === undefined ? '' : r[i]]))); };
  g.onglet = (nom, ent) => g.feuilles[nom] || (() => { const sh = g.G.SpreadsheetApp.getActive().insertSheet(nom); sh.appendRow(ent); return sh; })();
  g.vider = () => Object.keys(g.cache).forEach(k => delete g.cache[k]);
  g.lire = (cle, action, d = {}) => g.appel(cle, action, d);
  g.dire = (cle, action, d = {}) => g.appel(cle, action, {_ecriture: true, _id: 'e' + (++nid), _cree: T0, _envoi: T0, ...d});
  g.bien = (cle, action, d = {}) => { const r = g.dire(cle, action, d); if (!r.ok) throw new Error(action + ' : ' + r.erreur); return r; };
  g.plan = (cle = C) => { const r = g.appel(cle, 'melangeuse.plan'); if (!r.ok) throw new Error('plan : ' + r.erreur); return r; };
  if (o.ration !== false && !o.version) {
    INV.forEach(x => g.bien(K, 'aliments.ecrire', {code: x[0], nom: x[1], nomCourt: x[1].split(' ')[0], categorie: x[0] === 'A903' ? 'mineral' : ['A902', 'A905'].includes(x[0]) ? 'concentre' : 'fourrage', emplacement: 'Test', msDefaut: x[3], du: '2027-01-01', au: '', alias: ''}));
    g.bien(K, 'rationref.enregistrer', {id: 'RATION0001', lot: 'VL_BREHAND', du: '2027-03-01', lignes: lignesVL(), motif: 'test', confirme: true});
    if (o.msSans) { const x = INV.find(y => y[0] === o.msSans); g.bien(K, 'aliments.ecrire', {code: x[0], nom: x[1], nomCourt: x[1].split(' ')[0], categorie: 'fourrage', emplacement: 'Test', msDefaut: '', du: '2027-01-01', au: '', alias: ''}); }
  }
  a('08:00'); g.vider(); return g;
}
/* le passage du matin écrit directement dans la feuille (contrat § a) */
const ENT_EFF = ['date', 'code_lot', 'effectif', 'source', 'saisi_le', 'auteur', 'id'];
const passage = (g, lot, n, jour = iso(), h = '05:40') => g.onglet('Effectifs_jour', ENT_EFF).appendRow([jour, lot, n, 'horizon', jour + ' ' + h, 'passage du matin', 'PM-' + jour + '-' + lot + h.replace(':', '')]);
const vl = P => P.tournees.filter(t => /^VL/.test(t.id) && !t.faitAilleurs);
const somme = l => Math.round(l.reduce((s, x) => s + Number(x), 0) * 10) / 10;
const cibles = t => Object.fromEntries(t.lignes.map(l => [l.code, l.cible]));
/* les proportions de la ration : chaque aliment à 5 kg près (0,5 kg sous 100) */
const proportions = (t, m) => { const c = cibles(t), tot = somme(Object.values(c)), ecarts = Object.keys(BRUT).map(k => [k, c[k], Math.round(BRUT[k] / 50 * tot * 10) / 10]).filter(([, vu, att]) => !(Math.abs(vu - att) <= (att >= 100 ? 5.05 : 1)));
  ok(tot > 0 && !ecarts.length, m + ' (' + tot + ' kg)', ecarts); };
const lignesDe = total => INV.map(x => ({cle: x[0], code: x[0], aliment: x[1], kg: Math.round(BRUT[x[0]] * total / 50 * 10) / 10, ms: x[3]}));
const commande = (total, o = {}) => ({id: 'CMD-' + total, date: iso(), depart: {type: 'total', kg: total}, lignes: lignesDe(total), total, prepaKg: 0, equilibre: {etat: 'vert'}, ...o});
const pesee = (g, id, t, i, l, plus = {}) => g.bien(C, 'melangeuse.pesee', {id, tournee: t, ordre: i + 1, code: l.code, aliment: l.aliment, cible: l.kg, net: l.kg, saisi: l.kg, heure: hm(), marque: 'lu', sur: 7, ...plus});
const finir = (g, id, t, l, plus = {}) => g.bien(C, 'melangeuse.fin', {id, tournee: t, date: iso(), debut: hm(), finChargement: hm(), fin: hm(), debutDistribution: hm(), repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: 152}, lignes: l.map(x => ({code: x.code, aliment: x.aliment, net: x.kg, ms: x.ms})), ...plus});
const NEUVES = ['mode_calcul', 'total_demande_kg', 'objectif_fin', 'reste_nord_h', 'reste_sud_h', 'reste_confirme_kg', 'plafond_prevu_kg', 'plafond_max_kg', 'kg_nord', 'kg_sud', 'origine_norme', 'heure_estimee', 'date_saisie_reelle', 'cible_depart_kg', 'ms_figee_pct', 'version_ration', 'source_ration', 'auteur', 'commande_id'];
const txt = v => String(v).replace(/^'/, '');
const chg = (g, id) => g.lignes('Chargements').filter(x => String(x.id_chargement).split('#')[0] === id);
const conso = (g, id) => g.lignes('Consommations_jour').filter(x => x.id_chargement === id);

module.exports = {F, ok, egal, partie, fin_, QUI, K, R, C, S, N, AUJ, a, iso, hm, plusJ, INV, BRUT, lignesVL, monde, passage, ENT_EFF, vl, somme, cibles, proportions, lignesDe, commande, pesee, finir, NEUVES, txt, chg, conso, charger, temps: () => T0};
if (require.main !== module) return;

/* ---------- 1. le matin complet ---------- */
partie('scénario', () => {
  const g = monde(); passage(g, 'VL_BREHAND', 150);
  let r = g.lire(S, 'effectifs.jour'); let v = (r.lots || []).find(x => x.code === 'VL_BREHAND') || {};
  egal([v.effectif, v.source], [150, 'horizon'], 'matin : 150 vaches, Horizon');
  g.bien(K, 'effectifs.ecrire', {id: 'EFF000001', lots: [{code: 'VL_BREHAND', effectif: 152}]});
  let P = g.plan(K);
  egal([P.vl.vaches, P.sourceRation, P.versionRation], [152, 'appli', 1], 'Kevin tape 152 : le plan compte 152, ration de l\'appli, version 1');
  egal(g.lignes('Effectifs_jour').filter(x => x.code_lot === 'VL_BREHAND').map(x => [Number(x.effectif), x.source]), [[150, 'horizon'], [152, 'main']], 'la ligne 150 reste, une ligne « main » en plus');
  const cmd = commande(9500, {nordKg: 3350, sudKg: 6150, demande: {texte: 'une mélangeuse de 9,5 tonnes'}, plafondMax: 11000});
  g.bien(K, 'melangeuse.commander', cmd);
  let t = vl(g.plan())[0];
  egal([somme(Object.values(cibles(t))), t.commande && t.commande.nordKg, t.commande && t.commande.sudKg], [9500, 3350, 6150], 'le chauffeur a la commande de 9 500 kg, nord 3 350, sud 6 150');
  const L = lignesDe(9500), nets = L.map(x => x.code === 'A905' ? {...x, kg: 460} : x), id = 'CHAUJ00001';
  a('08:30'); L.forEach((x, i) => pesee(g, id, t.id, i, x, {net: nets[i].kg, saisi: nets[i].kg, cible: x.kg, cibleDepart: x.kg, ms: x.ms, versionRation: 1, sourceRation: 'appli', commandeId: cmd.id}));
  a('09:00'); const fin = {commande: cmd.id, mode: 'M1', totalDemande: 9500, objectifFin: AUJ + 'T09:30', plafondPrevu: 10000, plafondMax: 11000, nordKg: 3380, sudKg: 6200, resteNordH: 1, resteSudH: 0.5, resteConfirmeKg: 300, versionRation: 1, sourceRation: 'appli'};
  finir(g, id, t.id, nets, fin);
  const rows = chg(g, id), al = rows.filter(x => x.type === 'aliment'), f = rows.find(x => x.type === 'fin') || {};
  const ent = g.feuilles.Chargements.d[0];
  egal(ent.slice(-NEUVES.length), NEUVES, 'Chargements : les 19 colonnes du contrat, à la fin, dans l\'ordre');
  egal([txt(f.mode_calcul), Number(f.total_demande_kg), txt(f.objectif_fin), Number(f.reste_nord_h), Number(f.reste_sud_h), Number(f.reste_confirme_kg), Number(f.plafond_prevu_kg), Number(f.plafond_max_kg), Number(f.kg_nord), Number(f.kg_sud), f.commande_id],
    ['M1', 9500, AUJ + 'T09:30', 1, 0.5, 300, 10000, 11000, 3380, 6200, cmd.id], 'ligne « fin » : mode, demande, objectif, restes, plafonds, nord, sud, commande');
  egal([al.length, al.map(x => Number(x.cible_depart_kg)), al.map(x => Number(x.ms_figee_pct))], [7, L.map(x => x.kg), L.map(x => x.ms)], 'chaque aliment : cible de départ et MS figée');
  egal([...new Set(rows.map(x => x.auteur))], ['Léa'], 'auteur = qui a saisi');
  egal([...new Set(al.map(x => x.origine_norme))].concat(f.origine_norme), ['pesé', 'pesé'], 'photos lues : « pesé »');
  egal([[...new Set(al.map(x => Number(x.version_ration)))], [...new Set(al.map(x => x.source_ration))]], [[1], ['appli']], 'version et source de la ration sur chaque ligne d\'aliment');
  egal([Number(f.version_ration), f.source_ration], [1, 'appli'], 'et sur la ligne « fin »');
  finir(g, id, t.id, nets, fin); egal(chg(g, id).filter(x => x.type === 'fin').length, 1, 'fin renvoyée deux fois : une seule ligne');
  a('07:00', plusJ(1)); passage(g, 'VL_BREHAND', 152, plusJ(1)); g.vider(); const t2 = vl(g.plan())[0];
  ok(!!t2 && t2.lignes.length === 7, 'le lendemain : une mélangeuse à faire', t2);
  if (t2 && t2.lignes.length) proportions(t2, 'après le soja en trop : la suivante (lendemain) a les proportions de la ration');
  a('09:00');
  /* hier */
  const dec = {id: 'DECHIER001', date: plusJ(-1), heure: '10:00', heureEstimee: true, origine: 'estimé', lot: 'VL', lignes: lignesDe(8000)};
  let n = g.lignes('Chargements').length; r = g.dire(C, 'melangeuse.declarer', dec);
  ok(!r.ok && /Kevin/i.test(r.erreur || '') && g.lignes('Chargements').length === n, 'déclarer hier : chauffeur refusé, 0 ligne', r.erreur || r.ok);
  r = g.dire(S, 'melangeuse.declarer', dec); ok(!r.ok && g.lignes('Chargements').length === n, 'déclarer hier : salarié refusé', r.erreur || r.ok);
  r = g.dire(K, 'melangeuse.declarer', dec); ok(r.ok, 'déclarer hier : Kevin oui', r.erreur);
  const d = chg(g, dec.id), df = d.find(x => x.type === 'fin') || {};
  egal([d.length, [...new Set(d.map(x => x.origine_norme))], txt(df.heure_estimee), txt(df.date_saisie_reelle).slice(0, 10), df.auteur], [8, ['estimé'], 'oui', AUJ, 'Kevin'], 'déclarée : « estimé », heure estimée, vraie date de saisie, auteur');
  /* une MS changée le lendemain ne touche pas le passé */
  const avant = JSON.stringify(chg(g, id));
  a('07:00', plusJ(1)); g.bien(K, 'aliments.ms', {id: 'MSLEND0001', code: 'A906', du: plusJ(1), type: 'retenue', correction: -3, motif: 'analyse'}); g.plan(K);
  egal(JSON.stringify(chg(g, id)), avant, 'MS changée le lendemain : les lignes d\'hier (ms_figee_pct) ne bougent pas');
  const bas = g.plan(K).vl.base.find(x => x.code === 'A906');
  egal(bas && bas.ms, 32, 'et la ration du lendemain prend la MS neuve');
});

/* ---------- 1 bis. la 2e mélangeuse du même jour ---------- */
partie('2e mélangeuse', () => {
  const g = monde(); g.bien(K, 'melangeuse.vljour', {nb: 2, portee: 'jour'});
  const t = vl(g.plan())[0], L = lignesDe(3000), nets = L.map(x => x.code === 'A905' ? {...x, kg: 200} : x);
  a('08:30'); L.forEach((x, i) => pesee(g, 'DEUX000001', t.id, i, x, {net: nets[i].kg, saisi: nets[i].kg})); finir(g, 'DEUX000001', t.id, nets);
  a('09:00'); const P = g.plan(K), t2 = vl(P)[0];
  ok(!!t2 && t2.lignes.length === 7 && P.vl.melangeuses.filter(x => x.fait).length === 1, 'soja 200 pour 120 sur la 1re : il en reste une à faire', P.vl.melangeuses);
  if (t2 && t2.lignes.length) { proportions(t2, 'la 2e a exactement les proportions de la ration (aucun report, aliment par aliment)');
    const tot = somme(Object.values(cibles(t2))) + somme(nets.map(x => x.kg));
    ok(Math.abs(tot - P.vl.total) <= 10, 'seul le total tient compte de ce qui est déjà distribué', {total: P.vl.total, fait: somme(nets.map(x => x.kg)), suite: somme(Object.values(cibles(t2)))}); }
});

/* ---------- 2. origine calculée par le serveur ---------- */
partie('origine', () => {
  const g = monde(), L = lignesDe(5000), t = vl(g.plan())[0].id;
  L.forEach((x, i) => pesee(g, 'ORIG000001', t, i, x, i === 2 ? {marque: 'tapé, sans photo', origine_norme: 'pesé', origineNorme: 'pesé'} : i === 3 ? {marque: 'tapé'} : {}));
  finir(g, 'ORIG000001', t, L);
  const al = chg(g, 'ORIG000001').filter(x => x.type === 'aliment'), f = chg(g, 'ORIG000001').find(x => x.type === 'fin') || {};
  egal(al.map(x => x.origine_norme), ['pesé', 'pesé', 'confirmé', 'pesé', 'pesé', 'pesé', 'pesé'], 'tapé sans photo = « confirmé » (même si le téléphone dit « pesé ») ; tapé avec la photo = « pesé »');
  egal(f.origine_norme, 'confirmé', 'ligne « fin » : la plus faible de ses aliments');
  g.bien(C, 'melangeuse.corriger', {id: 'ORIG000001', ordre: 1, n: 1, tournee: t, code: L[0].code, aliment: L[0].aliment, net: L[0].kg + 20, saisi: L[0].kg + 20, marque: 'tapé, sans photo'});
  const c = g.lignes('Chargements').filter(x => String(x.id_chargement).startsWith('ORIG000001') && x.code_ferme === L[0].code).pop();
  egal([c.origine_norme, c.auteur], ['confirmé', 'Léa'], 'poids corrigé : « confirmé », avec son auteur');
});

/* ---------- 3. commander, plafonds, déclarer ---------- */
partie('commande', () => {
  let g = monde(), r = g.dire(K, 'melangeuse.commander', commande(10500, {plafondMax: 11000}));
  ok(r.ok, '10 500 kg commandés : acceptés', r.erreur);
  egal(somme(Object.values(cibles(vl(g.plan())[0]))), 10500, 'et le planning du chauffeur est à 10 500 (pas rogné à 10 000)');
  const n = g.lignes('Commandes_melangeuse').length; r = g.dire(K, 'melangeuse.commander', commande(11200, {plafondMax: 11000}));
  ok(!r.ok && g.lignes('Commandes_melangeuse').length === n, '11 200 kg commandés : refusés, 0 ligne', r.erreur || r.ok);
  r = g.dire(K, 'melangeuse.commander', commande(9000, {nordKg: 3000, sudKg: 5000})); ok(!r.ok, 'nord + sud loin du total : refusé', r.erreur || r.ok);
  for (const [role, [cle]] of Object.entries(QUI)) if (role !== 'kevin') { const k = g.lignes('Commandes_melangeuse').length; r = g.dire(cle, 'melangeuse.commander', commande(8000)); ok(!r.ok && g.lignes('Commandes_melangeuse').length === k, 'commander : ' + role + ' refusé', r.erreur || r.ok); }
  g = monde(); a('10:00');
  r = g.dire(C, 'melangeuse.declarer', {id: 'DEC11200X', date: AUJ, heure: '09:00', lignes: lignesDe(11200)}); ok(r.ok, '11 200 kg déclarés faits : acceptés', r.erreur);
  g = monde(); a('10:00');
  r = g.dire(S, 'melangeuse.declarer', {id: 'DECSAL0001', date: AUJ, heure: '09:00', lignes: lignesDe(6000)}); ok(r.ok, 'déclarer aujourd\'hui : salarié oui', r.erreur);
  for (const cle of [N, R]) { const k = g.lignes('Chargements').length; r = g.dire(cle, 'melangeuse.declarer', {id: 'DECX' + cle.slice(3, 9), date: plusJ(-1), heure: '09:00', lignes: lignesDe(6000)}); ok(!r.ok && g.lignes('Chargements').length === k, 'déclarer hier : ' + (cle === N ? 'nutritionniste' : 'responsable') + ' refusé', r.erreur || r.ok); }
  let k = g.lignes('Chargements').length; r = g.dire(N, 'melangeuse.declarer', {id: 'DECNUT0001', date: AUJ, heure: '09:00', lignes: lignesDe(6000)}); ok(!r.ok && g.lignes('Chargements').length === k, 'déclarer aujourd\'hui : nutritionniste refusé', r.erreur || r.ok);
  k = g.lignes('Chargements').length; r = g.dire(N, 'melangeuse.pesee', {id: 'PESNUT0001', tournee: 'VL', ordre: 1, code: 'A901', aliment: 'Foin inventé', cible: 100, net: 100, saisi: 100, heure: hm(), marque: 'lu'}); ok(!r.ok && g.lignes('Chargements').length === k, 'pesée : nutritionniste refusé', r.erreur || r.ok);
  r = g.dire(K, 'melangeuse.declarer', {id: 'DECVIEUX01', date: plusJ(-32), heure: '09:00', lignes: lignesDe(6000)}); ok(!r.ok, '32 jours en arrière : refusé', r.erreur || r.ok);
  /* Plémy de lundi, déclaré par Kevin */
  r = g.dire(K, 'melangeuse.declarer', {id: 'DECPLEMY01', lot: 'GEN_PLEMY', date: plusJ(-1), heure: '08:00', heureEstimee: true, origine: 'estimé', jours: 2, lignes: [{code: 'A901', aliment: 'Foin inventé', kg: 600, ms: 80}, {code: 'A906', aliment: 'Maïs du bas inventé', kg: 1000, ms: 35}]});
  ok(r.ok, 'Kevin, Plémy lundi, 2 jours : accepté', r.erreur);
  const p = chg(g, 'DECPLEMY01'), co = conso(g, 'DECPLEMY01');
  egal([p.length, [...new Set(p.map(x => x.origine_norme))], txt((p.find(x => x.type === 'fin') || {}).date_saisie_reelle).slice(0, 10)], [3, ['estimé'], AUJ], 'Chargements : « estimé », vraie date de saisie gardée');
  egal([co.length, [...new Set(co.map(x => x.code_lot))], somme(co.map(x => x.kg_brut_charge))], [2, ['GEN_PLEMY'], 1600], 'Consommations_jour sous GEN_PLEMY');
});

/* ---------- 4. manque dit, pluie avec la ration de l'appli ---------- */
partie('phrases et pluie', () => {
  let g = monde({vaches: 250}); g.bien(K, 'melangeuse.vljour', {nb: 1, portee: 'jour'}); g.bien(K, 'melangeuse.commander', commande(4000));
  const av = g.plan(K).vl.avertissements.join(' | ');
  ok(/Il manque [\d\s]+ kg aujourd'hui : prépares-en une autre, ou une plus grosse\./.test(av) && !/Le planning les rattrape/.test(av), 'le manque est dit avec la nouvelle phrase', av);
  g = monde(); const r = g.dire(K, 'melangeuse.pluie', {code: 'A906', baisse: 2}); ok(r.ok, 'pluie sur le maïs du bas : acceptée', r.erreur);
  const m = g.lignes('MS_retenue').filter(x => x.code === 'A906').pop() || {};
  egal([m.type, Number(m.correction_jour_pts), g.lignes('MS_pluie').length], ['jour', -2, 0], 'écrite dans MS_retenue (type « jour »), rien dans MS_pluie');
  const b = g.plan(K).vl.base.find(x => x.code === 'A906'); egal(b && b.ms, 33, 'la ration de la mélangeuse prend 33 % (une seule fois)');
  ok(!g.dire(C, 'melangeuse.pluie', {code: 'A906', baisse: 1}).ok, 'pluie : chauffeur refusé');
});

/* ---------- 5. la ration de l'appli, ou l'ancienne feuille ---------- */
partie('source de la ration', () => {
  let g = monde(), P = g.plan();
  egal([P.sourceRation, P.ration.length, somme(P.ration.map(x => x.kgBrut))], ['appli', 7, 50], 'ration enregistrée : 7 lignes, 50 kg par vache');
  egal(P.ration.map(x => x.code), INV.map(x => x[0]), 'dans l\'ordre de la ration');
  g.bien(K, 'aliments.ms', {id: 'MSBAS00001', code: 'A906', du: AUJ, type: 'jour', correctionJour: -1.4, motif: 'pluie'});
  P = g.plan(); const q = c => (P.ration.find(x => x.code === c) || {}).kgBrut;
  ok(Math.abs(q('A906') - 16) < 0.01 && Math.abs(q('A907') - 7.06) < 0.01, 'maïs du bas à 33,6 % : bloqué à 16, maïs du haut 7,06', [q('A906'), q('A907')]);
  for (const [nom, o] of [['sans ration enregistrée', {ration: false}], ['MS du foin inconnue', {msSans: 'A901'}]]) {
    g = monde(o); P = g.plan(K); const av = P.vl.avertissements.join(' | ');
    egal([P.sourceRation, somme(P.vl.base.map(b => b.kgBrut))], ['feuille', 46], nom + ' : ancienne feuille (46 kg)');
    ok(/feuille/i.test(av), nom + ' : c\'est dit en orange', av);
  }
  g = monde({sans: ['MelSource', 'Effectifs', 'Lots']}); P = g.plan(); ok(P.ok && vl(P).length > 0, 'sans MelSource, Effectifs, Lots : le plan sort', P.erreur);
});

/* ---------- 6. vieux téléphone et vieille base ---------- */
partie('vieux et neuf', () => {
  const avant = process.env.AVANT || '8d53f8b';
  const g = monde({version: avant}); const L = lignesDe(5000);
  a('09:00', plusJ(-1)); L.forEach((x, i) => pesee(g, 'VIEUX00001', 'VL', i, x)); finir(g, 'VIEUX00001', 'VL', L);
  const d0 = JSON.parse(JSON.stringify(g.feuilles.Chargements.d)), c0 = JSON.stringify(g.lignes('Consommations_jour'));
  charger(g, ['Api', 'Assistant', 'Refus', 'Moteur', 'Aliments', 'RationRef', 'MelSource', 'Effectifs', 'Melangeuse', 'Commande', 'Prepa', 'Auge', 'Preparer', 'Lots', 'Historique', 'Bilan']); g.vider(); a('09:00');
  L.forEach((x, i) => pesee(g, 'VIEUX00002', 'VL', i, x)); finir(g, 'VIEUX00002', 'VL', L);
  const d1 = g.feuilles.Chargements.d;
  egal(d1[0].slice(0, d0[0].length), d0[0], 'vieille base : les colonnes d\'avant ne bougent pas');
  egal(d1.slice(1, d0.length).map(r => d0[0].map((_, i) => r[i] === undefined ? '' : r[i])), d0.slice(1).map(r => d0[0].map((_, i) => r[i] === undefined ? '' : r[i])), 'rien d\'effacé ni réécrit');
  ok(NEUVES.every(c => d1[0].includes(c)), 'les colonnes neuves sont ajoutées', d1[0].slice(d0[0].length));
  egal(JSON.stringify(g.lignes('Consommations_jour').slice(0, JSON.parse(c0).length)), c0, 'Consommations_jour d\'avant intacte');
  const n = chg(g, 'VIEUX00002'), f = n.find(x => x.type === 'fin') || {};
  egal([n.length, f.total_demande_kg, f.kg_nord, f.kg_sud, f.commande_id], [8, '', '', '', ''], 'vieux téléphone (aucun champ neuf) : passe, colonnes neuves vides');
  egal(chg(g, 'VIEUX00001').length, 8, 'la mélangeuse d\'avant est toujours là');
  const h = monde(); h.bien(K, 'melangeuse.commander', commande(9000));
  ok(vl(h.plan())[0].commande && somme(Object.values(cibles(vl(h.plan())[0]))) === 9000, 'vieux téléphone de Kevin (commande sans nord, sud, demande) : passe');
});
fin_('melangeuse_v2_gs_test');
