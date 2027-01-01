/* V2-C-b03 – comportements du train AB gardés dans la refonte, côté serveur : vrais .gs, faux Google, horloge figée. Données INVENTÉES.
   4. Plus de 60 animaux dans un box (passage du matin) : pas cru dans le prémix, nombre inconnu, et c'est dit.
   5. Poids corrigé EN MOINS par Kevin après « Terminé » : le stock de l'aliment remonte d'autant.
      Comptage fait avant la mélangeuse : le stock remonte. Comptage fait après : le compte fait foi, la correction ne s'ajoute pas par-dessus.
   Usage : node tests/gardes_train_ab_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const H = require('./melangeuse_v2_gs_test');
const {ok, egal, partie, fin_, K, C, AUJ, a, plusJ, monde, passage, charger} = H;

partie('4. plus de 60 animaux dans un box : pas cru', () => {
  for (const [box, code, autre] of [['box2', 'BOX2', 'BOX3'], ['box3', 'BOX3', 'BOX2']]) {
    const g = monde();
    g.bien(K, 'prepa.mode', {id: 'MODE' + code + 'M1', box, mode: 'maguelo', du: '2027-03-01', motif: 'test'});
    g.bien(K, 'lots.regler', {id: 'CIBLE' + code + '1', codeLot: code, kgMS: 9, pailleKg: 0, pailleComprise: true, du: '2027-03-01'});
    const lire = n => { passage(g, code, n, AUJ, '05:' + String(10 + (n % 40)).padStart(2, '0')); g.vider(); const r = g.appel(K, 'lots.etat', {lot: 'PREMIX'}); return {r, lot: (r.lots || []).find(x => x.code === code)}; };
    let x = lire(60); egal([x.r.ok, x.lot && x.lot.effectif], [true, 60], code + ' : 60 au passage du matin : cru');
    for (const n of [61, 150]) {
      g.feuilles.Effectifs_jour.d.length = 1;
      x = lire(n); egal(x.lot && x.lot.effectif, null, `${code} : ${n} au passage du matin : nombre inconnu, jamais ${n}`);
      ok((x.r.manque || []).some(t => /nombre d'animaux inconnu/.test(t) && t.startsWith((x.lot || {}).nom)), `${code} : ${n} : et c'est dit`, x.r.manque);
    }
  }
});

/* silo 8 = code A027 (réglages de stocks par défaut) ; 1 000 kg notés par la mélangeuse, Kevin corrige à 600 le lendemain */
function ferme() {
  const g = monde(); charger(g, ['Stocks']); g.G.stocksLivraisons_ = () => ({fichier: null, lignes: [], erreur: ''}); g.vider(); return g;
}
const compter = (g, kg) => { g.bien(K, 'stocks.inventaire', {inventaire: 'i' + kg, lignes: [{id: 'silo8', valeur: kg, unite: 'kg'}]}); };
/* le vrai Sheets ne rend pas l'apostrophe posée devant une date ou une heure ; le faux la garde : on l'enlève comme lui */
const commeSheets = g => ['Consommations_jour', 'Chargements'].forEach(n => { const d = (g.feuilles[n] || {}).d || []; d.forEach(r => r.forEach((v, i) => { if (typeof v === 'string' && v[0] === "'") r[i] = v.slice(1); })); });
const stock = g => { commeSheets(g); g.vider(); const r = g.appel(K, 'stocks.etat', {}); if (!r.ok) throw new Error(r.erreur); return r.silos.find(x => x.id === 'silo8').stockCalcule; };
const charge = g => {
  const l = {code: 'A027', aliment: 'Aliment inventé', kg: 1000, ms: 90};
  g.bien(C, 'melangeuse.pesee', {id: 'STOCK00001', tournee: 'VL', ordre: 1, code: l.code, aliment: l.aliment, cible: 1000, net: 1000, saisi: 1000, heure: '08:30', marque: 'lu', sur: 1});
  g.bien(C, 'melangeuse.fin', {id: 'STOCK00001', tournee: 'VL', date: AUJ, debut: '08:20', finChargement: '08:40', fin: '08:50', debutDistribution: '08:45', repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: 150}, lignes: [{code: l.code, aliment: l.aliment, net: 1000, ms: l.ms}]});
};
const corriger = (g, n, net) => g.bien(K, 'melangeuse.corriger', {apresFin: true, id: 'STOCK00001', ordre: 1, n, net});

partie('5. comptage AVANT la mélangeuse', () => {
  const g = ferme(); a('06:00'); compter(g, 5000); a('08:50'); charge(g); a('09:00'); egal(stock(g), 4000, '5 000 comptés, 1 000 chargés : 4 000');
  a('10:00'); corriger(g, 1, 600); egal(stock(g), 4400, 'Kevin corrige à 600 : le stock remonte de 400, tout de suite');
  a('07:00', plusJ(1)); egal(stock(g), 4400, 'et le lendemain');
  const h = ferme(); a('06:00'); compter(h, 5000); a('08:50'); charge(h); a('10:00', plusJ(1)); corriger(h, 1, 600); egal(stock(h), 4400, 'corrigé le lendemain : le stock remonte de 400');
});

partie('5. comptage APRÈS la mélangeuse', () => {
  const g = ferme(); a('08:50'); charge(g); a('12:00'); compter(g, 3900); egal(stock(g), 3900, 'compté après la mélangeuse : 3 900');
  a('14:00'); corriger(g, 1, 600); egal(stock(g), 3900, 'corrigé après le comptage : le compte fait foi, rien ajouté');
  const h = ferme(); a('08:50'); charge(h); a('10:00'); corriger(h, 1, 600); a('12:00'); compter(h, 3900); egal(stock(h), 3900, 'compté après la correction : 3 900');
});

fin_('gardes_train_ab_gs_test');
