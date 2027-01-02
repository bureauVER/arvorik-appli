/* V2-T2 – « Préparer » (V2-S6) et les effectifs de chaque lot (V2-S4) : vrais .gs, faux Google, FAUX Claude, horloge figée. Données INVENTÉES.
   Attentes : CONTRAT-V2 § a et c, décisions de Kevin (points 14, 18, 19, 23), § 5 des ordres V2-S4 et V2-S6. Usage : node tests/preparer_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const H = require('./melangeuse_v2_gs_test');
const {ok, egal, partie, fin_, QUI, K, R, C, S, N, AUJ, a, hm, plusJ, INV, BRUT, monde, passage, vl, somme, lignesDe, commande, ENT_EFF} = H;

/* faux Claude : rend « reponse » (ou tombe en panne) et garde ce qu'on lui envoie */
function claude(g, o = {}) {
  const recu = []; if (o.cle !== false) g.props.ANTHROPIC_API_KEY = ['CLE', 'FAUSSE', 'INVENTEE'].join('-');
  g.G.UrlFetchApp = {fetch: (url, p) => { recu.push(p.payload); if (o.panne) throw new Error('réseau'); return {getResponseCode: () => 200, getContentText: () => JSON.stringify({stop_reason: 'end_turn', usage: {input_tokens: 500, output_tokens: 50}, content: [{type: 'text', text: JSON.stringify(o.reponse || {type: 'inconnu'})}]})}; }};
  return recu;
}
const dit = (g, texte, cle = K) => g.appel(cle, 'preparer.comprendre', {texte});
const base = g => JSON.stringify(Object.keys(g.feuilles).filter(n => !/Journal|Personnes|Reglages|Réglages/.test(n)).sort().map(n => [n, g.feuilles[n].d]));
const lot = (r, code) => (r.lots || []).find(x => x.code === code) || {};
const LOTS = ['VL_BREHAND', 'BOX2', 'BOX3', 'BOX_VELAGE', 'TAR_MAGUELO', 'GEN_HANGAR', 'GEN_PLEMY', 'PORCHERIE'];
const main_ = (g, code) => g.lignes('Effectifs_jour').filter(x => x.code_lot === code && x.source === 'main');

/* ---------- 1. comprendre la demande ---------- */
partie('comprendre', () => {
  const g = monde(); let recu = claude(g);
  let r = dit(g, 'fais-moi une mélangeuse de 9 tonnes');
  egal([r.ok, r.type, r.lot, r.mode, r.totalKg, r.par, recu.length], [true, 'preparer', 'VL_BREHAND', 'taille', 9000, 'appli', 0], '« 9 tonnes » : compris par les règles, 0 appel à Claude');
  recu = claude(g, {reponse: {type: 'preparer', lot: 'VL_BREHAND', mode: 'taille', totalKg: 9500}});
  r = dit(g, 'fais-moi une bonne grosse mélangeuse');
  ok(r.ok && r.totalKg !== 9500 && (r.incertains || []).includes('totalKg'), 'faux Claude : 9 500 pour « une bonne grosse » → incertain, pas 9 500', r);
  ok(recu.length <= 1, 'un appel au plus par demande', recu.length);
  recu = claude(g, {reponse: {type: 'preparer', lot: 'VL_BREHAND', mode: 'taille', totalKg: 9500}});
  r = dit(g, 'j\'ai mis 640 kg de soja, actualise le reste'); egal([r.type, recu.length], ['poids_refuse', 0], 'un poids chargé dicté : refusé, Claude jamais appelé');
  ok(/photo/i.test(r.message || ''), 'et c\'est dit : ça se prend en photo', r.message);
  for (const [nom, o] of [['panne', {panne: true}], ['clé absente', {cle: false}]]) {
    const h = monde(), x = claude(h, o), y = dit(h, 'blabla le truc habituel');
    egal([y.ok, y.par, y.type], [true, 'appli', 'inconnu'], nom + ' : la lecture par règles seule, sans erreur'); ok(x.length <= 1, nom + ' : un essai au plus', x.length);
  }
  { const h = monde(); h.regler('preparer.plafond_dollars', '0'); const x = claude(h), y = dit(h, 'blabla le truc habituel'); egal([y.ok, y.par, x.length], [true, 'appli', 0], 'plafond de coût à 0 : aucun appel'); }
  { const h = monde(); passage(h, 'VL_BREHAND', 173); const x = claude(h); dit(h, 'Léa, prépare comme d\'habitude');
    egal(x.length, 1, 'demande pas comprise : un appel');
    const envoi = x.join(' '); const fautes = [/Léa|Kevin|Paul|Rémi/, /CLE-FAUSSE|CLEKEVIN/, /\b173\b/, /kgMS|kg_ms|type_valeur/].filter(re => re.test(envoi)).map(String);
    egal(fautes, [], 'à Claude : ni prénom, ni clé, ni effectif, ni ration');
    ok(/Maïs du bas inventé/.test(envoi), 'mais les noms d\'aliments', envoi.slice(0, 200));
    ok(!JSON.stringify(h.journal()).includes('CLE-FAUSSE'), 'la clé n\'est pas dans le journal'); }
  { const h = monde(), av = base(h); claude(h); dit(h, 'une mélangeuse de 9 tonnes'); h.appel(K, 'preparer.etat'); egal(base(h), av, 'preparer.etat et .comprendre n\'écrivent rien dans la base'); }
});

/* ---------- 2. preparer.etat ---------- */
partie('etat', () => {
  let g = monde(); passage(g, 'VL_BREHAND', 150); claude(g);
  let r = g.appel(K, 'preparer.etat');
  ok(r.ok, 'preparer.etat répond', r.erreur);
  const manque = ['date', 'heure', 'ration', 'source', 'version', 'plafonds', 'margePct', 'partNordPct', 'effectifs', 'reste', 'prepa', 'categories', 'distribution', 'commande', 'alertes'].filter(k => !(k in r));
  egal(manque, [], 'tous les champs du contrat, en un appel');
  egal([r.date, r.source, r.versionRation, r.partNordPct], [AUJ, 'appli', 1, 35], 'date, source appli, version de la ration, 35 % au nord');
  egal([r.plafonds && r.plafonds.prevu, r.plafonds && r.plafonds.max], [10000, 11000], 'plafonds 10 000 / 11 000');
  egal((r.ration || []).map(l => [l.code, Math.round(l.kgMS / l.ms * 1000) / 10]), INV.map(x => [x[0], BRUT[x[0]]]), 'les lignes de la ration (kg MS et MS)');
  egal([r.categories.A901, r.categories.A903, r.categories.A905 === 'fibre' || r.categories.A905 === 'mineral'], ['fibre', 'mineral', false], 'catégories : foin = fibre, minéral = minéral');
  egal(lot(r.effectifs || {}, 'VL_BREHAND').effectif, 150, 'effectif du matin');
  egal((r.prepa || {}).kg || 0, 0, 'aucun box en mode « vl » : pas de part prépa');
  r = g.appel(R, 'preparer.etat'); ok(r.ok, 'responsable : oui', r.erreur);
  for (const [nom, cle] of [['salarié', S], ['chauffeur', C], ['nutritionniste', N]]) {
    r = g.appel(cle, 'preparer.etat'); ok(r.ok === false && !r.ration, 'preparer.etat : ' + nom + ' refusé', r);
    r = dit(g, 'une mélangeuse de 9 tonnes', cle); ok(r.ok === false && r.totalKg === undefined, 'preparer.comprendre : ' + nom + ' refusé', r);
  }
  ok(dit(g, 'une mélangeuse de 9 tonnes', R).totalKg === 9000, 'preparer.comprendre : responsable oui');
  g = monde({ration: false}); r = g.appel(K, 'preparer.etat');
  egal([r.ok, r.source, (r.ration || []).length, somme((r.ration || []).map(l => l.kgMS))], [true, 'feuille', 7, 18.7], 'sans ration de l\'appli : lignes de l\'ancienne feuille, « feuille »');
});

/* ---------- 3. effectifs de chaque lot ---------- */
partie('effectifs', () => {
  const g = monde({vaches: 140}); passage(g, 'VL_BREHAND', 150, AUJ, '06:00'); passage(g, 'VL_BREHAND', 148, AUJ, '09:00');
  let r = g.appel(S, 'effectifs.jour'), v = lot(r, 'VL_BREHAND');
  egal([v.effectif, v.source, !!v.ancien], [150, 'horizon', false], 'horizon 150 à 6 h puis 148 à 9 h : la PREMIÈRE du jour');
  egal((r.lots || []).map(x => x.code), LOTS, 'les 8 lots');
  egal(lot(r, 'GEN_PLEMY').effectif === 0, false, 'lot inconnu : jamais 0');
  g.bien(K, 'effectifs.ecrire', {id: 'EFF000001', lots: [{code: 'VL_BREHAND', effectif: 152}]});
  egal([lot(g.appel(S, 'effectifs.jour'), 'VL_BREHAND').effectif, lot(g.appel(S, 'effectifs.jour'), 'VL_BREHAND').source], [152, 'main'], 'Kevin tape 152 : 152');
  ok(g.journal().some(x => { const t = x.map(String).join(' '); return /effectifs\.ecrire/.test(t) && /150\D*→\D*152/.test(t); }), 'journal avant → après (150 → 152)');
  g.bien(K, 'effectifs.ecrire', {id: 'EFF000001', lots: [{code: 'VL_BREHAND', effectif: 152}]}); egal(main_(g, 'VL_BREHAND').length, 1, 'même id deux fois : une ligne');
  g.bien(C, 'effectifs.ecrire', {id: 'EFF000002', lots: [{code: 'VL_BREHAND', effectif: 152}, {code: 'BOX3', effectif: 7}]});
  egal([main_(g, 'VL_BREHAND').length, main_(g, 'BOX3').length, main_(g, 'BOX3')[0].auteur], [1, 1, 'Léa'], 'une ligne « main » par lot CHANGÉ seulement, avec son auteur');
  for (const n of [-1, 1001, 'beaucoup']) { const k = g.lignes('Effectifs_jour').length; r = g.dire(K, 'effectifs.ecrire', {id: 'EFFBAD' + String(n).replace('-', 'm'), lots: [{code: 'BOX2', effectif: n}]}); ok(!r.ok && g.lignes('Effectifs_jour').length === k, 'effectif ' + n + ' : refusé', r.erreur || r.ok); }
  r = g.dire(C, 'effectifs.ecrire', {id: 'EFFHIER01', date: plusJ(-1), lots: [{code: 'BOX2', effectif: 9}]}); ok(!r.ok, 'date passée : chauffeur refusé', r.erreur || r.ok);
  r = g.dire(S, 'effectifs.ecrire', {id: 'EFFHIER02', date: plusJ(-1), lots: [{code: 'BOX2', effectif: 9}]}); ok(!r.ok, 'date passée : salarié refusé', r.erreur || r.ok);
  r = g.dire(K, 'effectifs.ecrire', {id: 'EFFHIER03', date: plusJ(-1), lots: [{code: 'BOX2', effectif: 9}]}); ok(r.ok, 'date passée : Kevin oui', r.erreur);
  r = g.dire(S, 'effectifs.ecrire', {id: 'EFFSAL001', lots: [{code: 'BOX2', effectif: 10}]}); ok(r.ok, 'aujourd\'hui : salarié oui', r.erreur);
  const k = g.lignes('Effectifs_jour').length; r = g.dire(N, 'effectifs.ecrire', {id: 'EFFNUT001', lots: [{code: 'BOX2', effectif: 11}]}); ok(!r.ok && g.lignes('Effectifs_jour').length === k, 'effectifs.ecrire : nutritionniste refusé', r.erreur || r.ok);
  ok(g.appel(N, 'effectifs.jour').ok === false, 'effectifs.jour : nutritionniste refusé');
  a('07:00', plusJ(1)); v = lot(g.appel(S, 'effectifs.jour'), 'VL_BREHAND'); egal([v.effectif, !!v.ancien], [152, true], 'lendemain sans passage : 152, dit « ancien »');
  a('07:00', plusJ(4)); v = lot(g.appel(S, 'effectifs.jour'), 'VL_BREHAND'); ok(v.effectif !== 152 && v.effectif !== 150 && v.effectif !== 0, '4 jours plus tard : plus la vieille saisie (ancien chemin)', v);
  /* ce que le passage écrit, sous toutes ses formes */
  const h = monde(), sh = h.onglet('Effectifs_jour', ENT_EFF);
  sh.appendRow([new h.G.Date(AUJ + 'T00:00:00'), 'box2', '12', 'horizon', '', 'passage du matin', '']); sh.appendRow([AUJ, 'INCONNU', 5, 'horizon', '', 'passage du matin', 'PM-x']);
  r = h.appel(K, 'effectifs.jour'); egal([lot(r, 'BOX2').effectif, (r.lots || []).length], [12, 8], 'vraie date, nombre en texte, sans id, lot en minuscules : lus ; lot inconnu ignoré');
  ok(Object.entries(h.feuilles).some(([n, f]) => n !== 'Effectifs_jour' && f.d.some(l => /Effectifs[^"]*INCONNU[^"]*ignor/i.test(String(l.join(' '))))), 'le lot inconnu est dit à Kevin (un message)', Object.keys(h.feuilles));
});

/* ---------- 4. l'effectif du jour sert à la prépa du box 3 et à la mélangeuse ---------- */
partie('box 3', () => {
  const g = monde(); g.bien(K, 'rationref.enregistrer', {id: 'RECPREPA01', lot: 'PREPA', du: '2027-03-01', lignes: [['A902', 'Orge inventée', 20, 'ration_vl'], ['A901', 'Foin inventé', 4, 'paille'], ['A903', 'Minéral inventé', 1.5, 'zeo']].map((x, i) => ({ordre: i + 1, code: x[0], aliment: x[1], type_valeur: 'kg_brut_vache', valeur: x[2], max_brut_kg: '', compense_par: '', ou: i ? 'hors_melangeuse' : 'melangeuse', role: x[3]})), motif: 'test', confirme: true});
  /* v0.7.3 : ce test décrit le box 3 SEUL (règles d'avant le 02/01/2027, gardées par le contrat § E) ; le box 2 et 3 ensemble : prepa_deux_box_gs_test.js et serveur_073_gs_test.js. */
  g.executer('PREPA_ENSEMBLE_DU = "2099-01-01"');
  g.bien(K, 'prepa.mode', {id: 'MODEB3VL01', box: 'box3', mode: 'vl', du: '2027-03-01', motif: 'test'});
  passage(g, 'BOX3', 6); g.vider();
  let p = g.plan(K).vl.prepa; egal([p.vaches, p.jours, p.kg], [6, 2, 240], 'box 3 = 6 par Horizon, recette 20 / 4 / 1,5, 2 jours : 240 kg de ration gardés');
  egal((g.appel(K, 'preparer.etat').prepa || {}).kg, 240, 'preparer.etat : la même part prépa');
  g.bien(K, 'effectifs.ecrire', {id: 'EFFB3A001', lots: [{code: 'BOX3', effectif: 8}]});
  egal(g.plan(K).vl.prepa.kg, 320, 'Kevin tape 8 : 320 kg (la saisie passe devant Horizon)');
  g.bien(K, 'prepa.box', {box: '3', vaches: 5});
  egal([lot(g.appel(K, 'effectifs.jour'), 'BOX3').effectif, g.plan(K).vl.prepa.kg], [5, 200], 'vaches tapées sur la carte « Prépa box 3 » : écrites aussi dans Effectifs_jour');
});
fin_('preparer_gs_test');
