/* « − 1 h » (ordre D-00) : kilos ôtés, part de la prépa, phrases vraies, commande de Kevin, et rien de changé sans heures
   enlevées (comparé à 4c75f24). Ration INVENTÉE (alim_feuille_fictive), faux services Google, tirages répétables.
   Usage : node tests/moins_une_heure_gs_test.js   (AVANT=<commit> pour comparer à un autre code) */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), cp = require('child_process'), fs = require('fs'), path = require('path'), F = require('./faux_google'), fic = require('./alim_feuille_fictive');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const AVANT = process.env.AVANT || '4c75f24', FICH = ['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs', 'apps-script/Commande.gs'];
const K = 'CLEKEVIN000000000001', KEV = '{prenom: "Kevin", role: "kevin"}';
const VD = Date; let T0 = 0;
const figer = V => { const D = function (...z) { return z.length ? new V(...z) : new V(T0); }; D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; return D; };
const src = (f, v) => v ? cp.execFileSync('git', ['show', v + ':' + f], {cwd: F.RACINE, encoding: 'utf8'}) : fs.readFileSync(path.join(F.RACINE, f), 'utf8');
/* le planificateur (fonction pure) est joué hors du bac à sable : mêmes résultats, beaucoup plus vite */
const natif = v => { const s = src('apps-script/Melangeuse.gs', v), i = s.indexOf('function mel_planifier_(o)'), j = s.indexOf('/* ---------- lectures pour le planning', i); return new Function(/var MEL_JOURS_FR = [^\n]*/.exec(s)[0] + '\n' + /function mel_jourSemaine_[^\n]*/.exec(s)[0] + '\n' + s.slice(i, j) + '\nreturn mel_planifier_;')(); };
const NATIF = {nouveau: natif(''), avant: natif(AVANT)};
const alea = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const p2 = n => String(n).padStart(2, '0'), iso = t => { const d = new VD(t); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const tirage = i => { const r = alea(i * 7919 + 17), de = l => l[Math.floor(r() * l.length)];
  return {jour: 21 + Math.floor(r() * 7), heure: de(['06:00', '07:00', '08:10', '09:00', '11:00', '14:00']), vaches: 60 + Math.floor(r() * 180), resteMin: de([0, 0, 60, 180, 480, 840]),
    prepa: de([0, 0, 1, 1, 2, 8]), jours: de([1, 2]), reglage: de([{}, {}, {}, {nb_melangeuses: 2}, {nb_melangeuses: 1}, {mel2Quand: 'soir', mel2Heure: '17:30'}]), h: de([0.5, 1, 1, 2, 3, 4, 5, 6])}; };
function monde(w, version) {
  T0 = new VD(`2026-12-${w.jour}T${w.heure}:00`).getTime();
  const g = F.creer({colonnes: 26}); g.G.Date = figer(vm.runInContext('Date', g.G));
  FICH.forEach(f => vm.runInContext(src(f, version), g.G, {filename: (version || '') + f}));
  g.G.mel_planifier_ = NATIF[version ? 'avant' : 'nouveau'];
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}}); g.personnes([{prenom: 'Kevin', role: 'kevin'}]);
  const regler = (c, v) => g.executer(`ecrireReglageApi_(${KEV}, "${c}", "${v}", "", "melangeuse")`);
  g.executer(`ecrireReglageApi_(${KEV}, "acces.semaine_test", "non", "", "acces")`);
  regler('melangeuse.prepa_mode', w.prepa ? 'vl' : 'arret'); regler('melangeuse.prepa_jours', w.jours); regler('melangeuse.vl_max_kg', 10000);
  const ss = g.G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
  const f = fic(); f.Prepa = [['x'], ['Jours couverts', w.jours], ['Total vaches', w.prepa]];
  Object.keys(f).forEach(n => { const sh = ss.insertSheet(n); f[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? (/^1899/.test(v.__d) ? String(v.__d).slice(11, 16) : new (g.G.Date)(v.__d)) : v))); });
  g.executer(`mel_ajouter_(REFUS_ONGLET, REFUS_ENTETES, {horodatage: new Date(), date: "'${iso(T0)}", heure: "'05:30", prenom: "Kevin", id: "RS", code_lot: "VL_BREHAND", lot: "VL", kg_restant: 300, reste_min: ${w.resteMin}, heure_fin: "'09:00", chauffe: "non", cas: 3, consigne: "ok"})`);
  return g;
}
let nid = 0;
const jour = (g, d) => g.appel(K, 'melangeuse.vljour', {_ecriture: true, _id: 'j' + (++nid), _cree: T0, _envoi: T0, ...d});
const vl = P => P.tournees.filter(t => /^VL/.test(t.id) && !t.faitAilleurs);
const somme = t => t.lignes.reduce((s, l) => s + l.cible, 0);
const prepaDe = P => vl(P).reduce((s, t) => s + (t.autreLot ? t.autreLot.kg : 0), 0);
const min = h => +h.slice(0, 2) * 60 + +h.slice(3, 5);
const phraseDe = P => P.vl.avertissements.find(x => /de ration en moins aujourd/.test(x));

/* ---------- 1. 300 tirages avec des heures enlevées ---------- */
const cas = {kilos: [], uneDePlus: [], plafond: [], prepa: [], dit: [], retiree: [], fausse: []};
const vu = {moins: 0, vide: 0, retiree: 0, petitePrepa: 0, prepa: 0, deux: 0, soir: 0};
/* en plus, cas dirigés : 2e mélangeuse « à l'heure choisie » (elle arrive en cours de journée, l'auge peut être vide après) */
const diriges = [];
for (const vaches of [120, 150, 180]) for (const h of [3, 5, 6]) for (const resteMin of [0, 180]) for (const mel2_heure of ['12:00', '14:00'])
  diriges.push({jour: 22, heure: '07:00', vaches, resteMin, prepa: 0, jours: 2, reglage: {mel2Quand: 'soir', mel2Heure: mel2_heure}, h});
const tous = Array.from({length: 300}, (_, i) => tirage(i)).concat(diriges);
for (let i = 0; i < tous.length; i++) {
  const w = tous[i], g = monde(w), d = {vaches: w.vaches, ...w.reglage}, A = jour(g, d), B = jour(g, {...d, ajustH: -w.h});
  const nom = i + ' ' + JSON.stringify(w);
  if (!A.ok || !B.ok || A.vl.erreur || B.vl.erreur) { cas.kilos.push(nom + ' erreur ' + (A.erreur || B.erreur || A.vl.erreur || B.vl.erreur)); continue; }
  const C = B.vl.C, a = vl(A), b = vl(B), ote = A.vl.resteACharger - B.vl.resteACharger;
  const dispo = A.vl.resteACharger - A.vl.prepaJour, demande = Math.min(w.h * C, dispo);
  if (a.length > 1) vu.deux++; if (w.reglage.mel2Quand) vu.soir++;
  /* x h enlevées = x h de kilos en moins (et moins de 50 kg de plus quand une mélangeuse presque vide est retirée) */
  if (ote < demande - 3 || ote > demande + 52) cas.kilos.push(nom + ' ôté ' + ote + ' pour ' + Math.round(demande));
  if (Math.abs(b.reduce((s, t) => s + somme(t), 0) - B.vl.resteACharger) > 8) cas.kilos.push(nom + ' lignes et total différents');
  if (b.length > a.length) cas.uneDePlus.push(nom);
  if (b.some(t => somme(t) > 10000.5)) cas.plafond.push(nom);
  if (prepaDe(A)) { vu.prepa++; if (prepaDe(A) < 50) vu.petitePrepa++; }
  if (prepaDe(A) !== prepaDe(B) || A.vl.prepaJour !== B.vl.prepaJour) cas.prepa.push(nom + ' ' + prepaDe(A) + ' → ' + prepaDe(B));
  const dites = B.vl.avertissements.filter(x => /mélangeuse.*est supprimée/.test(x));
  if (b.length < a.length) vu.retiree++;
  if (dites.length !== a.length - b.length) cas.retiree.push(nom + ' ' + a.length + ' → ' + b.length + ' ' + JSON.stringify(dites));
  /* la phrase : heures justes, et suite vraie d'après la ration prévue à l'auge demain (plan sans les heures enlevées) */
  const ph = phraseDe(B);
  if (ote < 0.06 * C) { if (ph && ote < 1) cas.dit.push(nom + ' phrase sans rien d\'ôté'); continue; }
  if (!ph) { cas.dit.push(nom + ' pas de phrase'); continue; }
  if (Math.abs(parseFloat(ph.replace(',', '.')) - ote / C) > 0.06) cas.dit.push(nom + ' heures : ' + ph);
  const dem = A.vl.semaine[1], T1 = 1440 + min(dem.heure), reste = dem.resteH - ote / C;   // heures à l'auge demain
  /* secours (« Même avec 2 mélangeuses pleines ») : le planning y met 0 partout comme reste, on ne s'y fie pas */
  const secours = A.vl.avertissements.some(x => /^Même avec/.test(x));
  /* rejoué à la minute : l'auge depuis maintenant, les mélangeuses annoncées, jusqu'à la ration de demain */
  let t = min(w.heure), s = B.vl.stock.kg, premier = null, trou = 0;   // avant la 2e : un trou de moins de 6 min (arrondi des heures) ne compte pas
  const liv = b.map(x => ({t: min(x.heure), kg: somme(x) - (x.autreLot ? x.autreLot.kg : 0)})).concat([{t: T1, kg: 0}]);
  liv.forEach((l, k) => { for (; t < l.t; t++) { s -= C / 60; if (s <= 0) { if (premier === null && (l.t === T1 || (k > 0 && ++trou >= 6))) premier = t; s = 0; } } s += l.kg; });
  if (/il en restera moins/.test(ph)) {
    vu.moins++;
    if (premier !== null || !(s > 0) || (!secours && !(reste > 0))) cas.fausse.push(nom + ' reste ' + reste.toFixed(2) + ' : ' + ph);
    continue;
  }
  const m = ph.match(/l'auge sera vide (aujourd'hui|cette nuit|demain) vers (\d\d:\d\d)(?:, avant la ration prévue (demain )?à (\d\d:\d\d))?\.$/);
  if (!m) { cas.fausse.push(nom + ' ' + ph); continue; }
  vu.vide++;
  const dit = min(m[2]) + (m[1] === 'aujourd\'hui' ? 0 : 1440);
  const auPlusTard = premier === null ? T1 : premier;
  if (Math.abs(dit - auPlusTard) > 8) cas.fausse.push(nom + ' vide à ' + dit + ' / ' + auPlusTard + ' : ' + ph);
  if (!secours && reste > 0.2 && b.length < 2 && a.length < 2) cas.fausse.push(nom + ' il restait ' + reste.toFixed(2) + ' h : ' + ph);
  if (m[4] && !(min(m[4]) + (m[3] ? 1440 : 0) > dit)) cas.fausse.push(nom + ' ration avant le vide : ' + ph);
}
const voir = l => l.length ? ' : ' + l.length + '\n      ' + l.slice(0, 4).join('\n      ') : ' : 0';
ok(!cas.kilos.length, '300 tirages et ' + diriges.length + ' cas à l\'heure choisie : x h enlevées = x h de kilos en moins' + voir(cas.kilos));
ok(!cas.uneDePlus.length, 'jamais une mélangeuse de plus' + voir(cas.uneDePlus));
ok(!cas.plafond.length, 'jamais plus de 10 000 kg' + voir(cas.plafond));
ok(!cas.prepa.length, 'la part de la prépa reste entière' + voir(cas.prepa));
ok(!cas.retiree.length, 'chaque mélangeuse retirée est dite' + voir(cas.retiree));
ok(!cas.dit.length, 'la phrase est là, avec les bonnes heures' + voir(cas.dit));
ok(!cas.fausse.length, 'phrases fausses' + voir(cas.fausse));
ok(vu.moins > 5 && vu.vide > 30 && vu.retiree > 5 && vu.petitePrepa > 5 && vu.deux > 20, 'les tirages couvrent les cas : ' + JSON.stringify(vu));

/* ---------- 2. commande de Kevin : « − 1 h » ne change rien, et le dit ---------- */
{ const w = {jour: 22, heure: '08:10', vaches: 150, resteMin: 180, prepa: 0, jours: 2}, g = monde(w), P0 = jour(g, {vaches: w.vaches});
  const base = P0.vl.base, S = base.reduce((s, x) => s + x.kgBrut, 0), lignes = base.map(x => ({cle: x.cle, code: x.code, aliment: x.aliment, kg: Math.round(4000 * x.kgBrut / S * 10) / 10, ms: x.ms}));
  const total = Math.round(lignes.reduce((s, x) => s + x.kg, 0) * 10) / 10;
  const R = g.appel(K, 'melangeuse.commander', {_ecriture: true, _id: 'cmd', _cree: T0, _envoi: T0, id: 'c1', date: iso(T0), depart: {type: 'poids', cle: lignes[0].cle, kg: lignes[0].kg}, lignes, total, prepaKg: 0, equilibre: {etat: 'vert'}});
  const A = jour(g, {vaches: w.vaches}), B = jour(g, {vaches: w.vaches, ajustH: -1}), texte = 'Taille choisie par Kevin : − 1 h ne change rien.';
  ok(R.ok && A.vl.commande && B.vl.avertissements.includes(texte), 'commande de Kevin et − 1 h : la phrase s\'affiche ' + (R.erreur || ''));
  ok(JSON.stringify(B.tournees) === JSON.stringify(A.tournees) && !phraseDe(B), 'et les kilos ne bougent pas, sans autre phrase sur les heures');
  ok(!A.vl.avertissements.includes(texte), 'sans heures enlevées : pas de phrase'); }

/* ---------- 2 bis. « Mélangeuse de 10 t » lancée : « − 2 h » n'ôte rien, et le dit ---------- */
{ const w = {jour: 22, heure: '07:00', vaches: 150, resteMin: 60, prepa: 0, jours: 2}, g = monde(w), texte = 'Mélangeuse pleine choisie : − 1 h ne change rien.';
  const A = jour(g, {vaches: w.vaches, dixT: 1}), B = jour(g, {vaches: w.vaches, ajustH: -2});
  ok(A.ok && B.ok && vl(A).length === 1 && Math.abs(somme(vl(A)[0]) - 10000) < 8 && JSON.stringify(B.tournees) === JSON.stringify(A.tournees), 'mélangeuse de 10 t et − 2 h : les kilos ne bougent pas');
  ok(B.vl.avertissements.includes(texte) && !phraseDe(B), 'et la phrase « Mélangeuse pleine choisie » s\'affiche, sans autre phrase sur les heures');
  ok(!A.vl.avertissements.includes(texte), '10 t sans heures enlevées : pas de phrase'); }

/* ---------- 3. sans heures enlevées : réponses identiques au code d'avant ---------- */
const diff = [];
for (let i = 0; i < 200; i++) {
  const w = tirage(1000 + i), d = {vaches: w.vaches, ...w.reglage, ...(i % 3 === 1 ? {ajustH: 1 + i % 5} : {})};
  const N = jour(monde(w), d), V = jour(monde(w, AVANT), d);
  /* le numéro de version change à chaque mise en ligne (0.7.1) : il n'est pas un kilo, il n'est pas comparé */
  const sansVersion = x => JSON.stringify(x, (k, v) => /version/i.test(k) ? undefined : v);
  if (!N.ok || sansVersion(N) !== sansVersion(V)) diff.push(i + ' ' + JSON.stringify(w));
}
ok(!diff.length, '200 tirages sans heures enlevées : identiques à ' + AVANT + voir(diff));

console.log(`moins_une_heure_gs_test : ${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
