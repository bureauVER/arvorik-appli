/* APPLI-18, H-1 : le pré-diagnostic de chaque carte, « va mieux » refusé, rang, échantillons en pause, cause de lot, pannes.
   Vaches INVENTÉES (98xx). node tests/h1_prediag_gs_test.js */
'use strict';
const path = require('path');
const T = require('./sante2_commun');
const {ok, bloc, fin, monde, vache, series, F} = T;
const SG = () => { const g = monde(); return g; };
const pred = (g, n, qui) => { const a = g.a(n, qui); return a ? a.prediag : null; };
const conducti = {AVG: {conductivite: 5}, AVD: {conductivite: 5}, ARG: {conductivite: 5}, ARD: {conductivite: 7, alerte: true}};

bloc('règles 1 et 2 : le texte du PC, dans « pourquoi » ou collé au nom', () => {
  const g = SG();
  const v1 = vache('9801', {pourquoi: ['a', 'b', 'c', 'd', 'e', 'f', 'Pré-diagnostic : métrite probable']}); v1.nom = 'Praline – Pré-diagnostic : métrite probable';
  const v2 = vache('9802'); v2.nom = 'Fleur (Pre-diagnostic : cétose à vérifier)';
  g.liste([v1, v2]);
  const L = g.pour();
  const a = L.vaches.find(v => v.numero === '9801'), b = L.vaches.find(v => v.numero === '9802');
  ok(() => a.attention.prediag.source === 'pc' && a.attention.prediag.texte === 'métrite probable' && a.nom === 'Praline', 'ligne de pourquoi (même la 7e) : texte du PC, nom nettoyé : ' + JSON.stringify([a.nom, a.attention.prediag]));
  ok(() => b.attention.prediag.source === 'pc' && b.attention.prediag.texte === 'cétose à vérifier' && b.nom === 'Fleur', 'collé au nom : une seule fois, nom propre : ' + JSON.stringify([b.nom, b.attention.prediag]));
});
bloc('règles 3, 4, 5', () => {
  const g = SG();
  const v3 = vache('9803', {q: conducti, criteres: ['Conductivité ArD']});
  const v4 = vache('9804'); v4.suspicions = [{pathologie: 'P099', motif: 'Trouble digestif à vérifier'}, {pathologie: 'P098', motif: 'Autre piste A'}, {motif: 'Autre piste B'}, {motif: 'Autre piste C'}];
  const v5 = vache('9805', {d: {rumination: 300, ingestion: 150}}), v6 = vache('9806');
  const v7 = vache('9807', {q: conducti, criteres: ['Conductivité ArD'], v6: {heures_sans_robot: 19}, d: {lait: 10}});
  const v8 = vache('9808'); v8.suspicions = [{pathologie: 'P071', motif: 'Avortement possible'}];
  g.liste([v3, v4, v5, v6, v7, v8]);
  ok(() => pred(g, '9803').texte === 'Mammite possible, arrière droit' && pred(g, '9803').source === 'regles', 'règle 3 : ' + JSON.stringify(pred(g, '9803')));
  ok(() => pred(g, '9804').texte === 'Trouble digestif à vérifier' && pred(g, '9804').source === 'horizon' && pred(g, '9804').autres.join('|') === 'Autre piste A|Autre piste B', 'règle 4, 2 autres au plus : ' + JSON.stringify(pred(g, '9804')));
  ok(() => /^Pas de maladie reconnue\. Rumination à 60 % de sa normale, ingestion à 50 % de sa normale\. À examiner\.$/.test(pred(g, '9805').texte) && pred(g, '9805').source === 'signes', 'règle 5, 2 signes : ' + pred(g, '9805').texte);
  ok(() => pred(g, '9806').texte === 'Pas de maladie reconnue. À examiner.', 'règle 5, aucun signe : ' + pred(g, '9806').texte);
  ok(() => /^Mammite possible, arrière droit · retard au robot \(19 h\)$/.test(pred(g, '9807').texte), 'mammite + retard : les deux se lisent : ' + pred(g, '9807').texte);
  ok(() => g.a('9808').maladie !== 'boiterie' && pred(g, '9808').texte === 'Avortement possible', 'P071 n\'est pas une boiterie : ' + JSON.stringify(pred(g, '9808')));
});
bloc('piste boiterie', () => {
  const g = SG();
  g.liste([vache('9810', {d: {temp_lait_max: 39.9, ingestion: 150}}), vache('9811', {d: {temp_lait_max: 39.9, ingestion: 150, rumination: 250}})]);
  ok(() => pred(g, '9810').autres.indexOf('boiterie : la faire marcher') === 0, 'T° du lait + ingestion, rumination normale, mamelle rien : ' + JSON.stringify(pred(g, '9810')));
  ok(() => pred(g, '9811').autres.indexOf('boiterie : la faire marcher') < 0, 'rumination en baisse : pas de piste boiterie');
  ok(() => g.a('9810').chiffres.length === 2 && /Ingestion : 50 % de sa normale/.test(g.a('9810').chiffres.map(c => c.texte).join(' ')) && /T° du lait : \+ 1,3 °C/.test(g.a('9810').chiffres.map(c => c.texte).join(' ')), 'chiffres : ' + JSON.stringify(g.a('9810').chiffres));
});
bloc('jamais « en guérison » à tort', () => {
  const g = SG();
  const avec = (n, o) => { const v = vache(n, o); v.pourquoi = ['Pré-diagnostic : mammite en voie de guérison']; return v; };
  const inconnu = avec('9822'); delete inconnu.mesures.dernieres_24h.ingestion;
  g.liste([avec('9820', {d: {ingestion: 150}}), avec('9821'), inconnu, avec('9823', {d: {lait: 35.9}}), avec('9824', {d: {lait: 36, ingestion: 270}})]);
  const R = 'Soignée, mais pas revenue à la normale : la revoir.';
  ok(() => pred(g, '9820').texte === R, 'ingestion 50 % : ' + pred(g, '9820').texte);
  ok(() => pred(g, '9821').texte === 'mammite en voie de guérison', 'revenue : la phrase reste');
  ok(() => pred(g, '9822').texte === R, 'ingestion inconnue : ' + pred(g, '9822').texte);
  ok(() => pred(g, '9823').texte === R, 'lait sous 90 %');
  ok(() => pred(g, '9824').texte === 'mammite en voie de guérison', 'lait et ingestion à 90 % juste : revenue');
});
bloc('« va mieux » refusé sous 90 % ou inconnu', () => {
  const g = SG();
  const a = {retard_h: null};
  const o = d => ({expl: {traitement: {mammite: true, quartiers: ['ARD']}, signes: [{code: 'mammite_conductivite', grave: true, neutralise: null}]}, R: {mieux_pct: 5}, st: {derniere: null}, signale: false, genere: T.LISTE});
  const v = d => vache('9825', {d, series: series({lait: [20, 20, 20, 20, 20], rumination: [400, 400, 400, 400, 400], ingestion: [200, 200, 200, 200, 200]})});
  const flat = d => { const x = v(d); x.jours = 120; return x; };
  ok(() => g.G.santeSignesVaMieux_(flat({lait: 38, ingestion: 300}), a, o()) === true, 'témoin : revenue et en hausse → va mieux');
  ok(() => g.G.santeSignesVaMieux_(flat({lait: 38, ingestion: 250}), a, o()) === false, 'ingestion 83 % : non');
  ok(() => g.G.santeSignesVaMieux_(flat({lait: 30, ingestion: 300}), a, o()) === false, 'lait 75 % : non');
  ok(() => g.G.santeSignesVaMieux_(flat({lait: 38, ingestion: null}), a, o()) === false, 'ingestion inconnue : non');
  g.regler('sante.suivi.retour_pct', 70);
  ok(() => g.G.santeSignesVaMieux_(flat({lait: 30, ingestion: 250}), a, o()) === true, 'réglage retour_pct respecté');
});
bloc('échantillons en pause', () => {
  const g = SG();
  const cel = n => vache(n, {v6: {cellules_max_48h: 2155}});
  g.liste([cel('9830')], {genere_le: '2027-01-03T05:12:00'});
  g.heure('2027-01-03T07:00:00');
  let a = g.a('9830');
  ok(() => a.rang === 'suivie' && a.tache === null && a.ligne === '2 155 000 cellules, sans autre signe. Suivie par Horizon.', 'pause : ' + JSON.stringify([a.rang, a.tache, a.ligne]));
  ok(() => a.prediag.texte.length > 0, 'avec un pré-diagnostic');
  g.regler('sante.echantillon.pour', '9830@2027-01-02 ; 9999@2027-01-02');
  a = g.a('9830');
  ok(() => a.rang === 'voir' && a.tache === 'prelever', 'Kevin demande un échantillon : ' + JSON.stringify([a.rang, a.tache]));
  g.regler('sante.echantillon.pour', '');
  g.heure('2027-01-16T07:00:00'); g.liste([cel('9830')], {genere_le: '2027-01-16T05:12:00'});
  a = g.a('9830');
  ok(() => a.rang === 'voir' && a.tache === 'prelever', 'le 16/01, on redemande : ' + JSON.stringify([a.rang, a.tache]));
});
bloc('une vache nommée dans le mot du PC n\'est ni repliée ni en pause', () => {
  const g = SG();
  g.liste([vache('9830', {v6: {cellules_max_48h: 2155}}), vache('9831')], {genere_le: '2027-01-03T05:12:00', probleme: 'Demain matin : 9830 (échantillon), 9831 (température).'});
  g.heure('2027-01-03T07:00:00');
  ok(() => g.a('9830').rang === 'voir' && g.a('9830').tache === 'prelever', 'échantillon demandé : ' + JSON.stringify([g.a('9830').rang, g.a('9830').tache]));
  ok(() => g.a('9831').rang === 'voir', 'pas repliée : ' + g.a('9831').rang);
});
bloc('cause de lot', () => {
  const g = SG();
  const gen = (n, lot, ing) => { const v = vache(n, {jours: 200, d: {ingestion: ing}, v6: {lot}}); v.categorie = 'génisse'; return v; };
  g.liste([gen('9840', 'G2', 150), gen('9841', 'G2', 150), gen('9842', 'G3', 150), gen('9843', 'G2', 300)]);
  const L = g.pour();
  ok(() => L.lots.length === 1 && L.lots[0].lot === 'G2' && L.lots[0].animaux.sort().join() === '9840,9841', 'un lot, 2 génisses : ' + JSON.stringify(L.lots));
  ok(() => L.lots[0].texte === 'Génisses du lot G2 : 2 mangent moins. Regarde d\'abord la ration, l\'eau et l\'auge. Après, chaque génisse.', 'phrase : ' + L.lots[0].texte);
  ok(() => L.vaches.find(v => v.numero === '9840').attention.lot_cause === 'G2' && !L.vaches.find(v => v.numero === '9842').attention.lot_cause, 'cartes marquées');
});
bloc('rang', () => {
  const g = SG();
  const saine = vache('9850'), grave = vache('9851', {d: {temp_lait_max: 40.4}});
  g.liste([saine, grave, vache('9852', {d: {rumination: 300, ingestion: 150}})]);
  ok(() => g.a('9851').rang === 'urgence', 'signe grave : ' + g.a('9851').rang);
  ok(() => g.a('9850').rang === 'suivie', 'à surveiller : ' + g.a('9850').rang);
  ok(() => /urgence|voir/.test(g.a('9852').rang), '2 signes : ' + g.a('9852').rang);
  ok(() => g.pour().horizon_lu.texte === 'Horizon lu à 6 h 20', 'heure de lecture : ' + JSON.stringify(g.pour().horizon_lu));
});
bloc('300 vaches au hasard : aucun pré-diagnostic vide', () => {
  const g = SG();
  let s = 12345; const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const un = l => l[Math.floor(r() * l.length)], ou = x => r() < 0.3 ? null : x;
  const vaches = [];
  for (let i = 0; i < 300; i++) {
    const v = vache(String(9000 + i), {jours: un([0, 3, 14, 15, 120, 400, null]), d: {lait: ou(Math.round(r() * 60)), rumination: ou(Math.round(r() * 650)), ingestion: ou(Math.round(r() * 400)), temp_lait_max: ou(37 + Math.round(r() * 40) / 10)},
      n: r() < 0.2 ? {lait: null, rumination: null, ingestion: null, temp_lait_max: null} : {}, criteres: un([[], ['Chute de lait'], ['Boiterie'], ['Alerte cellules'], ['Temps d\'absence']]),
      pourquoi: un([[], ['Pas venue au robot depuis 30 h'], ['Pré-diagnostic : '], ['Pré-diagnostic : guérie'], ['x'.repeat(300)]]), v6: {heures_sans_robot: un([null, 5, 13, 40]), cellules: ou(Math.round(r() * 3000))}});
    v.nom = un(['', 'Nom', 'Pré-diagnostic :', 'Nom - Pré-diagnostic : va mieux', null]);
    if (r() < 0.3) v.suspicions = [{pathologie: un(['P001', 'P071', '']), motif: un(['', 'Avortement', 'y'.repeat(300), 'en guérison'])}];
    vaches.push(v);
  }
  g.liste(vaches);
  const L = g.pour('K'), tout = L.vaches;
  ok(() => tout.length === 300, 'toutes les vaches sont là : ' + tout.length);
  const mauvaises = tout.filter(v => { const p = v.attention && v.attention.prediag; return !p || !String(p.texte).trim() || p.texte.length > 120 || !Array.isArray(p.autres) || p.autres.length > 2 || !v.attention.rang; });
  ok(() => mauvaises.length === 0, 'aucun pré-diagnostic vide ou trop long : ' + mauvaises.length + ' ' + JSON.stringify(mauvaises[0] && mauvaises[0].attention.prediag));
});
bloc('panne de chaque source : la liste est servie', () => {
  const noms = ['sante6Administrations_', 'santeHorizonLignesOnglet_', 'santeAttentesDues_', 'santeAttentesJour_', 'santeSuiviPour_', 'santeAppelsOuverts_', 'santeAppelsDus_', 'santeAppelsLait_',
    'santeFaitsSources_', 'santeDonnes_', 'santeFaitsJour_', 'santePrediag_', 'santeAttentionChiffres_', 'santeEchantillonEnPause_', 'santeAttentionLots_', 'santeSignesExpliquer_', 'santeSignesAppliquer_'];
  for (const n of noms) {
    const g = F.creer().charger(T.FICHIERS.concat('apps-script/SanteFaits.gs'));
    const h = monde();
    h.charger(['apps-script/SanteFaits.gs']);
    h.liste([vache('9860', {d: {temp_lait_max: 40.4}}), vache('9861')]);
    h.executer(n + ' = function () { throw new Error("panne"); };');
    let L = null; try { L = h.pour(); } catch (e) { L = {erreur: e.message}; }
    ok(() => L && !L.erreur && L.vaches.length + (L.attention_vues || []).length >= 2 && L.vaches.every(v => v.attention && v.attention.prediag && v.attention.prediag.texte), 'panne de ' + n + ' : ' + (L && L.erreur || L.vaches.length));
  }
});
bloc('fichier du PC sans tableau « vaches » : illisible, jamais « aucun »', () => {
  const g = SG();
  g.liste(undefined, {vaches: {}});
  const L = g.pour();
  ok(() => /illisible/i.test(L.erreur || ''), 'erreur dite : ' + JSON.stringify(L).slice(0, 120));
});
fin('h1_prediag_gs_test');
