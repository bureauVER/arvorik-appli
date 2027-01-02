/* La prépa par box : acceptation. Vrais .gs sur faux Google, horloge décalée, ration et recette INVENTÉES
   (recette 20 / 4 / 1,5 écrite dans « Ration_reference » par le test). Usage : node tests/prepa_gs_test.js
   « node tests/prepa_gs_test.js --serveur » : le même monde en serveur HTTP, pour tests/prepa_playwright.py (pas un test).
   1. scénario 9-12 mars ; 2. durées ; 3. recette, prémix, mélangeuse ; 4. droits et saisies ; 5. « c'est donné », effectifs ; 6. tirages ; 7. recette ; 8. textes et formules. */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), vm = require('vm'), F = require('./faux_google'), fic = require('./alim_feuille_fictive');
let nOk = 0, nKo = 0;
const ok = (c, m, recu) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && recu !== undefined ? ' · reçu : ' + JSON.stringify(recu) : '')); };
/* une partie qui plante compte pour un échec, les autres sont jouées quand même */
const partie = (nom, f) => { console.log('--- ' + nom); try { f(); } catch (e) { ok(false, nom + ' : arrêté (' + String(e && e.message || e).slice(0, 200) + ')'); if (process.env.DETAIL) console.log(e.stack); } };
const K = 'CLEKEVIN000000000001', X = 'CLEXAVIER00000000001', L = 'CLELEA00000000000001', C = 'CLECHAUFFEUR00000001';
const VD = Date, p2 = n => String(n).padStart(2, '0'), J = n => '2027-03-' + p2(n);   // mars 2027 : le 9 est un mardi
const ENT_RATION = ['version', 'saisi_le', 'du', 'code_lot', 'ordre', 'code', 'aliment', 'type_valeur', 'valeur', 'max_brut_kg', 'compense_par', 'ou', 'role', 'motif', 'auteur'];
const ENT_MODES = ['id', 'saisi_le', 'box', 'mode', 'du', 'motif', 'auteur'];
const ENT_AJOUTS = ['id', 'saisi_le', 'date', 'heure', 'box', 'code_lot', 'code', 'aliment', 'kg', 'jours', 'vaches', 'origine', 'id_chargement', 'auteur'];
const RECETTE = [['A908', 'Ration VL (inventée)', 20, 'ration_vl'], ['A909', 'Paille inventée', 4, 'paille'], ['A910', 'Zeo inventé', 1.5, 'zeo']];
const INV = [['A601', 'Foin inventé', 86, 1.5], ['A602', 'Orge inventée', 87, 1], ['A603', 'Minéral inventé', 96, 0.9], ['A604', 'Herbe inventée', 25, 4], ['A605', 'Soja inventé', 89, 3], ['A606', 'Maïs du haut', 34, 6], ['A607', 'Maïs du bas', 38, 5]];
const FICHIERS = ['Api', 'Stocks', 'Refus', 'Moteur', 'Aliments', 'RationRef', 'Effectifs', 'MelSource', 'Melangeuse', 'Commande', 'Prepa'].map(x => 'apps-script/' + x + '.gs');
const manquants = FICHIERS.filter(f => !fs.existsSync(path.join(F.RACINE, f)));

let T0 = 0, nid = 0;
const a = (j, h = '05:50') => { T0 = new VD(J(j) + 'T' + h + ':00').getTime(); };
function monde({vaches = 100, recette = true, depart = 9} = {}) {
  a(depart - 1, '09:30');
  const g = F.creer({colonnes: 26}), V = vm.runInContext('Date', g.G), D = function (...z) { return z.length ? new V(...z) : new V(T0); };
  D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  g.charger(FICHIERS.filter(f => !manquants.includes(f)));
  /* v0.7.3 : ce test décrit le box 3 SEUL (règles d'avant le 02/01/2027, gardées par le contrat § E) ; le box 2 et 3 ensemble : prepa_deux_box_gs_test.js et serveur_073_gs_test.js. */
  if (!process.argv.includes('--serveur')) g.executer('PREPA_ENSEMBLE_DU = "2099-01-01"');
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}, [L]: {prenom: 'Léa', role: 'salarie', actif: true}, [C]: {prenom: 'Tom', role: 'chauffeur', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier'}, {prenom: 'Léa'}, {prenom: 'Tom', role: 'chauffeur'}]);
  g.regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
  g.regler('acces.semaine_test', 'non'); g.regler('equipe.responsables', 'Xavier');
  const ss = g.G.SpreadsheetApp.create('Feuille de test'), f = fic(), ligne = o => { const r = new Array(11).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; }; g.props.MEL_SHEET_ID = ss.getId();
  f.Ration_100 = [['Ration de base'], ['Aliment']].concat(INV.map(x => ligne({0: x[1], 1: x[2] / 100, 6: x[3], 7: x[3] * 100 / x[2], 10: x[0]})), [['TOTAL']]); f['Réglage vache'][0][1] = vaches; f.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 16]];
  Object.keys(f).forEach(n => { const sh = ss.insertSheet(n); f[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? (/^1899/.test(v.__d) ? String(v.__d).slice(11, 16) : new D(v.__d)) : v))); });
  g.D = D;
  g.dire = (cle, action, d = {}) => g.appel(cle, action, {_ecriture: true, _id: 'e' + (++nid), _cree: T0, _envoi: T0, ...d});
  g.fait = (cle, action, d) => { const r = g.dire(cle, action, d); if (!r.ok) throw new Error(action + ' : ' + r.erreur); return r; };
  g.onglet = (nom, ent) => g.executer('ongletApi_')(nom, ent);
  g.lignes = nom => { const d = (g.feuilles[nom] || {d: [[]]}).d; return d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]]))); };
  if (recette) { const sh = g.onglet('Ration_reference', ENT_RATION); RECETTE.forEach(([code, nom, kg, role], i) => sh.appendRow([1, new D(), '2027-03-01', 'PREPA', i + 1, code, nom, 'kg_brut_vache', kg, '', '', 'melangeuse', role, 'test', 'Kevin'])); }
  g.plan = (c = C) => { const r = g.appel(c, 'melangeuse.plan', {}); if (!r.ok) throw new Error('melangeuse.plan : ' + r.erreur); return r; };
  /* hier, une mélangeuse distribuée : de quoi faire un reste à l'auge */
  g.fait(C, 'melangeuse.fin', {id: 'HIER', tournee: 'VL', date: J(depart - 1), debut: '09:30', finChargement: '09:30', fin: '09:30', debutDistribution: '09:30', repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: vaches},
    lignes: INV.map(x => ({code: x[0], aliment: x[1], net: Math.round(x[3] * 100 / x[2] * vaches * 1.05), ms: x[2]}))});
  return g;
}
/* les deux boxes comme dans l'ordre : box 3 Maguelo au 1er, pris sur les VL au 10 ; box 2 Maguelo */
function modes(g) { a(8, '10:00'); g.fait(K, 'prepa.mode', {id: 'MODEBOX3A1', box: '3', mode: 'maguelo', du: J(1)}); g.fait(K, 'prepa.mode', {id: 'MODEBOX3B1', box: '3', mode: 'vl', du: J(10)}); g.fait(K, 'prepa.mode', {id: 'MODEBOX2A1', box: '2', mode: 'maguelo', du: J(1)}); }
const vl = p => p.tournees.filter(t => /^VL/.test(t.id) && !t.faitAilleurs);
const somme = t => Math.round(t.lignes.reduce((s, l) => s + l.cible, 0) * 10) / 10;
const total = p => Math.round(vl(p).reduce((s, t) => s + somme(t), 0));
const part = p => vl(p).reduce((s, t) => s + (t.autreLot ? t.autreLot.kg : 0), 0);
const etapes = p => vl(p).map(t => t.etapesFin.join(' | ')).join(' || ');
const alertes = p => [p.vl.prepa.alerte, ...p.vl.avertissements].filter(x => x && /pr[ée]pa|box ?3|recette/i.test(x));
/* le chauffeur charge et distribue tout ce que le plan demande, avec les champs que le plan donne */
function charger(g, p, jour) {
  a(jour, '09:30');
  vl(p).forEach(t => g.fait(C, 'melangeuse.fin', {id: 'CH' + jour + t.id + (++nid), tournee: t.id, date: J(jour), debut: '09:30', finChargement: '09:30', fin: '09:30', debutDistribution: '09:30', repartition: t.repartition, animauxLots: t.animauxLots, joursLots: t.joursLots,
    autreLot: t.autreLot ? {code: t.autreLot.code, kg: t.autreLot.kg} : null, lignes: t.lignes.map(l => ({code: l.code, aliment: l.aliment, net: l.cible, ms: l.ms}))}));
}
/* 12 vaches au box 3, « jours » de prépa */
const compter = (g, jours, j = 10) => { a(j, '05:45'); return g.fait(X, 'prepa.box', {box: '3', vaches: 12, ...(jours === undefined ? {} : {jours})}); };
const creux = (o, cle) => { if (!o || typeof o !== 'object') return undefined; if (cle in o) return o[cle]; for (const v of Object.values(o)) { const r = creux(v, cle); if (r !== undefined) return r; } return undefined; };

/* ---------- serveur pour le test navigateur ---------- */
if (process.argv.includes('--serveur')) {
  const http = require('http'), g = monde({depart: 10}); try { modes(g); } catch (e) { console.error('modes : ' + e.message); } a(10, '08:00');
  const srv = http.createServer((q, r) => { let corps = ''; q.on('data', c => { corps += c; }); q.on('end', () => {
    const u = new URL(q.url, 'http://x'); let out = '{}';
    try {
      if (u.pathname === '/exec') { const d = JSON.parse(corps), cle = d._cle; delete d._cle; delete d.jeton; out = JSON.stringify(g.appel(cle, d.action, {...d, action: d.action})); }
      else if (u.pathname === '/feuille') out = JSON.stringify(g.lignes(u.searchParams.get('nom')));
      else if (u.pathname === '/horloge') T0 = new VD(u.searchParams.get('t')).getTime();
      else if (u.pathname === '/sansrecette') { g.feuilles.Ration_reference.d.splice(1); Object.keys(g.cache).forEach(k => delete g.cache[k]); }
    } catch (e) { out = JSON.stringify({ok: false, erreur: String(e && e.stack || e)}); }
    r.writeHead(200, {'Content-Type': 'application/json; charset=utf-8'}); r.end(out);
  }); });
  srv.listen(0, '127.0.0.1', () => console.log(JSON.stringify({port: srv.address().port})));
  return;
}

if (manquants.length) console.log('PAS LÀ (fichiers d\'autres ordres) : ' + manquants.join(', '));

/* ---------- 1. le scénario principal : le plan entier le 9, le 10, le 11, le 12 ---------- */
partie('1. reprise du box 3 le 10 mars, 12 vaches, 1 jour', () => {
  const g = monde(); modes(g); compter(g, 1, 9);
  a(9); let p = g.plan(); const msg = () => g.lignes('Messages').filter(l => Object.values(l).some(x => /box ?3|pr[ée]pa/i.test(String(x)))).length;
  ok(vl(p).length > 0 && p.vl.prepa.kg === 0 && p.vl.prepaJour === 0 && part(p) === 0 && !/Garder \d/.test(etapes(p)) && !/ZeoBooster|de paille/.test(etapes(p)), 'le 9 (Maguelo) : 0 kg gardé, rien à ajouter', {kg: p.vl.prepa.kg, etapes: etapes(p)});
  ok(alertes(p).length === 0 && msg() === 0, 'le 9 : aucune alerte, aucun message à Kevin', alertes(p)); charger(g, p, 9);
  for (const j of [10, 11, 12]) {
    a(j); p = g.plan(); const pr = p.vl.prepa;
    ok(pr.kg === 240 && p.vl.prepaJour === 240 && part(p) === 240, `le ${j} : 240 kg gardés`, {kg: pr.kg, jour: p.vl.prepaJour, part: part(p)});
    ok(pr.paille === 48 && pr.zeo === 18 && /Garder 240 kg/.test(etapes(p)) && /48 kg de paille/.test(etapes(p)) && /18 kg de Zeo/i.test(etapes(p)), `le ${j} : étapes 48 kg de paille et 18 kg de ZeoBooster`, etapes(p));
    /* « compté il y a N jours, recompte » est une règle gardée : pas jugée ici */
    const al = alertes(p).filter(x => !/Recompte avant de charger/.test(x)); ok(al.length === 0, `le ${j} : aucune alerte (hors « recompte »)`, al);
    charger(g, p, j);
    const kg = g.lignes('Consommations_jour').filter(l => l.code_lot === 'PREPA' && String(l.date).includes(J(j))).reduce((s, l) => s + Number(l.kg_brut_charge), 0);
    ok(Math.abs(kg - 240) <= 1, `le ${j}, distribué : 240 kg notés pour la prépa`, kg);
    a(j, '10:00'); ok(part(g.plan()) === 0, `le ${j}, après la mélangeuse : la part n'est pas demandée deux fois`);
  }
  a(12, '12:00'); g.fait(K, 'prepa.mode', {id: 'MODEBOX3C1', box: '3', mode: 'arret', du: J(13)}); a(13); p = g.plan();
  ok(p.vl.prepa.kg === 0 && part(p) === 0 && p.vl.prepa.vaches === 0 && alertes(p).length === 0, 'le 13, box 3 « arrêt » : 0 vache, 0 kg, aucune alerte', {pr: p.vl.prepa.kg, al: alertes(p)});
});
partie('1 bis. aucun mode enregistré', () => {
  const g = monde(); compter(g, 1); a(10); const p = g.plan();
  ok(p.vl.prepa.kg === 0 && part(p) === 0 && alertes(p).length === 0 && vl(p).length > 0, 'aucune ligne dans Lots_modes : arrêt, 0 kg, aucune alerte', {kg: p.vl.prepa.kg, al: alertes(p)});
});

/* ---------- 2. les durées ---------- */
partie('2. durée 1,5 jour donnée le 10', () => {
  const g = monde({depart: 10}); modes(g); compter(g, 1.5); a(10); let p = g.plan();
  ok(part(p) === 360 && p.vl.prepa.paille === 72 && p.vl.prepa.zeo === 27, '1,5 jour : 360 kg, 72 de paille, 27 de ZeoBooster', {part: part(p), paille: p.vl.prepa.paille, zeo: p.vl.prepa.zeo});
  charger(g, p, 10); a(10, '10:00'); p = g.plan(); ok(p.vl.prepa.prochaine === J(11), 'la suivante est proposée le 11, pas le 12', p.vl.prepa.prochaine);
  a(11); p = g.plan(); ok(part(p) === 360, 'le 11 : une nouvelle part est gardée', part(p));
});
partie('2. durée ½', () => {
  const g = monde({depart: 10}); modes(g); compter(g, 0.5);
  for (const j of [10, 11, 12]) { a(j); const p = g.plan(); ok(part(p) === 120 && p.vl.prepa.paille === 24 && p.vl.prepa.zeo === 9, `½ : le ${j}, 120 kg, 24 de paille, 9 de ZeoBooster`, {part: part(p), paille: p.vl.prepa.paille, zeo: p.vl.prepa.zeo}); charger(g, p, j); }
});
partie('2. durée pas donnée : 2 jours', () => {
  const g = monde({depart: 10}); modes(g); compter(g); a(10); let p = g.plan(); ok(part(p) === 480, 'durée pas donnée : 2 jours, 480 kg', part(p)); charger(g, p, 10);
  a(11); p = g.plan(); ok(part(p) === 0 && p.vl.prepa.prochaine === J(12), 'le 11 : rien à garder, prochaine le 12', {part: part(p), prochaine: p.vl.prepa.prochaine});
  ok(/rien à garder/.test(etapes(p)) && !/Ajouter/.test(etapes(p)), 'le 11 : c\'est dit au chauffeur, rien à ajouter', etapes(p)); charger(g, p, 11);
  a(12); p = g.plan(); ok(part(p) === 480, 'le 12 : une nouvelle prépa', part(p));
});

/* ---------- 3. prémix, recette, mélangeuse ---------- */
partie('3. une ligne PREPA / PREMIX du 9 ne décale pas la prépa du 10', () => {
  const g = monde(); modes(g); compter(g, 1);
  const sh = g.feuilles.Consommations_jour, e = sh.d[0], l = e.map(() => ''); Object.entries({date: J(9), tournee: 'PREMIX', code_lot: 'PREPA', kg_brut_charge: 300, jours_couverts: 2, animaux: 9}).forEach(([k, v]) => { l[e.indexOf(k)] = v; }); ok(e.includes('tournee'), 'la colonne « tournee » existe'); sh.d.push(l);
  a(10); const p = g.plan(); ok(part(p) === 240, 'le 10 : 240 kg gardés quand même', {part: part(p), prochaine: p.vl.prepa.prochaine, derniere: p.vl.prepa.derniere});
  const c = g.appel(K, 'prepa.box', {}); ok(!c.derniere, 'la carte ne prend pas le prémix pour la dernière prépa', c.derniere);
});
partie('3. recette effacée', () => {
  const g = monde({depart: 10}); modes(g); compter(g, 1); g.feuilles.Ration_reference.d.splice(1); a(10); const p = g.plan();
  ok(p.vl.prepa.kg === 0 && p.vl.prepaJour === 0 && part(p) === 0, 'recette effacée : 0 kg gardé, rien de deviné', {kg: p.vl.prepa.kg, part: part(p)});
  ok(alertes(p).some(x => /Recette de prépa absente : Kevin doit l'enregistrer\. Rien n'est gardé pour le box 3\./.test(x)), 'recette effacée : l\'alerte est dite', alertes(p));
  ok(/Recette de prépa absente : Kevin doit l'enregistrer\./.test(etapes(p)) && !/appelle kevin/i.test(JSON.stringify(p)), 'recette effacée : le chauffeur lit quoi faire, sans « Appelle Kevin »', etapes(p));
  ok(vl(p).length > 0 && total(p) > 1000 && !/Garder \d/.test(etapes(p)), 'recette effacée : le plan des vaches s\'affiche', total(p));
});
partie('3. les kilos des vaches avec ou sans prépa', () => {
  for (const vaches of [80, 100, 150]) {
    const jouer = (n) => { const g = monde({vaches, depart: 10}); modes(g); a(10, '05:45'); g.fait(X, 'prepa.box', {box: '3', vaches: n, jours: 1}); a(10); return g.plan(); };
    const avec = jouer(12), sans = jouer(0);
    ok(part(avec) === 240 && part(sans) === 0 && Math.abs((total(avec) - 240) - total(sans)) <= 5, `${vaches} VL, à la même heure : total = part des vaches + 240 ; vaches ${total(avec) - part(avec)} kg avec, ${total(sans)} kg sans`, {avec: total(avec), part: part(avec), sans: total(sans)});
    ok(total(sans) <= 9750 && vl(avec).every(t => somme(t) <= 10000), `${vaches} VL : aucune mélangeuse au plafond (les heures sont égales)`, vl(avec).map(somme));
  }
});
/* au plafond, les heures ne sont plus égales : la part est prise dans la mélangeuse (« − N min pour les vaches ») */
partie('3. mélangeuse pleine (200 VL)', () => {
  const g = monde({vaches: 200, depart: 10}); modes(g); compter(g, 1); a(10); const p = g.plan();
  ok(part(p) === 240 && vl(p).length === 1 && total(p) === 10000, '200 VL : 10 000 kg au plus, dont 240 kg de prépa', {total: total(p), part: part(p)});
});
partie('3. réglage « melangeuse.prepa_mode » à arret, Prepa.gs présent', () => {
  const g = monde({depart: 10}); modes(g); compter(g, 1); g.regler('melangeuse.prepa_mode', 'arret'); a(10); const p = g.plan();
  ok(part(p) === 240 && p.vl.prepa.kg === 240, 'sans effet : c\'est Lots_modes qui décide', {part: part(p), kg: p.vl.prepa.kg, source: p.vl.prepa.source});
});
partie('3. box 2, et box 3 pas rempli', () => {
  const g = monde({depart: 10}); modes(g); a(10); let p = g.plan();
  ok(p.vl.prepa.kg === 0 && p.vl.prepa.manque && alertes(p).some(x => /nombre de vaches pas rempli/i.test(x)) && /0 kg gardé/.test(etapes(p)), 'box 3 « vl » sans nombre : 0 kg, dit au chauffeur (la feuille dit 16 : pas pris)', {kg: p.vl.prepa.kg, al: alertes(p)});
  g.fait(X, 'prepa.box', {box: '2', vaches: 9}); p = g.plan(); ok(p.vl.prepa.kg === 0 && p.vl.prepa.vaches === 0, 'les vaches du box 2 ne comptent jamais', p.vl.prepa);
  const n = g.lignes('Lots_modes').length, r = g.dire(K, 'prepa.mode', {id: 'MODEBOX2VL', box: '2', mode: 'vl', du: J(10)});
  ok(r.ok === false && g.lignes('Lots_modes').length === n, 'box 2 en mode « vl » : refusé, rien d\'écrit', r);
  ok(g.dire(K, 'prepa.box', {box: '2', zeo: 1.5}).ok === false, 'box 2 : pas de ZeoBooster');
  g.fait(K, 'prepa.box', {box: '3', vaches: 0}); p = g.plan(); ok(p.vl.prepa.kg === 0 && part(p) === 0 && alertes(p).length === 0, 'box 3 vide (0 vache) : pas de prépa, pas d\'alerte', alertes(p));
});

/* ---------- 4. droits, saisies, doublons, hors réseau ---------- */
partie('4. droits : prepa.mode', () => {
  const g = monde({depart: 10}); const n = () => g.lignes('Lots_modes').length;
  for (const [qui, cle] of [['chauffeur', C], ['salarié', L], ['responsable', X]]) { const r = g.dire(cle, 'prepa.mode', {id: 'INTERDIT' + qui.slice(0, 3).toUpperCase(), box: '3', mode: 'vl', du: J(10)}); ok(r.ok === false && n() === 0, qui + ' : ne change pas le mode, aucune ligne', r.erreur || r.ok); }
  ok(g.appel(K, 'prepa.mode', {id: 'SANSECRITURE', box: '3', mode: 'vl', du: J(10)}).ok === false && n() === 0, 'sans _ecriture : refusé');
  for (const [quoi, d] of [['mode inconnu', {box: '3', mode: 'repos', du: J(10)}], ['box inconnu', {box: '4', mode: 'vl', du: J(10)}], ['date fausse', {box: '3', mode: 'vl', du: '2027-02-30'}], ['sans date', {box: '3', mode: 'vl'}]]) ok(g.dire(K, 'prepa.mode', {id: 'FAUX' + quoi.replace(/\W/g, ''), ...d}).ok === false && n() === 0, quoi + ' : refusé');
  const d = {id: 'MEMEIDMODE', box: '3', mode: 'vl', du: J(20), motif: 'reprise', auteur: 'Intrus'}; g.fait(K, 'prepa.mode', d); g.dire(K, 'prepa.mode', d); g.dire(K, 'prepa.mode', {...d, _id: 'autre'});
  const l = g.lignes('Lots_modes'); ok(l.length === 1, 'date à venir permise ; le même id : une seule ligne', l.length);
  ok(l[0] && g.feuilles.Lots_modes.d[0].join() === ENT_MODES.join() && l[0].box === 'box3' && l[0].mode === 'vl' && String(l[0].du).replace(/^'/, '') === J(20) && l[0].auteur === 'Kevin', 'ligne : colonnes du contrat, box3, auteur = la personne connectée', l[0]);
  ok(g.journal().some(x => x.some(c => /prepa\.mode|prépa/i.test(String(c)))), 'écriture journalisée');
});
partie('4. prepa.mode : le box écrit « box3 », comme dans la table', () => {
  const g = monde({depart: 10}); const r = g.dire(K, 'prepa.mode', {id: 'MODEBOX3LONG', box: 'box3', mode: 'vl', du: J(10)});
  ok(r.ok === true && g.lignes('Lots_modes').length === 1 && g.lignes('Lots_modes')[0].box === 'box3', 'box « box3 » accepté, écrit « box3 »', r.erreur);
});
partie('4. droits et saisies : prepa.box', () => {
  const g = monde({depart: 10}); modes(g); a(10); const n = () => g.lignes('Prepa_box').length, nE = () => g.lignes('Effectifs_jour').length;
  for (const [qui, cle] of [['salarié', L], ['chauffeur', C]]) { ok(g.dire(cle, 'prepa.box', {box: '3', vaches: 6, jours: 1}).ok === false && nE() === 0, qui + ' : ne change pas la durée (et rien n\'est écrit à moitié)'); ok(g.dire(cle, 'prepa.box', {box: '3', zeo: 1}).ok === false, qui + ' : ne change pas le ZeoBooster'); }
  ok(n() === 0, 'refusé : aucune ligne', n()); ok(g.appel(C, 'prepa.box', {}).ok === true, 'un chauffeur lit les cartes');
  { const r = g.dire(C, 'prepa.box', {box: '3', vaches: 5}), l = g.lignes('Effectifs_jour'); ok(r.ok && r.cartes.find(c => c.box === '3').vaches === 5 && l.length === 1 && l[0].code_lot === 'BOX3' && l[0].effectif === 5 && l[0].source === 'main' && l[0].auteur === 'Tom' && String(l[0].date).replace(/^'/, '') === J(10), 'le chauffeur corrige le nombre : une ligne « main » dans Effectifs_jour', r.erreur || l); }
  for (const jours of [3, 0, 0.75, -1, 'deux']) ok(g.dire(X, 'prepa.box', {box: '3', vaches: 6, jours}).ok === false && n() === 0, 'durée refusée : ' + jours);
  for (const v of [-1, 6.5, 201, 'six', '=6']) ok(g.dire(K, 'prepa.box', {box: '3', vaches: v}).ok === false && nE() === 1, 'nombre refusé : ' + v);
  for (const jours of [0.5, 1, 1.5, 2]) ok(g.dire(X, 'prepa.box', {box: '3', vaches: 6, jours}).ok === true, 'responsable : durée acceptée ' + jours);
  ok(g.feuilles.Prepa_box.d[0][7] === 'jours' && g.lignes('Prepa_box').map(l => l.jours).join() === '0.5,1,1.5,2', 'colonne « jours » à la fin, en nombres', g.lignes('Prepa_box').map(l => l.jours));
  ok(g.dire(X, 'prepa.box', {box: '3', zeo: 1}).ok === false, 'responsable : ne change pas le ZeoBooster');
  const d = {box: '3', vaches: 8, jours: 1, _id: 'meme'}, avant = nE(); g.dire(X, 'prepa.box', d); g.dire(X, 'prepa.box', d); ok(nE() === avant + 1, 'même envoi reçu deux fois : une seule ligne', nE() - avant);
  const r = g.dire(K, 'prepa.box', {box: '3', vaches: 3, _cree: T0 - 26 * 36e5}); ok(r.ok && r.cartes.find(c => c.box === '3').vaches === 8 && nE() === avant + 2, 'comptage d\'hier resté sans réseau : écrit, mais ne passe pas devant celui d\'aujourd\'hui', r.erreur);
});
partie('4. onglet Effectifs_jour créé par le passage du matin, 5 colonnes, titres écrits autrement', () => {
  const g = monde({depart: 10}); modes(g); const sh = g.onglet('Effectifs_jour', ['Date', 'Code lot', 'Effectif', 'Source', 'Saisi le']); sh.largeur(5); sh.d.push(['10/03/2027', 'Box 3', '12', 'Horizon', '10/03/2027 05:41']);
  a(10); let p = g.plan(); ok(part(p) === 480 && /Horizon du 10\/03/.test(p.vl.prepa.source), 'lu quand même ; durée pas donnée : 2 jours', {part: part(p), s: p.vl.prepa.source});
  g.fait(X, 'prepa.box', {box: '3', vaches: 11, jours: 1}); ok(sh.d[0].length === 7 && sh.d[0].slice(5).join() === 'auteur,id' && sh.d[1][2] === '12' && sh.d[2][1] === 'BOX3' && sh.d[2][2] === 11, 'feuille agrandie, deux colonnes au bout, rien d\'effacé', sh.d);
  p = g.plan(); ok(part(p) === 220, 'le nombre tapé à la main passe devant', part(p));
});
partie('4. ce que la carte montre', () => {
  const g = monde({depart: 10}); modes(g); compter(g, 1); a(10); const r = g.appel(C, 'prepa.box', {}), c = r.cartes.find(x => x.box === '3'), b2 = r.cartes.find(x => x.box === '2');
  const mode = x => x.mode && typeof x.mode === 'object' ? x.mode.mode : x.mode;
  ok(mode(c) === 'vl' && mode(b2) === 'maguelo', 'modes du jour : box 3 « vl », box 2 « maguelo »', {b3: c.mode, b2: b2.mode});
  ok(creux(r, 'rationKg') === 240 && creux(r, 'pailleKg') === 48 && creux(r, 'zeoKg') === 18 && creux(r, 'total') === 306, 'calcul M7 : 240 + 48 + 18 = 306 kg', creux(r, 'calcul'));
  const rec = creux(r, 'recette'); ok(rec && rec.rationVL === 20 && rec.paille === 4 && rec.zeo === 1.5, 'recette rendue : 20 / 4 / 1,5', rec);
});

/* gardé de l'ancien test : ce que les nouvelles règles ne changent pas */
partie('4. ZeoBooster de Kevin, saisies refusées', () => {
  const g = monde({depart: 10}); modes(g); a(10);
  ok(g.dire(K, 'prepa.box', {box: '3', zeo: 1.5}).ok === false, 'ZeoBooster avant le nombre de vaches : refusé');
  compter(g, 1); a(10);
  const carte = r => r.cartes.find(c => c.box === '3');
  let r = g.fait(K, 'prepa.box', {box: '3', zeo: 0, depuis: J(8), revoir: J(20)}); ok(carte(r).zeo.kg === 0 && carte(r).zeo.depuis === J(8) && carte(r).zeo.revoir === J(20) && carte(r).vaches === 12, 'arrêté depuis…, à revoir le… ; le nombre reste', carte(r).zeo);
  let p = g.plan(); ok(p.vl.prepa.zeo === 0 && part(p) === 240 && /48 kg de paille \(pas de ZeoBooster\)/.test(etapes(p)), 'ZeoBooster arrêté : dit au chauffeur, la ration ne change pas', etapes(p));
  r = g.fait(X, 'prepa.box', {box: '3', vaches: 11}); ok(carte(r).zeo.kg === 0, 'le responsable change le nombre : le ZeoBooster reste arrêté');
  const nb = () => g.lignes('Prepa_box').length + g.lignes('Effectifs_jour').length, n = nb();
  for (const d of [{box: '4', vaches: 1}, {box: 'velage', zeo: 1}, {box: 'velage', jours: 1}, {box: ['3'], vaches: 1}, {box: '3'}, {box: '3', zeo: 16}, {box: '3', zeo: -1}, {box: '3', zeo: 'oui'}, {box: '3', revoir: J(14)}, {box: '3', zeo: 0, depuis: J(11)}, {box: '3', zeo: 0, depuis: '2027-02-30'}, {box: '3', zeo: 0, depuis: J(10), revoir: J(9)}, {box: '3', zeo: 1.5, revoir: J(14)}])
    ok(g.dire(K, 'prepa.box', d).ok === false && nb() === n, 'refusé, rien d\'écrit : ' + JSON.stringify(d));
  ok(g.appel(K, 'prepa.box', {box: '3', vaches: 2}).ok === false && nb() === n, 'sans _ecriture : refusé');
  ok(g.fait(C, 'prepa.box', {box: 'velage', vaches: 4}).cartes.find(c => c.box === 'velage').vaches === 4 && carte(g.appel(C, 'prepa.box', {})).vaches === 11, 'box vêlage : son nombre se change aussi, sans toucher au box 3');
});
partie('4. Kevin prévenu une seule fois ; vieux comptage', () => {
  let g = monde({depart: 10}); modes(g); a(10);
  const aKevin = () => g.lignes('Messages').filter(l => Object.values(l).some(x => /Box 3 :/.test(String(x)))).length;
  g.plan(); g.plan(); g.plan(K); ok(aKevin() === 1, 'nombre pas rempli, 3 lectures du plan : un seul message', aKevin());
  g = monde({depart: 10}); modes(g); compter(g, 2, 7); a(10); const p = g.plan();
  ok(p.vl.prepa.vaches === 12 && part(p) === 480 && alertes(p).some(x => /compté il y a 3 jours/.test(x)), 'compté il y a 3 jours : le nombre compte encore, et c\'est dit', alertes(p));
});

/* ---------- 5. « C'est donné », export Horizon ---------- */
partie('5. prepa.donnee', () => {
  const g = monde({depart: 10}); modes(g); compter(g, 1); a(10, '11:00'); const lire = () => g.lignes('Ajouts_hors_melangeuse');
  const d = {id: 'DONNE00001', box: '3', date: J(10), heure: '11:00', vaches: 12, jours: 1, paille: 48, zeo: 18};
  const r = g.dire(C, 'prepa.donnee', d); ok(r.ok === true, 'le chauffeur dit « c\'est donné »', r.erreur); g.dire(C, 'prepa.donnee', d); g.dire(C, 'prepa.donnee', {...d, _id: 'bis'});
  const l = lire(); ok(l.length === 2 && l.map(x => x.kg).sort((x, y) => x - y).join() === '18,48', 'deux lignes (paille 48, Zeo 18), le même id deux fois n\'en ajoute pas', l.map(x => x.kg));
  ok(l.length > 0 && g.feuilles.Ajouts_hors_melangeuse.d[0].join() === ENT_AJOUTS.join() && l.every(x => x.box === 'box3' && x.code_lot === 'PREPA' && x.vaches === 12 && x.jours === 1 && x.origine === 'confirmé' && x.auteur === 'Tom' && String(x.date).replace(/^'/, '') === J(10) && String(x.heure).replace(/^'/, '') === '11:00'), 'colonnes du contrat', l[0]);
  const s = g.dire(L, 'prepa.donnee', {...d, id: 'DONNE00002'}); ok(s.ok === true && lire().length === 4, 'un salarié aussi', s.erreur);
  ok(g.appel(K, 'prepa.donnee', {...d, id: 'DONNE00003'}).ok === false && lire().length === 4, 'sans _ecriture : refusé');
});
const passage = (g, j, lot, n, src = 'horizon') => g.onglet('Effectifs_jour', ['date', 'code_lot', 'effectif', 'source', 'saisi_le', 'auteur', 'id']).appendRow([J(j), lot, n, src, new VD(J(j) + 'T05:30:00'), 'passage du matin', '']);
partie('5. passage du matin ou nombre tapé : le plus récent, et la main devant le jour même', () => {
  const g = monde({depart: 10}); modes(g); const lire = () => { a(10); return g.plan().vl.prepa; };
  compter(g, 1, 8); passage(g, 9, 'BOX3', 7); let p = lire(); ok(p.vaches === 7 && p.kg === 140 && /Horizon du 09\/03/.test(p.source), 'passage du 9, saisie du 8 : 7 vaches, source et date dites', p);
  passage(g, 10, 'BOX3', 9); compter(g, 1, 10); p = lire(); ok(p.vaches === 12 && /à la main le 10\/03 par Xavier/.test(p.source), 'le 10 : 12 à la main passe devant 9', p.source);
  passage(g, 10, 'BOX3', 8); p = lire(); ok(p.vaches === 12, 'passage relancé plus tard le même jour : la main reste devant', p.vaches);
  passage(g, 11, 'BOX3', 5); passage(g, 9, 'BOX2', 10); passage(g, 9, 'VL_BREHAND', 201); p = lire(); ok(p.vaches === 12, 'ligne d\'un jour à venir, d\'un autre lot : pas prises', p.vaches);
  const c = g.appel(C, 'prepa.box', {}).cartes, b3 = c.find(x => x.box === '3'), b2 = c.find(x => x.box === '2');
  ok(b3.main === true && b3.horizon.vaches === 9 && b3.ancien === false && b2.ancien === true && b2.vaches === 10 && b2.vuLe === J(9) && b2.vuPar === 'Horizon' && b2.source === 'Horizon du 09/03', 'cartes : box 3 à la main (le premier passage disait 9), box 2 du passage de la veille : « ancien », avec date et source', {b3, b2});
  a(11); ok(g.plan().vl.prepa.vaches === 5, 'le lendemain, le nouveau passage passe devant');
  passage(g, 11, 'BOX3', 4); ok(g.plan().vl.prepa.vaches === 5, 'passage relancé : la PREMIÈRE ligne du jour reste');
  for (const n of ['', 'six', -1, 6.5]) passage(g, 11, 'BOX3', n); ok(g.plan().vl.prepa.vaches === 5, 'ligne illisible : sautée, jamais 0');
  a(14); ok(g.plan().vl.prepa.vaches === 5, '3 jours après : compte encore'); a(15); p = g.plan(); ok(p.vl === undefined ? false : p.vl.prepa.manque === true && part(p) === 0, '4 jours après : plus pris, 0 kg et c\'est dit');
});
partie('5. pas de ligne dans Effectifs_jour : les cases du passage du matin', () => {
  const g = monde({depart: 10}); modes(g); const sh = g.G.SpreadsheetApp.getActive().insertSheet('Réglages génisses'); for (let i = 1; i <= 12; i++) sh.d.push(['', '']);
  sh.d[9] = ['Box 2', 10]; sh.d[10] = ['Box 3', 6]; a(10); let p = g.plan().vl.prepa;
  ok(p.vaches === 6 && p.kg === 240 && /passage Horizon, date inconnue/.test(p.source), 'box 3 : 6 vaches, « date inconnue » dit', p);
  let c = g.appel(C, 'prepa.box', {}).cartes; ok(c.find(x => x.box === '2').vaches === 10 && c.find(x => x.box === '2').source === 'passage Horizon, date inconnue' && !c.find(x => x.box === 'velage'), 'box 2 : 10 ; box vêlage : case vide, pas montré', c);
  g.fait(C, 'prepa.box', {box: '3', vaches: 5}); ok(g.plan().vl.prepa.vaches === 5, 'corrigé à la main : 5');
  g.feuilles.Effectifs_jour.d.splice(1); sh.d[10] = ['Box 2', 6]; ok(g.plan().vl.prepa.manque === true && part(g.plan()) === 0, 'la feuille a bougé (la ligne dit « Box 2 ») : pas pris, 0 kg');
  sh.d[10] = ['Box 3', '']; ok(g.plan().vl.prepa.manque === true && part(g.plan()) === 0 && /pas rempli/.test(etapes(g.plan())), 'case vide : 0 kg et c\'est dit');
  sh.d[10] = ['Box 3', 0]; ok(g.plan().vl.prepa.manque === false && part(g.plan()) === 0, 'case à 0 : box vide, pas d\'alerte');
});

/* ---------- 5 ter. la base telle qu'elle est en ligne depuis la 0.6.6 ---------- */
partie('5. onglets créés par la version 0.6.6 : lus et complétés tels quels', () => {
  const g = monde({depart: 10}); modes(g); a(10);
  const E66 = ['horodatage', 'saisi_le', 'prenom', 'box', 'zeo_kg_vache', 'zeo_depuis', 'zeo_revoir', 'jours'], pb = g.onglet('Prepa_box', E66); pb.d.push([new g.D(), new VD(T0 - 6e4), 'Kevin', '3', 1, "'" + J(10), '', 1]);
  passage(g, 10, 'BOX3', 12); let p = g.plan(); ok(part(p) === 240 && p.vl.prepa.zeo === 12, 'Prepa_box de la 0.6.6 (sans colonne « vaches ») : durée 1 jour et 1 kg de ZeoBooster lus', p.vl.prepa);
  g.fait(X, 'prepa.box', {box: '3', jours: 2}); ok(pb.d[0].join() === E66.join() && pb.d.length === 3 && part(g.plan()) === 480, 'durée changée : même onglet, mêmes colonnes, une ligne de plus', pb.d);
});
partie('5. nombre absurde écrit par le passage du matin', () => {
  const g = monde({depart: 10}); modes(g); passage(g, 9, 'BOX3', 6); passage(g, 10, 'BOX3', 202); a(10); let p = g.plan();
  ok(p.vl.prepa.manque === true && part(p) === 0 && /pas rempli/.test(etapes(p)), '202 vaches au box 3 : pas cru, 0 kg et c\'est dit', p.vl.prepa);
  g.fait(C, 'prepa.box', {box: '3', vaches: 6}); ok(part(g.plan()) === 240, 'corrigé à la main : 6 vaches, 2 jours, 240 kg');
});

/* ---------- 6. tirages : calcul écrit à part (20 / 4 / 1,5 par vache et par jour) ---------- */
partie('6. 200 tirages', () => {
  const g = monde({depart: 10}); modes(g); a(10); g.fait(K, 'prepa.box', {box: '3', vaches: 1, jours: 1});
  let graine = 109, srv = 0, plan = 0; const hasard = n => { graine = (graine * 1103515245 + 12345) % 2147483648; return Math.floor(graine / 2147483648 * n); };
  const base = INV.map(x => ({aliment: x[1], ms: x[2], kgBrut: x[3] * 100 / x[2]}));
  for (let i = 0; i < 200; i++) {
    const n = i % 21, j = [0.5, 1, 1.5, 2][hasard(4)];
    g.feuilles.Prepa_box.d.push([new g.D(), new VD(T0 + 1000 + i), 'Kevin', '3', '', '', '', j]); g.feuilles.Effectifs_jour.d.push([J(10), 'BOX3', n, 'main', new VD(T0 + 1000 + i), 'Kevin', '']);
    const s = g.executer(`prepa_pourPlan_("${J(10)}")`); if (s.vaches !== n || s.jours !== j || Math.abs(s.paille - n * 4 * j) > (n * 4 * j >= 100 ? 2.5 : 0.5) /* 5 kg près à partir de 100 kg (décision 10) */ || Math.abs(s.zeo - n * 1.5 * j) > 0.5) srv++;
    const p = g.executer('mel_vlPrepa_')({prepa: {vaches: 16}}, 'Europe/Paris', J(10), base); if (p.vaches !== n || p.kg !== n * 20 * j) plan++;
  }
  ok(srv === 0, `prepa_pourPlan_ : ${srv} écart`); ok(plan === 0, `mel_vlPrepa_, ration à garder : ${plan} écart`);
});
/* ---------- 7. la recette, écrite par l'action ---------- */
partie('7. prepa.recette', () => {
  const g = monde({depart: 10, recette: false}); modes(g); compter(g, 1); a(10); const n = () => g.lignes('Ration_reference').length, d = {id: 'RECETTE001', du: J(10), ration_vl: 20, paille: 4, zeo: '1,5', code_paille: 'A901', code_zeo: 'a902', motif: '=test'};
  for (const [qui, cle] of [['chauffeur', C], ['responsable', X]]) ok(g.dire(cle, 'prepa.recette', d).ok === false && n() === 0, qui + ' : refusé');
  ok(g.appel(K, 'prepa.recette', d).ok === false && n() === 0, 'sans _ecriture : refusé');
  for (const f of [{du: '2027-02-30'}, {du: ''}, {ration_vl: 0}, {ration_vl: 220}, {ration_vl: ''}, {paille: -1}, {zeo: 15}, {zeo: 'x'}, {code_paille: '=A1'}]) ok(g.dire(K, 'prepa.recette', {...d, ...f}).ok === false && n() === 0, 'refusé, rien d\'écrit : ' + JSON.stringify(f));
  ok(part(g.plan()) === 0, 'avant : 0 kg'); const r = g.fait(K, 'prepa.recette', d), l = g.lignes('Ration_reference');
  ok(g.feuilles.Ration_reference.d[0].join() === ENT_RATION.join() && l.length === 3 && l.map(x => [x.version, x.code_lot, x.ordre, x.code, x.type_valeur, x.valeur, x.role].join('/')).join() === '1/PREPA/1//kg_brut_vache/20/ration_vl,1/PREPA/2/A901/kg_brut_vache/4/paille,1/PREPA/3/A902/kg_brut_vache/1.5/zeo', '3 lignes, colonnes de la ration de référence', l);
  ok(l[0].motif === "'\u2060=test", 'motif qui commence par = : gardé en texte (apostrophe et marque invisible de l\'entrée, Api.gs 0.6.7)', l[0].motif); ok(part(g.plan()) === 240 && r.recettes.length === 1 && r.recettes[0].du === J(10), 'après : 240 kg, version rendue', r.recettes);
  g.fait(K, 'prepa.recette', {...d, id: 'RECETTE002'}); ok(n() === 3, 'la même recette à la même date : rien de plus');
  g.fait(K, 'prepa.recette', {...d, id: 'RECETTE003', du: J(12), ration_vl: 25}); ok(n() === 6 && part(g.plan()) === 240, 'recette à venir : ne change rien aujourd\'hui'); a(12); ok(part(g.plan()) === 300, 'le 12 : la nouvelle', part(g.plan()));
  g.feuilles.Ration_reference.d.splice(6, 1); ok(part(g.plan()) === 0 && alertes(g.plan()).some(x => /Recette/.test(x)), 'version incomplète (sans ZeoBooster) : 0 kg et c\'est dit, l\'ancienne ne revient pas en silence');
});
/* ---------- 8. un texte ne devient jamais une formule ---------- */
partie('8. textes et formules', () => {
  const g = monde({depart: 10}); const f = g.executer('prepa_case_');
  for (const t of ['=1+1', '+33', '-2', '@x', '  =1', '\u00a0+1', '\t-1', '\n@a', '\u200b=1', '\u200c=1', '\u200d+1', '\u200e-1', '\u200f@a', '\u2060=1', '\ufeff=1', ' \u200c\u2060 =1', '\u00ad=1', '\u202e=1', '\u3164@a']) ok(f(t) === "'" + t, 'protégé : ' + JSON.stringify(t), f(t));
  g.executer('__case = caseApi_; caseApi_ = undefined'); for (const t of ['=1', '+33', '\u200c=1', '\u200d=1', '\u200e=1', '\u200f=1', '\u2060=1']) ok(f(t) === "'" + t, 'protégé aussi sans caseApi_ (ancien Api.gs) : ' + JSON.stringify(t), f(t)); ok(f('Kevin') === 'Kevin' && f(12) === 12, 'sans caseApi_ : le reste pas changé'); g.executer('caseApi_ = __case');
  for (const v of ['Kevin', 'a=b', "'2027-03-10", '', 12, -1]) ok(f(v) === v, 'pas changé : ' + JSON.stringify(v), f(v));
  a(10); g.fait(K, 'prepa.mode', {id: 'MODEFORMUL', box: '3', mode: 'vl', du: J(10), motif: ' =IMPORTXML("x")'}); ok(g.lignes('Lots_modes')[0].motif === '\'\u2060 =IMPORTXML("x")', 'motif du mode : gardé en texte', g.lignes('Lots_modes')[0].motif);
});
console.log(`prepa_gs_test : ${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
