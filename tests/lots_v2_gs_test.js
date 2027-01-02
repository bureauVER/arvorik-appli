/* V2-T2 – prémix et Plémy (V2-S7), historique et rattrapage (V2-S8), droits du bilan : vrais .gs, faux Google, horloge figée.
   Recette, lots et effectifs INVENTÉS (cas L1 des attendus du moteur). Attentes : CONTRAT-V2 § a, b, c ; points 18 à 21 ; § 5 des ordres. Usage : node tests/lots_v2_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const H = require('./melangeuse_v2_gs_test');
const {ok, egal, partie, fin_, QUI, K, R, C, S, N, AUJ, a, hm, plusJ, monde, passage, vl, somme, lignesDe, pesee, finir, txt, chg, conso} = H;
const L1 = require('./donnees/moteur_v2_attendus.json').cas.find(c => c.nom.startsWith('L1')).entree;
const LUNDI = plusJ(-1);

function ferme() {
  const g = monde();
  /* v0.7.3 : ce test décrit le box 3 SEUL (règles d'avant le 02/01/2027, gardées par le contrat § E) ; le box 2 et 3 ensemble : prepa_deux_box_gs_test.js et serveur_073_gs_test.js. */
  g.executer('PREPA_ENSEMBLE_DU = "2099-01-01"');
  [...L1.recette, ...L1.mineraux, {code: 'A011', nom: 'Paille de litière inventée', ms: 80}].forEach(x => g.bien(K, 'aliments.ecrire', {code: x.code, nom: x.nom, nomCourt: x.nom.split(' ')[0], categorie: x.gTete ? 'mineral' : 'fourrage', emplacement: 'Test', msDefaut: x.ms, du: '2027-01-01', au: '', alias: ''}));
  g.regler('lots.paille_ms_pct', '80');
  const sh = g.feuilles.Ration_reference, ligne = (lot, o, x, type, v) => sh.appendRow([1, new g.G.Date(), '2027-03-01', lot, o, x.code, x.nom, type, v, '', x.compensePar || '', 'melangeuse', '', 'test', 'Kevin']);
  L1.recette.forEach(x => ligne('GEN_HANGAR', x.ordre, x, 'pct_ms', x.pctMS)); L1.mineraux.forEach(x => ligne('GEN_HANGAR', x.ordre, x, 'kg_brut_vache', x.gTete / 1000));
  g.bien(K, 'prepa.mode', {id: 'MODEB2MAG1', box: 'box2', mode: 'maguelo', du: '2027-03-01', motif: 'test'});
  g.bien(K, 'prepa.mode', {id: 'MODEB3VL01', box: 'box3', mode: 'vl', du: '2027-03-01', motif: 'test'});
  L1.lots.forEach((x, i) => { passage(g, x.code, x.effectif); g.bien(K, 'lots.regler', {id: 'CIBLE0000' + i, codeLot: x.code, kgMS: x.kgMS, pailleKg: x.pailleKg || 0, pailleComprise: x.pailleComprise !== false, du: '2027-03-01'}); });
  g.vider(); return g;
}
const etat = (g, lot = 'PREMIX', cle = K) => g.appel(cle, 'lots.etat', {lot});
const codes = r => (r.lots || []).map(x => x.code || x.codeLot).sort();
const premix = g => JSON.parse(g.executer(`JSON.stringify(ARV_MOTEUR.premix(${JSON.stringify(L1)}))`));
const ordreDe = s => ({id: 'LOTCMD0001', lot: 'PREMIX', jours: L1.jours, entree: L1, lignes: s.lignes, tournee: s.tournee, total: s.total});

partie('lots.etat et droits', () => {
  const g = ferme(); let r = etat(g);
  ok(r.ok, 'lots.etat répond', r.erreur);
  egal(['lot', 'lots', 'recette', 'mineraux', 'pailleMs', 'dureeMax', 'plafonds', 'jours', 'tient', 'commande', 'manque'].filter(k => !(k in r)), [], 'les champs du contrat');
  egal(codes(r), ['BOX2', 'GEN_HANGAR', 'TAR_MAGUELO'], 'box 2 en « maguelo », box 3 en « vl » : hangar, box 2, Maguelo');
  egal((r.lots || []).map(x => [x.code || x.codeLot, x.effectif, x.kgMS]).sort(), L1.lots.map(x => [x.code, x.effectif, x.kgMS]).sort(), 'effectifs du matin et kg de MS réglés');
  egal([r.recette.length, r.mineraux.length, r.dureeMax], [4, 2, 2.5], 'recette du prémix, 2 minéraux, 2,5 jours au plus');
  a('08:00', plusJ(1)); passage(g, 'BOX3', 6, plusJ(1)); g.bien(K, 'prepa.mode', {id: 'MODEB3MAG1', box: 'box3', mode: 'maguelo', du: plusJ(1), motif: 'test'});
  g.bien(K, 'lots.regler', {id: 'CIBLEBOX30', codeLot: 'BOX3', kgMS: 11, pailleKg: 0, pailleComprise: true, du: plusJ(1)});
  egal(codes(etat(g)), ['BOX2', 'BOX3', 'GEN_HANGAR', 'TAR_MAGUELO'], 'le lendemain, box 3 en « maguelo » : 4 lots');
  const h = ferme(), s = premix(h);
  egal(etat(h, 'PREMIX', R).ok, true, 'lots.etat : responsable oui');
  for (const [nom, cle] of [['salarié', S], ['chauffeur', C], ['nutritionniste', N]]) ok(etat(h, 'PREMIX', cle).ok === false, 'lots.etat : ' + nom + ' refusé');
  for (const [role, [cle]] of Object.entries(QUI)) if (role !== 'kevin') {
    let n = h.lignes('Lots_cibles').length, x = h.dire(cle, 'lots.regler', {id: 'NON' + role + '0001', codeLot: 'BOX2', kgMS: 3, pailleKg: 0, pailleComprise: true, du: AUJ});
    ok(!x.ok && h.lignes('Lots_cibles').length === n, 'lots.regler : ' + role + ' refusé', x.erreur || x.ok);
    n = h.lignes('Commandes_lots').length; x = h.dire(cle, 'lots.commander', {...ordreDe(s), id: 'NON' + role + '0002'});
    ok(!x.ok && h.lignes('Commandes_lots').length === n, 'lots.commander : ' + role + ' refusé', x.erreur || x.ok);
  }
  g.lignes('Ration_reference').filter(x => x.code_lot === 'GEN_PLEMY').length === 0 && ok((etat(h, 'GEN_PLEMY').manque || []).length > 0, 'recette de Plémy absente : « manque » le dit', etat(h, 'GEN_PLEMY').manque);
  const t = h.plan().tournees.find(x => x.id === 'PLEMY'); egal(t && t.lignes.map(l => [l.code, Math.round(l.cible * l.ms / 100)]), [['A907', 528], ['A909', 79], ['A902', 350]], 'et l\'ancienne feuille reste pour Plémy (mêmes kg de MS)');
});

partie('commande du prémix', () => {
  const g = ferme(), s = premix(g);
  egal([s.ok, s.total], [true, 3060.5], 'moteur : L1 = 3 060,5 kg');
  let r = g.dire(K, 'lots.commander', {...ordreDe(s), id: 'FAUXTOTAL1', total: s.total + 200}); ok(!r.ok && g.lignes('Commandes_lots').length === 0, 'total différent de la somme : refusé', r.erreur || r.ok);
  r = g.dire(K, 'lots.commander', {...ordreDe(s), id: 'FAUXALIM01', lignes: s.lignes.concat({code: 'ZZZ', nom: 'Betterave', kg: 10}), total: s.total + 10}); ok(!r.ok, 'aliment inconnu : refusé', r.erreur || r.ok);
  r = g.dire(K, 'lots.commander', {...ordreDe(s), id: 'FAUXDUREE1', jours: 4}); ok(!r.ok, '4 jours de prémix : refusé', r.erreur || r.ok);
  r = g.dire(K, 'lots.commander', ordreDe(s)); ok(r.ok, 'commande L1 acceptée', r.erreur);
  g.dire(K, 'lots.commander', ordreDe(s)); egal(g.lignes('Commandes_lots').filter(x => x.id === 'LOTCMD0001').length, 1, 'même id deux fois : une fois');
  g.vider(); let t = g.plan().tournees.find(x => x.id === 'PREMIX');
  const parCode = {}; (t ? t.lignes : []).forEach(l => { parCode[l.code] = (parCode[l.code] || 0) + l.cible; });
  egal(s.lignes.map(l => [l.code, parCode[l.code]]), s.lignes.map(l => [l.code, l.kg]), 'le chauffeur charge la commande (mêmes kilos)');
  const paille = (t ? t.lignes : []).filter(l => l.code === 'A011');
  egal([somme(paille.map(l => l.cible)), paille.every(l => l.lot && /1 ?915/.test(l.avant || ''))], [120, true], 'paille : 120 kg, rechargée après le hangar (« distribue d\'abord… 1 915 kg »)');
  if (!t) return;
  a('09:00'); t.lignes.forEach((l, i) => pesee(g, 'PREMIX0001', 'PREMIX', i, {code: l.code, aliment: l.aliment, kg: l.cible}, {lot: l.lot || '', sur: t.lignes.length}));
  g.bien(C, 'melangeuse.fin', {id: 'PREMIX0001', tournee: 'PREMIX', date: AUJ, debut: '09:00', finChargement: '09:20', fin: '09:40', debutDistribution: '09:40', repartition: t.repartition, animauxLots: t.animauxLots, joursLots: t.joursLots, lignes: t.lignes.map(l => ({code: l.code, aliment: l.aliment, net: l.cible, ms: l.ms, lot: l.lot}))});
  const co = conso(g, 'PREMIX0001'), kg = {}; co.forEach(x => { kg[x.code_lot] = (kg[x.code_lot] || 0) + Number(x.kg_brut_charge); });
  egal(Object.keys(kg).sort(), ['BOX2', 'GEN_HANGAR', 'TAR_MAGUELO'], 'Consommations_jour : 3 lots, BOX2 (pas PREPA)');
  for (const [lot, att] of [['GEN_HANGAR', 1915], ['BOX2', 420], ['TAR_MAGUELO', 845]]) ok(Math.abs((kg[lot] || 0) - att) <= 10, lot + ' : ' + att + ' kg à 10 kg près', kg[lot]);
  const h = ferme(); h.bien(K, 'lots.commander', ordreDe(s)); h.bien(K, 'lots.commander', {id: 'LOTCMD0001', annule: true}); h.vider();
  const u = h.plan().tournees.find(x => x.id === 'PREMIX'); ok(u && !u.lignes.some(l => l.code === 'A911'), 'annulée : l\'ancienne tournée revient', u && u.lignes.map(l => l.code));
});

partie('historique et rattrapage', () => {
  const g = monde();
  const lg = [{code: 'A901', aliment: 'Foin inventé', kg: 600, ms: 80}, {code: 'A905', aliment: 'Soja inventé', kg: 90, ms: 90}];
  a('08:00', LUNDI); lg.forEach((l, i) => pesee(g, 'PLEMY00001', 'PLEMY', i, l, {sur: 2}));
  g.bien(C, 'melangeuse.fin', {id: 'PLEMY00001', tournee: 'PLEMY', date: LUNDI, debut: '08:00', finChargement: '08:10', fin: '08:20', debutDistribution: '08:20', repartition: {GEN_PLEMY: 1}, animauxLots: {GEN_PLEMY: 60}, joursLots: {GEN_PLEMY: 2.5}, jours: 2.5, lignes: lg.map(l => ({code: l.code, aliment: l.aliment, net: l.kg, ms: l.ms}))});
  const v = lignesDe(5000); v.forEach((l, i) => pesee(g, 'VLLUNDI001', 'VL', i, l)); finir(g, 'VLLUNDI001', 'VL', v, {date: LUNDI});
  g.bien(K, 'melangeuse.corriger', {apresFin: true, id: 'PLEMY00001', ordre: 1, n: 1, tournee: 'PLEMY', code: 'A901', aliment: 'Foin inventé', net: 640, saisi: 640, marque: 'tapé, sans photo'});
  a('08:00', plusJ(1)); g.vider();
  const toutes = () => Object.keys(g.feuilles).filter(n => !/Journal/.test(n)).map(n => [n, g.feuilles[n].d.length]);
  const av = JSON.stringify(toutes());
  let r = g.appel(K, 'historique.jour', {du: LUNDI, au: LUNDI, lot: 'GEN_PLEMY'}); ok(r.ok, 'historique.jour répond', r.erreur);
  const m = ((r.jours || [])[0] || {}).melangeuses || [], x = m.find(y => y.id === 'PLEMY00001') || {};
  egal([m.length, x.total], [1, 730], '« lundi à Plémy » : 1 mélangeuse, 730 kg (le poids corrigé, une seule fois)');
  egal((x.aliments || []).map(y => y.kg).sort((p, q) => p - q), [90, 640], 'kilos par aliment');
  const l = (x.lots || [])[0] || {}; egal([l.code, l.kg, Math.round(l.kgParTete * 10) / 10], ['GEN_PLEMY', 730, 12.2], 'par lot et par tête (60 génisses)');
  egal(['id', 'lot', 'heure', 'heureEstimee', 'total', 'nordKg', 'sudKg', 'lots', 'aliments', 'origine', 'chauffeur', 'auteur'].filter(k => !(k in x)), [], 'les champs du contrat');
  /* lot 2 (décision de Kevin du 01/01) : « Ce qui a été distribué » est dans Ration pour tout le monde : salarié et chauffeur le lisent */
  for (const [nom, cle] of [['responsable', R], ['salarié', S], ['chauffeur', C]]) egal(g.appel(cle, 'historique.jour', {du: LUNDI, au: LUNDI}).ok, true, 'historique.jour : ' + nom + ' oui');
  ok(g.appel(N, 'historique.jour', {du: LUNDI, au: LUNDI}).ok === false, 'historique.jour : nutritionniste refusé');
  ok(g.appel(K, 'historique.jour', {du: plusJ(-60), au: AUJ}).ok === false, 'plus de 31 jours : refusé');
  const trous = () => { const t = g.appel(K, 'historique.trous'); if (!t.ok) throw new Error(t.erreur); return t.trous; };
  const de = (lot, jour) => trous().filter(t => t.date === jour && lot.test(t.lot));
  egal(de(/^VL/, AUJ).length, 1, 'trou mardi pour les vaches : dit');
  egal(de(/^VL/, LUNDI).length, 0, 'lundi fait : pas de trou');
  egal(de(/PLEMY/, AUJ).length, 0, 'Plémy de 2,5 jours lundi 8 h : pas de trou mardi');
  egal(JSON.stringify(toutes()), av, 'historique : lecture seule');
  const t = de(/^VL/, AUJ)[0] || {}; egal(t.proposition, null, 'sans commande ce jour-là : aucune proposition inventée');
  for (const [role, [cle]] of Object.entries(QUI)) if (role !== 'kevin') {
    ok(g.appel(cle, 'historique.trous').ok === false, 'historique.trous : ' + role + ' refusé');
    const n = g.lignes('Jours_sans').length, y = g.dire(cle, 'historique.rien', {id: 'NON' + role + '0001', date: AUJ, lot: t.lot, motif: 'x'}); ok(!y.ok && g.lignes('Jours_sans').length === n, 'historique.rien : ' + role + ' refusé', y.erreur || y.ok);
  }
  g.bien(K, 'historique.rien', {id: 'RIEN000001', date: AUJ, lot: t.lot, motif: 'rien ce jour-là'}); egal([de(/^VL/, AUJ).length, g.lignes('Jours_sans').length], [0, 1], '« rien ce jour-là » : une ligne, le trou ne revient plus');
  a('08:00', plusJ(4)); g.vider(); ok(de(/PLEMY/, plusJ(3)).length === 1, 'Plémy : la distribution finie, le jour non couvert est un trou', trous().filter(y => /PLEMY/.test(y.lot)));
});

partie('bilan : droits', () => {
  const g = monde(), lundi = plusJ(-8);
  for (const [role, [cle]] of Object.entries(QUI)) {
    const oui = role === 'kevin' || role === 'responsable';
    let r = g.appel(cle, 'bilan.semaine', {lundi}); egal(r.ok === true, oui, 'bilan.semaine : ' + role + (oui ? ' oui' : ' refusé'));
    const n = g.lignes('Bilan_semaine').length; r = g.dire(cle, 'bilan.garder', {id: 'BILAN' + role, lundi}); egal(r.ok === true, oui, 'bilan.garder : ' + role + (oui ? ' oui' : ' refusé'));
    if (!oui) egal(g.lignes('Bilan_semaine').length, n, 'bilan.garder ' + role + ' : 0 ligne');
  }
  egal(g.lignes('Bilan_semaine').length, 1, 'gardé deux fois sans rien de changé : une seule ligne');
});
fin_('lots_v2_gs_test');
