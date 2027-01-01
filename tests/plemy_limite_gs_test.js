/* L1-04 – le maximum brut par vache (maïs de Plémy) sur les lignes des vaches du plan, et le réglage du chargement réservé à Kevin.
   Vrais .gs, faux Google, ration INVENTÉE (maximum inventé : 16 kg sur « Maïs du bas inventé »). Usage : node tests/plemy_limite_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const H = require('./melangeuse_v2_gs_test');
const {ok, egal, partie, fin_, K, R, C, S, N, monde, lignesVL, commande} = H;

/* le plan tel que le rendait le serveur d'avant : seul le remplaçant était posé */
const AVANT = `mel_poserRemplacants_ = function (f, tournees) {
  var v = mel_rationVersion_(f); if (!v) return;
  var par = Object.create(null);
  v.lignes.forEach(function (l) { if (l.compense_par) par[String(l.code).toUpperCase()] = String(l.compense_par); });
  (tournees || []).forEach(function (t) {
    if (String(t.id).indexOf("VL") !== 0) return;
    (t.lignes || []).forEach(function (l) { var c = par[String(l.code).toUpperCase()]; if (c) l.compensePar = c; });
  });
};`;
const toutes = p => p.tournees.flatMap(t => t.lignes.map(l => ({...l, t: t.id})));
const avecMax = p => toutes(p).filter(l => 'maxBrut' in l);
const vaches = p => toutes(p).filter(l => /^VL/.test(l.t));
const sansMax = p => JSON.stringify(p.tournees, (k, v) => k === 'maxBrut' ? undefined : v);
const plan = g => { g.vider(); return g.plan(); };

partie('ration de l\'appli avec un maximum', () => {
  const g = monde(), p = plan(g), l = avecMax(p);
  egal(p.sourceRation, 'appli', 'la ration en service est celle de l\'appli');
  ok(l.length > 0 && l.every(x => /^VL/.test(x.t) && x.code === 'A906' && x.maxBrut === 16), 'maxBrut 16 sur le maïs du bas, sur les tournées des vaches seulement', l);
  egal(l.length, vaches(p).filter(x => x.code === 'A906').length, 'chaque ligne de ce maïs le porte');
  ok(vaches(p).filter(x => x.code === 'A906').every(x => x.compensePar === 'A907'), 'le remplaçant est toujours là');
  g.executer(AVANT);
  const q = plan(g);
  egal(avecMax(q).length, 0, '(plan d\'avant : aucun maxBrut)');
  egal(sansMax(p), JSON.stringify(q.tournees), 'le reste des tournées est identique au plan d\'avant');
});

partie('commande de Kevin', () => {
  const g = monde(); g.bien(K, 'melangeuse.commander', commande(5000));
  const l = avecMax(plan(g));
  ok(l.length > 0 && l.every(x => x.code === 'A906' && x.maxBrut === 16), 'avec une commande : maxBrut toujours posé', l);
});

partie('sans maximum', () => {
  const g = monde(), sans = lignesVL().map(l => ({...l, max_brut_kg: ''}));
  g.bien(K, 'rationref.enregistrer', {id: 'RATION0002', lot: 'VL_BREHAND', du: '2027-03-02', lignes: sans, motif: 'sans maximum', confirme: true});
  const p = plan(g);
  ok(vaches(p).length > 0 && p.sourceRation === 'appli' && avecMax(p).length === 0, 'ration de l\'appli sans maximum : champ absent', avecMax(p));
});

partie('ancienne feuille', () => {
  const g = monde({ration: false}), p = plan(g);
  ok(vaches(p).length > 0 && p.sourceRation !== 'appli' && avecMax(p).length === 0, 'ancienne feuille : champ absent', [p.sourceRation, avecMax(p)]);
});

partie('le réglage du chargement : Kevin seul écrit', () => {
  const g = monde(), cle = 'melangeuse.consignes_chargement';
  const valeur = JSON.stringify({v: 1, retourKg: 50, aliments: [{id: 'orge', consigne: 'Programme 2 · mélanger ON', moins: 20, plus: 25}]});
  const lu = () => g.lignes('Reglages').filter(x => (x.cle || x['Clé']) === cle);
  for (const [nom, c] of [['responsable', R], ['chauffeur', C], ['salarié', S], ['nutritionniste', N]]) {
    const r = g.dire(c, 'socle.reglage_ecrire', {cle, valeur});
    ok(r.ok === false, nom + ' : écriture refusée', r);
  }
  g.bien(K, 'socle.reglage_ecrire', {cle, valeur, module: 'melangeuse'});
  const r = g.appel(K, 'socle.reglages'), x = (r.liste || []).find(y => y.cle === cle);
  egal(x && x.valeur, valeur, 'Kevin : enregistré et relu tel quel');
});

fin_('plemy_limite_gs_test');
