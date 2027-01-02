/* APPLI-18, H-1 : ce qui a été donné (appli + Horizon, aimants), le fait du jour, et la vache faite qui s'aggrave.
   Produits et vaches INVENTÉS. node tests/h1_faits_gs_test.js */
'use strict';
const T = require('./sante2_commun');
const {ok, bloc, fin, monde, vache, J} = T;
const AUJ = '2026-12-22';
function preparer() {
  const g = monde(AUJ + 'T09:00:00');
  g.charger(['apps-script/SanteFaits.gs']);
  g.adm = []; g.hz = [];
  g.G.sante6Administrations_ = () => g.adm;
  g.G.santeHorizonLignesOnglet_ = () => g.hz;
  g.donnes = n => { delete g.cache.sante_faits_horizon; return J(g.G.santeDonnes_(n)); };
  return g;
}
const adm = (animal, produit, quand, o = {}) => Object.assign({animal, produit_nom: produit, noms_horizon: [], fait_le: quand, date: quand.slice(0, 10), par: 'Elise', quantite: 10, unite: 'ml', voie: 'IM', n: 1}, o);
const hz = (animal, produit, date, o = {}) => Object.assign({animal, produit, date, heure: '07:00', dose: '10 ml'}, o);

bloc('donné : une fois si vu des deux côtés ; 21 jours ; aimants sans limite', () => {
  const g = preparer();
  g.adm = [adm('9801', 'Produit X', AUJ + 'T07:10:00'), adm('9801', 'Produit Z', '2026-11-01T07:00:00')];
  g.hz = [hz('9801', 'PRODUIT X FORTE', AUJ), hz('9801', 'Produit Y', '2026-12-20'), hz('9801', 'Produit X', '2026-12-19'), hz('9801', 'Aimant rumen', '2026-09-15'), hz('9801', 'Vieux produit', '2026-11-01'), hz('9802', 'Produit W', AUJ)];
  const d = g.donnes('9801')['9801'];
  ok(() => d.donnes.map(x => x.produit + '@' + x.date + ':' + x.source).join('|') === 'Produit X@2026-12-19:horizon|Produit Y@2026-12-20:horizon|Produit X@2026-12-22:appli', 'donnés : ' + JSON.stringify(d.donnes.map(x => [x.produit, x.date, x.source])));
  ok(() => d.donnes[2].heure === '07:10' && d.donnes[2].dose === '10 ml' && d.donnes[2].voie === 'IM', 'détail appli');
  ok(() => d.aimants.join() === '2026-09-15', 'aimant de 3 mois : ' + d.aimants);
  ok(() => !g.donnes('9801')['9802'], 'numero : une seule vache');
  ok(() => g.donnes()['9802'], 'sans numéro : toutes');
});
bloc('fait du jour et rang ; un appel sans réponse l\'emporte', () => {
  const g = preparer();
  g.liste([vache('9801', {d: {rumination: 300, ingestion: 150}}), vache('9802', {d: {rumination: 300, ingestion: 150}}), vache('9803', {d: {temp_lait_max: 40.4}})]);
  g.adm = [adm('9801', 'Produit X', AUJ + 'T07:10:00'), adm('9802', 'Produit X', AUJ + 'T07:00:00'), adm('9803', 'Produit X', '2026-12-21T07:00:00')];
  g.G.santeAttentesJour_ = () => [{animal: '9803', par: 'Xavier', fait_le: AUJ + 'T08:00:00', pourquoi: 'à revoir demain'}];
  g.G.santeAppelsOuverts_ = () => [{animal: '9802', par: 'Xavier', ouvert_le: AUJ + 'T06:30:00', etat: 'sans_reponse', urgent: false, raison: 'r'}];
  const L = g.pour(), a = n => L.vaches.find(v => v.numero === n).attention;
  ok(() => a('9801').fait.reponse === 'TRAITEE' && a('9801').fait.par === 'Elise' && /Produit X, 7 h 10/.test(a('9801').fait.texte) && a('9801').rang === 'faite', 'traitée : ' + JSON.stringify(a('9801').fait) + a('9801').rang);
  ok(() => a('9802').fait.reponse === 'APPELE', 'appel sans réponse, même plus tôt : ' + JSON.stringify(a('9802').fait));
  ok(() => a('9803').fait.reponse === 'ATTENDRE' && a('9803').rang === 'faite', 'attendre : ' + JSON.stringify(a('9803').fait) + a('9803').rang);
  ok(() => a('9801').donnes.length === 1 && a('9801').donnes[0].produit === 'Produit X', 'la carte porte ce qui a été donné');
  g.G.santeAppelsOuverts_ = () => [{animal: '9802', par: 'Xavier', ouvert_le: AUJ + 'T06:30:00', etat: 'sans_reponse', urgent: true}];
  ok(() => g.a('9802').rang === 'urgence', 'appel urgent sans réponse : en haut, pas en bas');
});
bloc('la vache faite qui s\'aggrave au passage suivant remonte', () => {
  const g = preparer();
  g.liste([vache('9804', {d: {rumination: 400, ingestion: 280}})]);
  g.note('9804', {texte: 'vue'});
  g.adm = [adm('9804', 'Produit X', AUJ + 'T07:10:00')];
  g.liste([vache('9804', {d: {lait: 15, rumination: 200, ingestion: 100}})], {genere_le: AUJ + 'T08:30:00'});
  g.executer('santeAttentionEvenements_ = (function (f) { return function () { var o = f(true); Object.keys(o).forEach(function (k) { o[k].forEach(function (e) { if (e.snap) e.snap.genere = "2026-12-22T06:20:00"; e.quand = "2026-12-22T06:30:00.000Z"; }); }); return o; }; })(santeAttentionEvenements_);');
  const a = g.a('9804');
  ok(() => a && a.etat === 'aggrave' && a.fait && a.rang === 'urgence', 'remonte : ' + JSON.stringify(a && [a.etat, a.fait, a.rang]));
});
bloc('chauffeur : pas de produits', () => {
  const g = preparer();
  g.liste([vache('9805', {d: {rumination: 300, ingestion: 150}})]);
  g.adm = [adm('9805', 'Produit X', AUJ + 'T07:10:00')];
  g.executer('droitModuleApi_ = function () { return false; };');
  ok(() => g.a('9805').donnes.length === 0 && g.a('9805').fait.reponse === 'TRAITEE', 'sans l\'écran Santé : « traitée » oui, produits non');
});
bloc('injection dite par le vétérinaire : à faire, pas « donnée »', () => {
  const g = preparer();
  g.liste([vache('9806')]);
  g.G.santeAppelsDus_ = () => [{animal: '9806', appel: 'a1', produit: 'Produit V', prochaine: AUJ, texte: ''}];
  const L = g.pour();
  ok(() => L.injections_avis.length === 1 && L.vaches.every(v => v.attention.donnes.length === 0), 'dans injections_avis, pas dans donnés');
});
bloc('suivi : champs du PC recopiés', () => {
  const g = preparer();
  g.liste([vache('9807')], {suivi: [{numero: '9808', categorie: 'vache en lactation', nom: 'Lila – Pré-diagnostic : x', jours_lactation: 40, criteres: ['c'], traitement: {maladie: 'mammite', debut: AUJ}, mesures: {dernieres_24h: {lait: 30}}, v6: {lot: 'VL', aimant_le: '2026-10-01'}}]});
  const s = g.pour().suivi[0];
  ok(() => s.categorie === 'vache en lactation' && s.nom === 'Lila' && s.jours === 40 && s.criteres[0] === 'c' && s.traitement.maladie === 'mammite' && s.v6 && s.v6.aimant_le === '2026-10-01', JSON.stringify(s));
});
fin('h1_faits_gs_test');
