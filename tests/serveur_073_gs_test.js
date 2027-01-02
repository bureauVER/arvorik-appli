/* v0.7.3 – testeur T1 : le serveur ASSEMBLÉ (tous les .gs), attentes écrites d'après le contrat. Ferme, recette et personnes INVENTÉES.
   Usage : node tests/serveur_073_gs_test.js   (PARTIE=n pour une seule partie, HASARD=nombre d'enchaînements, GRAINE=départ) */
'use strict';
const M = require('./serveur_073_monde');
const {monde, K, L, P, X, h, a, iso, LG, tot, mel, commander, vls, kg, total, peser, finir} = M;
let nOk = 0, nKo = 0;
const ok = (c, m, recu) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && recu !== undefined ? ' · reçu : ' + JSON.stringify(recu).slice(0, 500) : '')); };
const egal = (x, y, m) => ok(JSON.stringify(x) === JSON.stringify(y), m, {recu: x, attendu: y});
const voir = m => console.log('VU    ' + m);   // constat, ni réussite ni échec
const partie = (n, titre, f) => { if (process.env.PARTIE && Number(process.env.PARTIE) !== n) return; console.log('--- ' + n + '. ' + titre); try { f(); } catch (e) { ok(false, 'partie ' + n + ' arrêtée : ' + (e.stack || e).toString().slice(0, 600)); } };
const C1 = LG(70, 2160, 826, 216, 19.1), C2 = LG(60, 1900, 700, 190, 17), C3 = LG(40, 1200, 450, 120, 11);
const att = l => Object.fromEntries(l.map(x => [x.code, x.kg])), trie = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
const somme = l => l.reduce((s, x) => s + x, 0);
const sommeBox = al => al && al.parBox ? somme(al.parBox.map(b => b.kg)) : null;

/* ================= 1 ================= */
partie(1, 'deux mélangeuses + prépa des 2 box', () => {
  const g = monde(), prepa0 = g.plan().vl.prepa, part = prepa0.kg;
  ok(commander(g, [mel('A', 1, C1, {prepaKg: part}), mel('B', 2, C2)]).ok, 'Kevin envoie les 2');
  const p = g.plan(L), pk = g.plan(K), [v1, v2] = vls(p);
  egal([vls(p).length, v1.id, v2.id], [2, 'VL1', 'VL2'], 'VL1 et VL2');
  egal([trie(kg(v1)), trie(kg(v2))], [trie(att(C1)), trie(att(C2))], 'kilos au dixième');
  egal([p.code, /^[A-HJ-NP-Z2-9]{4}$/.test(p.code)], [pk.code, true], 'même code chauffeur et Kevin, 4 signes');
  const al = v1.autreLot;
  egal([al && al.kg, al && al.nom, v2.autreLot], [part, 'les box 2 et 3', null], 'la prépa sur VL1 seulement');
  egal(sommeBox(al), al.kg + al.paille + al.zeo, 'parBox : somme au kilo près = ration + paille + ZeoBooster');
  egal(al.parBox.map(b => [b.box, b.vaches]), [[2, 5], [3, 7]], 'parBox : les vaches de chaque box');
  egal(al.parBox.map(b => b.kg), [Math.round((part + 96 + 36) * 5 / 12), (part + 132) - Math.round((part + 132) * 5 / 12)], 'au prorata (recette inventée 20/4/1,5 × 12 vaches × 2 j)');
  const avant2 = JSON.stringify(v2.lignes);
  a('2027-01-05', '08:00'); peser(g, 'M1', v1);
  egal(JSON.stringify(vls(g.plan())[1].lignes), avant2, 'VL1 pesée : VL2 ne bouge pas');
  g.fait(L, 'prepa.donnee', {id: 'DONNEE000001', box: 'prepa', date: iso(), heure: '08:20', vaches: 12, jours: 2, paille: al.paille, zeo: al.zeo});
  const mi = g.plan(); egal([JSON.stringify(vls(mi)[1].lignes) === avant2, vls(mi)[0].autreLot && vls(mi)[0].autreLot.kg], [true, part], 'après la paille (avant « Terminé ») : VL1 garde sa part, VL2 pareille');
  a('2027-01-05', '08:40'); finir(g, 'M1', v1);
  let q = g.plan(); let [w1, w2] = vls(q);
  egal([w1.id, !!w1.faitAilleurs, !!q.faits.VL1, w2.id, JSON.stringify(w2.lignes) === avant2, w2.autreLot], ['VL1', true, true, 'VL2', true, null], 'VL1 faite, VL2 identique, sans prépa');
  egal(q.vl.prepa.donneeAujourdhui, true, 'prépa notée donnée');
  ok(!q.vl.avertissements.some(x => /Kevin doit la refaire|une part est déjà prévue/.test(x)), 'aucune fausse alerte prépa après VL1', q.vl.avertissements);
  egal(g.lignes('Ajouts_hors_melangeuse').map(x => x.box).sort(), ['box2', 'box2', 'box3', 'box3'], 'paille et ZeoBooster : une ligne par box et par aliment');
  a('2027-01-05', '10:00'); peser(g, 'M2', w2); finir(g, 'M2', w2);
  q = g.plan(); egal(vls(q).map(t => [t.id, !!t.faitAilleurs, t.autreLot]), [['VL1', true, null], ['VL2', true, null]], 'les 2 faites, aucune de plus');
  /* lendemain : prépa de 2 jours, pas redemandée */
  a('2027-01-06', '06:00'); q = g.plan();
  egal(vls(q).map(t => t.autreLot).filter(Boolean), [], 'lendemain (sans commande) : prépa pas redemandée');
  ok(/jour 2 sur 2/.test(q.vl.prepa.note || ''), 'lendemain : « jour 2 sur 2 »', q.vl.prepa.note);
  ok(commander(g, [mel('C', 1, C3), mel('D', 2, C3)]).ok, 'lendemain : Kevin commande sans prépa');
  egal(vls(g.plan()).map(t => t.autreLot), [null, null], 'lendemain avec commandes : pas de prépa');
  a('2027-01-07', '06:00'); q = g.plan(); ok(vls(q).some(t => t.autreLot && t.autreLot.code === 'PREPA'), 'le 3e jour : la prépa revient', vls(q).map(t => t.autreLot));
});
partie(1, 'VL2 chargée avant VL1 ; box 2 à 0 ; box manquant', () => {
  const g = monde({box: [0, 12]});
  commander(g, [mel('A', 1, C1, {prepaKg: 480}), mel('B', 2, C2)]);
  let [v1, v2] = vls(g.plan());
  egal(v1.autreLot.parBox, [{box: 2, vaches: 0, kg: 0}, {box: 3, vaches: 12, kg: 612}], 'box 3 = tout, box 2 = 0');
  a('2027-01-05', '08:00'); peser(g, 'M2', v2); a('2027-01-05', '08:20'); finir(g, 'M2', v2);
  const q = g.plan(); egal(vls(q).map(t => [t.id, !!t.faitAilleurs, t.autreLot && t.autreLot.kg]), [['VL1', false, 480], ['VL2', true, null]], 'VL2 d\'abord : VL1 garde la prépa');
  egal(trie(kg(vls(q)[0])), trie(att(C1)), 'et ses kilos');
  const m = monde({box: [null, 7].map(x => x === null ? 0 : x), prepa: false});
  m.fait(K, 'prepa.mode', {id: 'MODEDEPART2', box: '3', mode: 'vl', du: '2027-01-02'}); m.fait(X, 'prepa.box', {box: '3', vaches: 7});
  const z = m.plan(); egal([z.vl.prepa.manque, z.vl.prepa.kg, vls(z).some(t => t.autreLot)], [true, 0, false], 'box 2 jamais compté : rien de deviné');
  ok(/Box 2/.test(z.vl.prepa.alerte), 'la phrase dit « Box 2 »', z.vl.prepa.alerte);
});
partie(1, 'kilos par box : la somme tombe juste pour beaucoup de répartitions', () => {
  const g = monde(); let mauvais = [];
  for (let n2 = 0; n2 <= 14; n2 += 1) for (let n3 = 0; n3 <= 14; n3 += 2) for (const jours of [0.5, 1, 1.5, 2]) {
    if (!(n2 + n3)) continue;
    const t = Math.round(((n2 + n3) * 20 * jours + Math.round((n2 + n3) * 4 * jours * 10) / 10 + Math.round((n2 + n3) * 1.5 * jours * 10) / 10) * 10) / 10;
    const r = g.executer(`prepa_parBox_(${t}, [{box:2,vaches:${n2}},{box:3,vaches:${n3}}])`);
    if (Math.abs(r[0].kg + r[1].kg - t) > 0.05 || (!n2 && r[0].kg) || (!n3 && r[1].kg)) mauvais.push([n2, n3, jours, r[0].kg, r[1].kg, t]);
  }
  egal(mauvais.slice(0, 5), [], 'somme exacte, box vide à 0');
});

/* ================= 2 ================= */
const idR = (() => { let i = 0; return p => p + String(++i).padStart(6, '0'); })();
partie(2, 'le code de la ration', () => {
  const g = monde();
  commander(g, [mel('A', 1, C1, {prepaKg: 480}), mel('B', 2, C2)]);
  const c0 = g.code(); egal([g.code(K), g.code(P), g.code(X)], [c0, c0, c0], '4 personnes : même code');
  const meme = (m, f) => { g.attendre(); const av = g.code(); f(); g.attendre(); const ap = g.code(); egal(ap, av, 'code INCHANGÉ : ' + m); };
  const change = (m, f) => { g.attendre(); const av = g.code(); f(); const ap = g.code(); ok(ap !== av, 'code changé : ' + m, [av, ap]); return ap; };
  a('2027-01-05', '08:00');
  const [v1, v2] = vls(g.plan());
  meme('pesée (1 aliment)', () => peser(g, 'M1', v1, 1));
  meme('pesées finies', () => peser(g, 'M1', v1));
  meme('prepa.donnee', () => g.fait(L, 'prepa.donnee', {id: 'DONNEE000002', box: 'prepa', vaches: 12, jours: 2, paille: 96, zeo: 36}));
  meme('fin de VL1', () => finir(g, 'M1', v1));
  meme('pesée et fin de VL2', () => { peser(g, 'M2', v2); finir(g, 'M2', v2); });
  meme('refus du matin', () => g.fait(P, 'refus.enregistrer', {id: 'REFUS0000001', lot: 'VL_BREHAND', kgRestant: 350, chauffe: 'non', cas: 3, fin: '05:00'}));
  meme('auge', () => g.fait(P, 'auge.evenement', {id: 'AUGE00000001', type: 'jete', couloir: 'nord', valeur: 100, unite: 'kg'}));
  meme('chauffeur du jour', () => g.fait(K, 'melangeuse.chauffeur', {prenom: 'Paul'}));
  meme('bouses', () => g.fait(L, 'melangeuse.bouses', {niveau: 'normales', lot: 'VL_BREHAND'}));
  change('commande n° 2 refaite', () => commander(g, [mel('B2', 2, C3)]));
  change('commande annulée', () => g.fait(K, 'melangeuse.commander', {id: 'B2', annule: true}));
  change('effectif VL', () => g.fait(K, 'effectifs.ecrire', {id: 'EFF000000001', lots: [{code: 'VL_BREHAND', effectif: 103}]}));
  change('effectif box 2', () => g.fait(X, 'prepa.box', {box: '2', vaches: 6}));
  change('durée de la prépa', () => g.fait(K, 'prepa.box', {box: 'prepa', jours: 1}));
  change('ZeoBooster', () => g.fait(K, 'prepa.box', {box: '3', zeo: 1}));
  change('recette de la prépa', () => g.fait(K, 'prepa.recette', {id: 'RECETTE000002', du: iso(), ration_vl: 21, paille: 4, zeo: 1.5, code_paille: 'A901', code_zeo: 'A902'}));
  change('mode des box', () => g.fait(K, 'prepa.mode', {id: 'MODEMAG00001', box: 'prepa', mode: 'maguelo', du: iso()}));
  change('ordre de chargement', () => g.fait(K, 'melangeuse.ordre', {ordre: ['A904', 'A901', 'A902', 'A903', 'A906']}));
  change('matière sèche pesée', () => g.fait(L, 'melangeuse.ms', {code: 'A903', fourrage: "Ensilage d'herbe", vide: 0, frais: 1000, sec: 315, msVigueur: 30}));
  change('heure donnée (VL_jour)', () => g.fait(K, 'melangeuse.vljour', {demain: '09:15'}));
  change('pluie sur le maïs', () => g.fait(K, 'melangeuse.pluie', {code: 'A902', baisse: 1, id: 'PLUIE0000001'}));
  /* ration de l'appli */
  const fiches = [['A901', 'Paille', 'fourrage', 88], ['A902', 'Ensilage de maïs', 'fourrage', 35], ['A903', "Ensilage d'herbe", 'fourrage', 30], ['A904', 'Correcteur azoté', 'concentre', 88]];
  fiches.forEach((f, i) => { const r = g.dire(K, 'aliments.ecrire', {code: f[0], nom: f[1], nomCourt: f[1], categorie: f[2], emplacement: 'Test', msDefaut: f[3], du: '2027-01-01', au: '', alias: '', id: 'ALIM0000000' + i}); if (!r.ok) voir('aliments.ecrire ' + f[0] + ' : ' + r.erreur); });
  const ration = mais => [{code: 'A901', kgMS: 1}, {code: 'A902', kgMS: mais}, {code: 'A903', kgMS: 4}, {code: 'A904', kgMS: 3}].map((l, i) => ({...l, ordre: i + 1, ou: 'melangeuse'}));
  const enr = (mais) => g.fait(K, 'rationref.enregistrer', {id: idR('RATION'), lot: 'VL_BREHAND', du: iso(), lignes: ration(mais), confirme: true, version: g.fait(K, 'rationref.etat', {lot: 'VL_BREHAND'}).active ? g.fait(K, 'rationref.etat', {lot: 'VL_BREHAND'}).active.version : 0});
  const cA = change('ration VL enregistrée (A)', () => enr(12));
  const cB = change('ration B', () => enr(12.5));
  const cA2 = change('retour à A', () => enr(12));
  egal(cA2, cA, 'A → B → A : le code de A revient (ration de référence)'); ok(cB !== cA, 'B différent de A');
  const h1 = monde(); commander(h1, [mel('A', 1, C1), mel('B', 2, C2)]); const x = h1.code();
  a('2027-01-05', '07:30'); commander(h1, [mel('A3', 1, C3)]); const y = h1.code();
  a('2027-01-05', '07:45'); h1.fait(K, 'melangeuse.commander', {...mel('A4', 1, C1), date: iso()});
  egal([h1.code(), x !== y], [x, true], 'A → B → A par commandes (auteur, heure, identifiants différents) : même code');
});
partie(2, 'pouls pareil : le plan n\'est pas recalculé', () => {
  const g = monde(); commander(g, [mel('A', 1, C1), mel('B', 2, C2)]);
  const code = g.plan().code; g.attendre();
  g.executer('var T1_PLANS = 0, T1_VRAI = mod_melangeuse_plan_; mod_melangeuse_plan_ = function (u, p) { T1_PLANS++; return T1_VRAI(u, p); };');
  let lectures = 0; const compter = ss => ss.getSheets().forEach(s => { if (s.compte) return; s.compte = true; const vrai = s.getRange; s.getRange = (...z) => { const r = vrai(...z), v = r.getValues; r.getValues = () => { lectures++; return v(); }; return r; }; });
  compter(g.ms); compter(g.G.SpreadsheetApp.getActive());
  const mesure = f => { lectures = 0; const n = g.executer('T1_PLANS'), r = f(); return {r, l: lectures, p: g.executer('T1_PLANS') - n}; };
  const journal = () => g.journal().length, j0 = journal();
  const m1 = mesure(() => g.pouls(code)); egal([m1.r.pareil, !!m1.r.plan, m1.p], [true, false, 0], 'pouls pareil : ni plan ni recalcul du plan');
  const m2 = mesure(() => g.pouls(code)), m3 = mesure(() => g.pouls(code.toLowerCase()));
  voir(`lectures de feuilles : pouls après 8 s = ${m1.l}, pouls dans les 8 s = ${m2.l}`);
  ok(m2.l < 10 && m2.l < m1.l, 'dans les 8 s : presque aucune lecture (droits seulement)', [m1.l, m2.l]);
  const m4 = mesure(() => g.pouls('ZZZZ')); egal([m4.r.pareil, m4.p, m4.r.plan.code, m4.r.code], [false, 1, code, code], 'code différent : le plan, avec le même code');
  voir('lectures pour un pouls différent : ' + m4.l);
  egal(journal() - j0, 0, 'aucune ligne au Journal appli');
  const jr = g.appel(L, 'melangeuse.pouls', {}); egal([jr.pareil, !!jr.plan], [false, true], 'sans code : le plan');
  ok(!g.appel('INCONNUE000000000000', 'melangeuse.pouls', {code}).ok, 'clé inconnue : refusé');
});

/* ================= 3 ================= */
const L1 = require('./donnees/moteur_v2_attendus.json').cas.find(c => c.nom.startsWith('L1')).entree;
function ferme(jour, o = {}) {
  const g = monde({jour, prepa: false, ...o});
  [...L1.recette, ...L1.mineraux, {code: 'A011', nom: 'Paille de litière inventée', ms: 80}].forEach((x, i) => g.fait(K, 'aliments.ecrire', {id: 'ALIMX000' + i, code: x.code, nom: x.nom, nomCourt: x.nom.split(' ')[0], categorie: x.gTete ? 'mineral' : 'fourrage', emplacement: 'Test', msDefaut: x.ms, du: '2026-01-01', au: '', alias: ''}));
  g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, 'lots.paille_ms_pct', '80', '', 'test');
  const d = g.G.SpreadsheetApp.getActive(), sh = d.getSheetByName('Ration_reference'), ligne = (o2, x, type, v) => sh.appendRow([1, new g.G.Date(), '2026-12-01', 'GEN_HANGAR', o2, x.code, x.nom, type, v, '', x.compensePar || '', 'melangeuse', '', 'test', 'Kevin']);
  L1.recette.forEach(x => ligne(x.ordre, x, 'pct_ms', x.pctMS)); L1.mineraux.forEach(x => ligne(x.ordre, x, 'kg_brut_vache', x.gTete / 1000));
  L1.lots.forEach((x, i) => { g.fait(K, 'effectifs.ecrire', {id: 'EFFL00000' + i, lots: [{code: x.code, effectif: x.effectif}]}); g.fait(K, 'lots.regler', {id: 'CIBLE0000' + i, codeLot: x.code, kgMS: x.kgMS, pailleKg: x.pailleKg || 0, pailleComprise: x.pailleComprise !== false, du: iso()}); });
  if (!L1.lots.some(x => x.code === 'BOX3')) { g.fait(K, 'effectifs.ecrire', {id: 'EFFB30001', lots: [{code: 'BOX3', effectif: 6}]}); g.fait(K, 'lots.regler', {id: 'CIBLEBOX31', codeLot: 'BOX3', kgMS: 11, pailleKg: 0, pailleComprise: true, du: iso()}); }
  return g;
}
const mode = (g, m, box = 'prepa', du = iso()) => g.fait(K, 'prepa.mode', {id: idR('MODEZ'), box, mode: m, du});
/* la commande comme le téléphone : les lots comptés par lots.etat */
function commandePremix(g, jours = 1) {
  const e = g.appel(K, 'lots.etat', {lot: 'PREMIX'}), noms = e.lots.map(l => l.code);
  const entree = {...L1, jours, lots: noms.map(c => L1.lots.find(x => x.code === c) || {code: c, effectif: 6, kgMS: 11, pailleKg: 0, pailleComprise: true})};
  const s = JSON.parse(g.executer(`JSON.stringify(ARV_MOTEUR.premix(${JSON.stringify(entree)}))`));
  const r = g.dire(K, 'lots.commander', {id: idR('LOTCMD'), lot: 'PREMIX', jours, entree, lignes: s.lignes, tournee: s.tournee, total: s.total});
  return {r, s, noms};
}
const boxDe = t => [...new Set((t && t.lignes ? t.lignes : []).length ? (t.lotsBox || []) : [])];
const servis = t => t ? Object.keys(t.repartition || {}).filter(c => /^BOX/.test(c) && t.repartition[c] > 0).sort() : null;
const premixPlan = g => g.plan().tournees.find(x => x.id === 'PREMIX');
const phrases = t => JSON.stringify(t || {}).match(/[^"]*[Bb]ox[^"]*(prémix|enlevée|arrêt)[^"]*/g) || [];
partie(3, 'prémix et prépa : jamais deux fois ni oubliés sans phrase', () => {
  let g = ferme('2027-01-05'); mode(g, 'maguelo');
  let c = commandePremix(g); ok(c.r.ok, 'prémix commandé (Maguelo), box comptés : ' + c.noms.join(' '), c.r.erreur);
  egal(servis(premixPlan(g)), ['BOX2', 'BOX3'], 'le chauffeur voit les box 2 et 3 dans le prémix');
  g.fait(X, 'prepa.box', {box: '2', vaches: 5}); g.fait(X, 'prepa.box', {box: '3', vaches: 6});
  mode(g, 'vl');
  let t = premixPlan(g), p = g.plan();
  egal([servis(t), vls(p).some(v => v.autreLot)], [[], true], 'passage en vl AVANT chargement : box enlevés du prémix, dans la mélangeuse des vaches');
  ok(phrases(t).some(x => /Box 2 et 3 en prépa vêlage : rien pour eux dans le prémix/.test(x)), 'avec la phrase exacte', phrases(t));
  mode(g, 'arret'); t = premixPlan(g); egal(servis(t), [], 'arrêt : enlevés'); ok(phrases(t).some(x => /arrêt/.test(x)), 'avec une phrase « arrêt »', phrases(t));
  mode(g, 'maguelo'); egal(servis(premixPlan(g)), ['BOX2', 'BOX3'], 'retour Maguelo : de nouveau dans le prémix');
  /* commandé SANS les box (vl), puis passage en maguelo */
  g = ferme('2027-01-05'); mode(g, 'vl'); c = commandePremix(g);
  egal([c.r.ok, c.noms.filter(x => /^BOX/.test(x))], [true, []], 'en vl : les box ne sont pas comptés'); 
  const e = g.appel(K, 'lots.etat', {lot: 'PREMIX'}); ok(e.alertes.some(x => x.texte === 'Box 2 et 3 en prépa vêlage : rien pour eux dans le prémix.'), '« Préparer » le dit');
  mode(g, 'maguelo'); t = premixPlan(g); p = g.plan();
  const dit = phrases(p).concat((g.appel(K, 'lots.etat', {lot: 'PREMIX'}).alertes || []).map(x => x.texte).filter(x => /box/i.test(x)));
  voir('vl → maguelo après la commande : box dans le prémix du chauffeur = ' + JSON.stringify(servis(t)) + ' ; prépa VL = ' + JSON.stringify(vls(p).map(v => v.autreLot)) + ' ; phrases = ' + JSON.stringify(dit));
  /* ancien téléphone / commande qui les compte alors que le mode est vl */
  g = ferme('2027-01-05'); mode(g, 'vl');
  const s = JSON.parse(g.executer(`JSON.stringify(ARV_MOTEUR.premix(${JSON.stringify(L1)}))`));
  const r = g.dire(K, 'lots.commander', {id: 'LOTVIEUX0001', lot: 'PREMIX', jours: L1.jours, entree: L1, lignes: s.lignes, tournee: s.tournee, total: s.total});
  ok(!r.ok && /Box 2 et 3|en prépa/.test(r.erreur), 'commande qui compte le box 2 pendant la prépa : refusée', r.erreur || r.ok);
});
partie(3, 'avant le 02/01/2027 : rien de changé', () => {
  const jouer = version => {
    const g = monde({jour: '2026-12-29', prepa: false, version});
    const r = [];
    r.push(g.dire(K, 'prepa.recette', {id: 'RECETTE001', du: '2026-12-01', ration_vl: 20, paille: 4, zeo: 1.5, code_paille: 'A901', code_zeo: 'A902'}).ok);
    r.push(g.dire(K, 'prepa.mode', {id: 'MODEAVANT003', box: '3', mode: 'vl', du: '2026-12-28'}).ok);
    r.push(g.dire(K, 'prepa.mode', {id: 'MODEAVANT002', box: '2', mode: 'maguelo', du: '2026-12-28'}).ok);
    r.push(g.dire(X, 'prepa.box', {box: '2', vaches: 5}).ok); r.push(g.dire(X, 'prepa.box', {box: '3', vaches: 7}).ok);
    const p = g.plan(), c = g.appel(K, 'prepa.box', {});
    const don = g.dire(L, 'prepa.donnee', {id: 'DONNAVANT001', box: 'box3', vaches: 7, jours: 2, paille: 56, zeo: 21});
    return {r, kg: vls(p).map(v => [v.autreLot && v.autreLot.kg, total(v)]), etapes: vls(p).map(v => v.etapesFin.map(x => x.replace('la prépa vêlage', 'la prépa'))), vaches: p.vl.prepa.vaches, cartes: c.cartes.map(x => [x.box, x.mode, x.vaches]), don: don.ok, lignes: g.lignes('Ajouts_hors_melangeuse').map(x => [x.box, x.code, x.kg])};
  };
  const n = jouer(), v = jouer('d20bf41');
  for (const k of ['r', 'kg', 'vaches', 'cartes', 'don', 'lignes']) egal(n[k], v[k], 'avant le 02/01 : ' + k + ' comme le serveur 0.7.2');
  voir('avant le 02/01, étapes neuf/ancien : ' + JSON.stringify(n.etapes[0]) + ' / ' + JSON.stringify(v.etapes[0]));
});

/* ================= 4 ================= */
partie(4, 'téléphone 0.7.2 contre ce serveur', () => {
  const g = monde({box: [5, 7]});
  let r = g.appel(L, 'melangeuse.plan', {_frais: 1}); ok(r.ok && vls(r).length >= 1, 'plan');
  /* commande.js 0.7.2 : charge(c) */
  const ch = (id, l, o = {}) => ({id, date: iso(), depart: {type: 'poids', cle: 'A902', kg: 2160}, lignes: l, total: tot(l), prepaKg: 480, equilibre: {etat: 'vert', titre: 'ok', messages: []}, ...o});
  r = g.dire(K, 'melangeuse.commander', ch('K1', C1)); ok(r.ok && r.vl.commande && r.vl.commande.id === 'K1', 'commander (sans numéro) : rendu dans vl.commande', r.erreur || r.vl.commande);
  r = g.dire(K, 'melangeuse.commander', ch('K2', C2)); egal([r.ok, vls(r).filter(t => t.commande).map(t => t.commande.id)], [true, ['K2']], 'une 2e commande remplace la 1re (comme 0.7.2)');
  r = g.dire(K, 'melangeuse.commander', {id: 'K2', annule: true}); ok(r.ok && !r.vl.commande, 'annuler', r.erreur);
  g.dire(K, 'melangeuse.commander', ch('K3', C1));
  let [v] = vls(g.plan());
  a('2027-01-05', '08:00');
  /* melangeuse.pesee / fin 0.7.2 : pas de commandeId à la pesée */
  v.lignes.forEach((l, i) => { const x = g.dire(L, 'melangeuse.pesee', {id: 'VIEUX1', tournee: v.id, ordre: i + 1, code: l.code, aliment: l.aliment, cible: l.cible, net: l.cible, saisi: l.cible, lecture: 'total', marque: 'lu', sur: v.lignes.length, heure: '08:00'}); if (!x.ok) ok(false, 'pesée', x.erreur); });
  r = g.dire(L, 'melangeuse.fin', {id: 'VIEUX1', tournee: v.id, date: iso(), debut: '08:00', finChargement: '08:10', fin: '08:20', debutDistribution: '08:20', repartition: v.repartition, animauxLots: v.animauxLots, jours: 1, joursLots: v.joursLots, autreLot: {code: 'PREPA', kg: 480}, lignes: v.lignes.map(l => ({code: l.code, aliment: l.aliment, net: l.cible, ms: l.ms})), commande: 'K3'});
  ok(r.ok && vls(r).every(t => t.faitAilleurs || !t.commande), 'fin : la commande est faite', r.erreur || vls(r).map(t => [t.id, !!t.faitAilleurs]));
  egal(g.lignes('Consommations_jour').filter(x => x.code_lot === 'PREPA').length > 0, true, 'part prépa notée dans les consommations');
  r = g.appel(K, 'prepa.box', {}); ok(r.ok && r.cartes.length >= 2 && r.cartes.some(c => c.box === '3' || c.box === 3) !== undefined, 'prepa.box (lecture)', r.erreur);
  r = g.dire(X, 'prepa.box', {box: '3', vaches: 8}); ok(r.ok, 'prepa.box box 3 vaches', r.erreur);
  r = g.dire(K, 'prepa.box', {box: '3', jours: 2}); ok(r.ok, 'prepa.box durée', r.erreur);
  r = g.dire(L, 'prepa.donnee', {id: 'ppdVIEUX0001', box: 'box3', date: iso(), heure: '08:30', vaches: 8, jours: 2, paille: 64, zeo: 24}); ok(r.ok && r.donnee, 'prepa.donnee box 3', r.erreur);
  const lg = g.lignes('Ajouts_hors_melangeuse');
  egal([somme(lg.filter(x => x.code === 'A901').map(x => x.kg)), somme(lg.filter(x => x.code === 'A902').map(x => x.kg))], [64, 24], 'les kilos dits sont gardés, ni plus ni moins');
  voir('ancien téléphone, prepa.donnee « box3 » (8 vaches, 64 kg de paille) noté : ' + JSON.stringify(lg.filter(x => x.code === 'A901').map(x => [x.box, x.vaches, x.kg])));
  r = g.dire(K, 'prepa.mode', {id: 'ppmVIEUX0001', box: 'box2', mode: 'maguelo', du: iso(), motif: ''}); ok(r.ok, 'prepa.mode box2', r.erreur);
  r = g.dire(K, 'melangeuse.vljour', {mel1: '09:00'}); ok(r.ok, 'vljour', r.erreur);
  /* mêmes champs qu'avant dans le plan */
  const plat = (o, p = '', s = new Set()) => { if (Array.isArray(o)) o.forEach(x => plat(x, p + '[]', s)); else if (o && typeof o === 'object') Object.keys(o).forEach(k => { s.add(p + '.' + k); plat(o[k], p + '.' + k, s); }); return s; };
  const champs = version => { const m = monde({version, prepa: false}); if (!version) { m.fait(K, 'prepa.mode', {id: 'MODEDEPART1', box: '3', mode: 'vl', du: '2027-01-02'}); } else { m.dire(K, 'prepa.recette', {id: 'RECETTE001', du: '2027-01-01', ration_vl: 20, paille: 4, zeo: 1.5, code_paille: 'A901', code_zeo: 'A902'}); m.dire(K, 'prepa.mode', {id: 'MODEDEPART1', box: '3', mode: 'vl', du: '2027-01-02'}); } m.dire(X, 'prepa.box', {box: '2', vaches: 5}); m.dire(X, 'prepa.box', {box: '3', vaches: 7}); m.dire(K, 'melangeuse.commander', ch('Z1', C1)); return plat(m.plan(K)); };
  const av = champs('d20bf41'), ap = champs();
  egal([...av].filter(x => !ap.has(x)), [], 'aucun champ du plan 0.7.2 n\'a disparu');
  voir('champs neufs du plan : ' + [...ap].filter(x => !av.has(x)).join(' '));
});

/* ================= 5 ================= */
partie(5, 'commande pendant un chargement, renvois, verrou, droits', () => {
  const g = monde();
  commander(g, [mel('A', 1, C1, {prepaKg: 480}), mel('B', 2, C2)]);
  a('2027-01-05', '08:00'); let [v1] = vls(g.plan()); peser(g, 'M1', v1, 2);
  a('2027-01-05', '08:05'); let r = commander(g, [mel('A2', 1, C3)]); ok(r.ok && /VL 1 est en cours de chargement.*remplacent la VL 2/.test(r.dit || ''), 'VL1 refaite pendant son chargement : Kevin est prévenu, la nouvelle remplace la VL 2', r.dit || r.erreur);
  let q = g.plan(); egal(trie(kg(vls(q)[0])), trie(att(C1)), 'la mélangeuse en cours garde SES kilos');
  egal(vls(q).map(t => total(t)), [tot(C1), tot(C3)], 'un numéro = une mélangeuse : 2, pas 3');
  egal(vls(q).map(t => t.autreLot && t.autreLot.kg), [480, null], 'la prépa reste sur la mélangeuse en cours, une seule fois');
  a('2027-01-05', '08:30'); peser(g, 'M1', v1); finir(g, 'M1', v1);
  q = g.plan(); egal(vls(q).map(t => [!!t.faitAilleurs, t.faitAilleurs ? 0 : total(t)]), [[true, 0], [false, tot(C3)]], 'finie : rien d\'autre consommé');
  /* renvois */
  const n = () => [g.lignes('Commandes_melangeuse').length, g.lignes('Chargements').length, g.lignes('Consommations_jour').length];
  const env = {date: iso(), mels: [mel('R1', 1, C3)], _ecriture: true, _id: 'renvoi-1', _cree: h.T0, _envoi: h.T0};
  g.appel(K, 'melangeuse.commander_jour', env); let av = n();
  r = g.appel(K, 'melangeuse.commander_jour', env); egal([r.ok, r.doublon, n()], [true, true, av], 'même _id : rien de plus');
  Object.keys(g.cache).forEach(k => delete g.cache[k]);
  r = g.appel(K, 'melangeuse.commander_jour', {...env, _id: 'renvoi-2'}); egal([r.ok, n()], [true, av], 'cache perdu, mêmes id de commande : rien de plus');
  r = g.appel(L, 'melangeuse.fin', {id: 'M1', tournee: 'VL1', date: iso(), lignes: [{code: 'A901', net: 70}], commande: 'A', _ecriture: true, _id: 'fin-bis'}); egal(n(), av, 'fin renvoyée : rien de plus');
  g.fait(L, 'prepa.donnee', {id: 'ch-M1-prepa', box: 'prepa', vaches: 12, jours: 2, paille: 96, zeo: 36}); const a1 = g.lignes('Ajouts_hors_melangeuse').length;
  Object.keys(g.cache).forEach(k => delete g.cache[k]);
  g.fait(L, 'prepa.donnee', {id: 'ch-M1-prepa', box: 'prepa', vaches: 12, jours: 2, paille: 96, zeo: 36}); egal(g.lignes('Ajouts_hors_melangeuse').length, a1, 'prepa.donnee renvoyée (même id) : une seule fois');
  /* verrou */
  const lock = g.G.LockService.getScriptLock; g.G.LockService.getScriptLock = () => ({tryLock: () => false, releaseLock: () => {}});
  av = n(); const e2 = {date: iso(), mels: [mel('V1', 2, C3)], _ecriture: true, _id: 'verrou-1', _cree: h.T0, _envoi: h.T0};
  r = g.appel(K, 'melangeuse.commander_jour', e2); egal([r.ok, n()], [false, av], 'verrou occupé : refus, rien d\'écrit');
  ok(g.pouls('').ok, 'le pouls ne prend pas le verrou');
  g.G.LockService.getScriptLock = lock; r = g.appel(K, 'melangeuse.commander_jour', e2); egal([r.ok, r.doublon || false, n()[0]], [true, false, av[0] + 1], 'renvoyé ensuite : accepté une fois');
  /* droits */
  av = n();
  for (const [qui, cle] of [['chauffeur', L], ['salarié', P]]) {
    ok(!commander(g, [mel('Z', 1, C3)]) === false && !g.dire(cle, 'melangeuse.commander_jour', {date: iso(), mels: [mel('Z' + qui, 1, C3)]}).ok, qui + ' : commander_jour refusé');
    ok(!g.dire(cle, 'melangeuse.commander', {...mel('Y' + qui, 1, C3), date: iso()}).ok, qui + ' : commander refusé');
    ok(!g.dire(cle, 'melangeuse.commander', {id: 'B', annule: true}).ok, qui + ' : annuler refusé');
    ok(!g.dire(cle, 'prepa.mode', {id: 'DROIT000001' + qui.length, box: 'prepa', mode: 'arret', du: iso()}).ok, qui + ' : prepa.mode refusé');
  }
});

/* ================= 6 ================= */
partie(6, 'enchaînements au hasard', () => {
  const N = Number(process.env.HASARD || 25); let graine = Number(process.env.GRAINE || 1);
  const alea = () => { graine = (graine * 48271) % 2147483647; return graine / 2147483647; }, ent = n => Math.floor(alea() * n), un = l => l[ent(l.length)];
  const defauts = {}; const noter = (k, x) => { (defauts[k] = defauts[k] || []).push(x); };
  let num = 0;
  const lignes = () => { const f = 0.15 + alea() * 1.9; return LG(Math.round(70 * f), Math.round(2160 * f), Math.round(826 * f), Math.round(216 * f), Math.round(19 * f)); };
  for (let s = 0; s < N; s++) {
    const depart = graine, histoire = [];
    const g = monde({box: [ent(8), 1 + ent(10)], mode: un(['vl', 'vl', 'vl', 'maguelo'])}), caps = JSON.parse(g.executer('JSON.stringify(mel_vlCaps_())'));
    let t = new Date('2027-01-05T05:00:00').getTime(); let enCours = null;
    for (let op = 0; op < 8; op++) {
      t += (1 + ent(70)) * 60000; h.T0 = t;
      const o = un(['jour', 'jour', 'un', 'annule', 'peser', 'peser', 'finir', 'finir', 'effectif', 'vljour', 'mode', 'auge']);
      let r = null, p;
      try { p = g.plan(); } catch (e) { noter('plan en erreur', {s, depart, histoire, e: String(e).slice(0, 200)}); break; }
      const aFaire = vls(p).filter(x => !x.faitAilleurs && !p.faits[x.id]);
      if (o === 'jour') { const nb = 1 + ent(3), l = []; for (let i = 1; i <= nb; i++) { const m = mel('H' + (++num), i, lignes(), alea() < 0.3 ? {prepaKg: 300} : {}); if (m.total <= caps.capMax) l.push(m); } if (l.length) r = commander(g, l, iso()); histoire.push(['jour', l.map(x => [x.numero, x.total, x.id])]); }
      else if (o === 'un') { const m = mel('H' + (++num), undefined, lignes()); if (m.total <= caps.capMax) r = g.dire(K, 'melangeuse.commander', {...m, date: iso()}); histoire.push(['commander', m.id, m.total]); }
      else if (o === 'annule') { const c = p.vl.commandes && un(p.vl.commandes); if (c) r = g.dire(K, 'melangeuse.commander', {id: c.id, annule: true}); histoire.push(['annule', c && c.id]); }
      else if (o === 'peser' || o === 'finir') {
        if (!enCours && aFaire.length) enCours = {id: 'C' + (++num), t: un(aFaire), fait: 0};
        if (enCours) {
          const autres = vls(p).filter(x => x.commande && !x.faitAilleurs && (!enCours.t.commande || x.commande.id !== enCours.t.commande.id)).map(x => [x.commande.id, JSON.stringify(x.lignes)]);
          if (o === 'peser') { const k = 1 + ent(enCours.t.lignes.length); try { peser(g, enCours.id, enCours.t, k); enCours.fait = k; } catch (e) { noter('pesée refusée', {s, depart, e: String(e)}); }
            const q = g.plan(); autres.forEach(([id, l]) => { const y = vls(q).find(x => x.commande && x.commande.id === id); if (!y || JSON.stringify(y.lignes) !== l) noter('kilos d\'une autre commande changés par une pesée', {s, depart, histoire: histoire.concat([['peser', enCours.t.id, k]]), id, avant: l, apres: y && JSON.stringify(y.lignes)}); });
            histoire.push(['peser', enCours.t.id, enCours.t.commande && enCours.t.commande.id, k]); }
          else { try { if (enCours.fait < enCours.t.lignes.length) peser(g, enCours.id, enCours.t); finir(g, enCours.id, enCours.t); } catch (e) { noter('fin refusée', {s, depart, e: String(e)}); }
            histoire.push(['finir', enCours.t.id, enCours.t.commande && enCours.t.commande.id]); const q = g.plan();
            autres.forEach(([id, l]) => { const y = vls(q).find(x => x.commande && x.commande.id === id); if (!y || y.faitAilleurs || JSON.stringify(y.lignes) !== l) noter('autre commande changée/consommée par une fin', {s, depart, histoire, id, apres: vls(q).map(x => [x.id, x.commande && x.commande.id, total(x), !!x.faitAilleurs])}); });
            if (enCours.t.commande && vls(q).some(x => x.commande && x.commande.id === enCours.t.commande.id && !x.faitAilleurs)) noter('commande chargée toujours à faire', {s, depart, histoire, plan: vls(q).map(x => [x.id, x.commande && x.commande.id, total(x), !!x.faitAilleurs])});
            enCours = null; }
        }
      }
      else if (o === 'effectif') { r = g.dire(K, 'effectifs.ecrire', {id: 'EFFH' + String(++num).padStart(6, '0'), lots: [{code: 'VL_BREHAND', effectif: 60 + ent(90)}]}); histoire.push(['effectif']); }
      else if (o === 'vljour') { const d = un([{nb: 1}, {nb: 2}, {demain: '09:00'}, {mel1: '07:30'}, {augeVide: '08:00'}, {ajustH: 4}, {ajustH: -4}]); r = g.dire(K, 'melangeuse.vljour', d); histoire.push(['vljour', d]); }
      else if (o === 'mode') { const m = un(['vl', 'maguelo', 'arret']); r = g.dire(K, 'prepa.mode', {id: 'MODH' + String(++num).padStart(6, '0'), box: 'prepa', mode: m, du: iso()}); histoire.push(['mode', m]); }
      else { r = g.dire(P, 'auge.evenement', {id: 'AUGH' + String(++num).padStart(6, '0'), type: 'jete', couloir: 'sud', valeur: 200, unite: 'kg'}); histoire.push(['auge']); }
      if (r && !r.ok && !/Trop lourd|en cours/.test(r.erreur)) noter('écriture refusée : ' + r.erreur.slice(0, 60), {s, depart});
      let q; try { q = g.plan(); } catch (e) { noter('plan en erreur', {s, depart, histoire, e: String(e).slice(0, 200)}); break; }
      if (q.vl && q.vl.erreur) { noter('vl.erreur : ' + q.vl.erreur.slice(0, 80), {s, depart, histoire}); break; }
      const ids = vls(q).map(x => x.id); if (new Set(ids).size !== ids.length) noter('ids VL en double', {s, depart, histoire, ids});
      vls(q).forEach(x => {
        if (!x.faitAilleurs && total(x) > caps.capMax + 0.5) noter('au-dessus du plafond', {s, depart, histoire, t: [x.id, total(x), caps.capMax, x.commande && x.commande.id]});
        if (x.autreLot && !x.faitAilleurs && x.autreLot.kg > total(x) + 1) noter('part prépa plus grande que la mélangeuse', {s, depart, histoire, t: [x.id, total(x), x.autreLot.kg]});
        const al = x.autreLot; if (al && al.parBox && al.parBox.some(b => b.kg < 0 || (!b.vaches && b.kg))) noter('parBox faux', {s, depart, al});
        if (al && al.parBox && Math.abs(al.kg - q.vl.prepa.kg) > 1 && Math.abs(sommeBox(al) - Math.round(al.kg + al.paille + al.zeo)) > 0.5) noter('somme parBox (kilos gardés)', {s, depart, al});
        if (al && al.parBox && Math.abs(al.kg - q.vl.prepa.kg) <= 1 && Math.abs(sommeBox(al) - (q.vl.prepa.kg + al.paille + al.zeo)) > 0.05) noter('somme parBox', {s, depart, al, kg: q.vl.prepa.kg});
      });
      /* une commande à faire du jour = exactement une tournée à ses kilos */
      (q.vl.commandes || []).filter(c => c.date === iso()).forEach(c => { const y = vls(q).filter(x => x.commande && x.commande.id === c.id && !x.faitAilleurs); if (y.length !== 1 || Math.abs(total(y[0]) - c.total) > 0.5) noter('commande sans sa tournée', {s, depart, histoire, c: [c.id, c.numero, c.total], plan: vls(q).map(x => [x.id, x.commande && x.commande.id, total(x), !!x.faitAilleurs])}); });
      const prepas = vls(q).filter(x => x.autreLot && !x.faitAilleurs); if (prepas.length > 1 && !(q.vl.commandes || []).some(c => c.prepaKg > 0)) noter('prépa sur deux mélangeuses', {s, depart, histoire, t: prepas.map(x => [x.id, x.autreLot.kg])});
    }
  }
  const k = Object.keys(defauts);
  egal(k.map(x => [x, defauts[x].length]), [], N + ' enchaînements : aucun défaut');
  k.forEach(x => { const d = defauts[x].sort((p, q) => (p.histoire || []).length - (q.histoire || []).length)[0]; console.log('   exemple « ' + x + ' » : ' + JSON.stringify(d).slice(0, 1500)); });
});

/* ================= 7 ================= */
const abo = (g, cle, i) => g.fait(cle, 'alertes.abonner', {endpoint: 'https://fcm.googleapis.com/fcm/send/invente' + i, appareil: 'essai ' + i});
partie(7, 'notifications : une saisie n\'échoue jamais', () => {
  const g = monde(); abo(g, L, 1); abo(g, P, 2); abo(g, K, 3);
  let n = 0; const saisie = () => { g.attendre(130); return commander(g, [mel('P' + (++n), 1, n % 2 ? C1 : C2)]); };
  let r = saisie(); egal([r.ok, g.partis.length], [true, 2], 'commande : les 2 autres prévenus, pas Kevin');
  ok(g.partis.every(q => !/invente3$/.test(q.url)), 'pas à l\'auteur');
  ok(g.partis.every(q => !q.payload), 'corps vide');
  g.partis.length = 0; g.attendre(130); g.fait(L, 'melangeuse.pesee', {id: 'PX', tournee: 'VL', ordre: 1, code: 'A901', aliment: 'Paille', cible: 70, net: 70}); g.fait(K, 'effectifs.ecrire', {id: 'EFF000000009', lots: [{code: 'VL_BREHAND', effectif: 111}]}); g.executer('push_verifier_()');
  egal(g.partis.length, 0, 'pesée, effectif : aucune notification');
  g.reponse = () => 500; r = saisie(); ok(r.ok && g.partis.length === 2, '500 : la saisie réussit', r.erreur);
  egal(g.executer('push_ids_()').length, 3, '500 : abonnements gardés');
  g.casse = true; g.reponse = () => { throw new Error('délai dépassé'); }; r = saisie(); ok(r.ok, 'réseau coupé vers Google/Apple : la saisie réussit', r.erreur);
  g.casse = false; const vrai = g.G.UrlFetchApp; g.G.UrlFetchApp = undefined; r = saisie(); ok(r.ok, 'UrlFetchApp absent ou non autorisé : la saisie réussit', r.erreur); g.G.UrlFetchApp = vrai;
  const ul = g.G.LockService.getUserLock; g.G.LockService.getUserLock = () => ({tryLock: () => false, releaseLock: () => {}}); r = saisie(); ok(r.ok, 'verrou des alertes occupé : la saisie réussit', r.erreur); g.G.LockService.getUserLock = ul;
  g.props.PUSH_ABOS = 'pas du json'; r = saisie(); ok(r.ok, 'propriétés abîmées : la saisie réussit', r.erreur);
});
partie(7, 'notifications : Google/Apple lent avec beaucoup d\'abonnés', () => {
  const g = monde(); for (let i = 0; i < 30; i++) abo(g, i % 2 ? L : P, i);
  const n = g.executer('push_ids_()').length; voir('abonnés gardés après 30 demandes de 2 personnes : ' + n);
  g.casse = true; g.reponse = () => { throw new Error('délai dépassé'); }; g.partis.length = 0; g.attendre(130);
  const r = commander(g, [mel('L1', 1, C1)]);
  ok(r.ok, 'la saisie réussit', r.erreur);
  voir('fetchAll en échec : ' + g.partis.length + ' appels UN PAR UN faits avant de répondre à celui qui enregistre (chacun peut durer jusqu\'au délai de Google)');
  g.casse = false; g.reponse = () => 410; g.attendre(130); const r2 = commander(g, [mel('L2', 1, C2)]); egal([r2.ok, g.executer('push_ids_()').length], [true, 0], '410 : abonnements retirés');
});

console.log(`serveur_073_gs_test : ${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
