/* V2-C-b01 – le box 3 ne mange jamais deux fois : serveur du prémix (vrais .gs, faux Google, horloge figée). Recette et effectifs INVENTÉS.
   Règle de la ferme : les jours où son mode est « vl » (prépa), le box 3 n'a rien du prémix ; le box 2 y reste. Usage : node tests/lots_box3_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const H = require('./melangeuse_v2_gs_test');
const {ok, egal, partie, fin_, K, C, AUJ, a, plusJ, monde, passage, somme} = H;
const L1 = require('./donnees/moteur_v2_attendus.json').cas.find(c => c.nom.startsWith('L1')).entree;
const DEMAIN = plusJ(1);

/* box 3 en « maguelo » aujourd'hui, en « vl » à partir de demain */
function ferme() {
  const g = monde();
  /* v0.7.3 : ce test décrit le box 3 SEUL (règles d'avant le 02/01/2027, gardées par le contrat § E) ; le box 2 et 3 ensemble : prepa_deux_box_gs_test.js et serveur_073_gs_test.js. */
  g.executer('PREPA_ENSEMBLE_DU = "2099-01-01"');
  [...L1.recette, ...L1.mineraux, {code: 'A011', nom: 'Paille de litière inventée', ms: 80}].forEach(x => g.bien(K, 'aliments.ecrire', {code: x.code, nom: x.nom, nomCourt: x.nom.split(' ')[0], categorie: x.gTete ? 'mineral' : 'fourrage', emplacement: 'Test', msDefaut: x.ms, du: '2027-01-01', au: '', alias: ''}));
  g.regler('lots.paille_ms_pct', '80');
  const sh = g.feuilles.Ration_reference, ligne = (x, type, v) => sh.appendRow([1, new g.G.Date(), '2027-03-01', 'GEN_HANGAR', x.ordre, x.code, x.nom, type, v, '', x.compensePar || '', 'melangeuse', '', 'test', 'Kevin']);
  L1.recette.forEach(x => ligne(x, 'pct_ms', x.pctMS)); L1.mineraux.forEach(x => ligne(x, 'kg_brut_vache', x.gTete / 1000));
  [['box2', 'maguelo', '2027-03-01'], ['box3', 'maguelo', '2027-03-01'], ['box3', 'vl', DEMAIN]].forEach(([box, mode, du], i) => g.bien(K, 'prepa.mode', {id: 'MODEBOX000' + i, box, mode, du, motif: 'test'}));
  const lots = L1.lots.concat({code: 'BOX3', nom: 'Box 3', effectif: 6, kgMS: 12, pailleKg: 0, pailleComprise: true});
  lots.forEach((x, i) => { passage(g, x.code, x.effectif); passage(g, x.code, x.effectif, DEMAIN); g.bien(K, 'lots.regler', {id: 'CIBLE0000' + i, codeLot: x.code, kgMS: x.kgMS, pailleKg: x.pailleKg || 0, pailleComprise: x.pailleComprise !== false, du: '2027-03-01'}); });
  g.vider(); return g;
}
const moteur = (g, e) => JSON.parse(g.executer(`JSON.stringify(ARV_MOTEUR.premix(${JSON.stringify(e)}))`));
/* l'entrée avec le box 3 : « reste » = les heures des jours qu'on ne lui compte pas */
const avecBox3 = resteH => Object.assign({}, L1, {jours: 2, lots: L1.lots.concat({code: 'BOX3', nom: 'Box 3', effectif: 6, kgMS: 12, pailleKg: 0, pailleComprise: true, resteH, resteReelH: 0})});
const ordre = (g, id, e) => { const s = moteur(g, e); return {id, lot: 'PREMIX', jours: e.jours, entree: e, lignes: s.lignes, tournee: s.tournee, total: s.total}; };
const premix = g => g.plan().tournees.find(x => x.id === 'PREMIX');
const box3 = t => !!t && (t.lots.includes('BOX3') || t.lignes.some(l => l.lot === 'BOX3') || 'BOX3' in t.repartition);

partie('lots.etat : les modes jour par jour', () => {
  const g = ferme(), r = g.appel(K, 'lots.etat', {lot: 'PREMIX'}), b = (r.lots || []).find(x => x.code === 'BOX3');
  ok(!!b, 'aujourd\'hui en « maguelo » : le box 3 est proposé', r.erreur);
  egal(b && [b.modes[AUJ], b.modes[DEMAIN], b.modes[plusJ(14)]], ['maguelo', 'vl', 'vl'], 'ses modes des jours suivants partent au téléphone (lecture sans réseau)');
  a('08:00', DEMAIN); g.vider();
  egal(g.appel(K, 'lots.etat', {lot: 'PREMIX'}).lots.map(x => x.code).sort(), ['BOX2', 'GEN_HANGAR', 'TAR_MAGUELO'], 'le jour de la prépa : box 3 absent, box 2 présent');
});

partie('commander : jamais accepté avec un jour de prépa', () => {
  const g = ferme(), n = () => g.lignes('Commandes_lots').length;
  let r = g.dire(K, 'lots.commander', ordre(g, 'DEUXJOURS1', avecBox3(0)));
  ok(!r.ok && n() === 0 && /Box 3 en prépa/.test(r.erreur), '2 jours de box 3 alors qu\'il passe en prépa demain : refusé', r.erreur || r.ok);
  r = g.dire(K, 'lots.commander', ordre(g, 'UNJOUR0001', avecBox3(24)));
  ok(r.ok && n() === 1, '1 jour sur 2 pour le box 3 : accepté', r.erreur);
  ok(box3(premix(g)) && !premix(g).alerte, 'chargée le jour même : le box 3 est dans la tournée, sans alerte');
  a('08:00', DEMAIN); g.vider();
  r = g.dire(K, 'lots.commander', ordre(g, 'PREPA00001', avecBox3(24)));
  ok(!r.ok && n() === 1, 'le jour de la prépa : toute commande avec le box 3 est refusée', r.erreur || r.ok);
});

partie('« Je charge » le lendemain : la part du box 3 est enlevée, et dite', () => {
  const g = ferme(), cmd = ordre(g, 'VEILLE0001', avecBox3(24));
  g.bien(K, 'lots.commander', cmd); a('08:00', DEMAIN); g.vider();
  const t = premix(g);
  ok(t && !box3(t) && t.lots.includes('BOX2'), 'plus rien pour le box 3, le box 2 reste', t && t.lots);
  ok(/Box 3 en prépa/.test(t && t.alerte || ''), 'le chauffeur le lit', t && t.alerte);
  const sans = moteur(g, L1);
  egal(t.lignes.filter(l => l.code !== 'A011').map(l => [l.code, l.cible]), sans.lignes.filter(l => l.kg > 0.5 && l.code !== 'A011').map(l => [l.code, l.kg]), 'les kilos sont ceux d\'un prémix sans box 3');
  ok(cmd.total > sans.total && somme(t.lignes.filter(l => l.code !== 'A011').map(l => l.cible)) <= sans.total, 'donc moins que la commande de la veille', [cmd.total, sans.total]);
  const phrase = x => ((x && x.alerte || '').match(/: ([\d\s,]+) kg au lieu de ([\d\s,]+) kg(, paille comprise)?\./) || []), n = s => Number(String(s).replace(/\s/g, '').replace(',', '.'));
  egal([n(phrase(t)[1]), !!phrase(t)[3]], [somme(t.lignes.map(l => l.cible)), t.lignes.some(l => l.lot)], 'D3 : « X kg » = le total affiché, paille dite si elle est dedans');
  const v = ferme(); v.bien(K, 'lots.commander', ordre(v, 'AVANT00001', avecBox3(24))); v.vider(); const avant = somme(premix(v).lignes.map(l => l.cible));
  egal([n(phrase(t)[2]), t.lignes.some(l => l.lot)], [avant, true], 'D3 : « au lieu de Y » = le total affiché avant, avec la même paille');
  const u = ferme(); u.bien(K, 'lots.commander', ordre(u, 'ARRET00001', avecBox3(24)));
  u.bien(K, 'prepa.mode', {id: 'MODEARRET1', box: 'box3', mode: 'arret', du: AUJ, motif: 'test'}); u.vider();
  ok(!box3(premix(u)) && /à l'arrêt/.test(premix(u).alerte), 'box 3 arrêté après la commande : enlevé aussi', premix(u).alerte);
});

fin_('lots_box3_test');
