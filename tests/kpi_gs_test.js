/* v0.5.4 – Test Node de l'« Accueil Arvorik » côté base : apps-script/Kpi.gs (+ Api.gs, Journee.gs, Veaux.gs, Rapports.gs),
   services Google imités. Données INVENTÉES (vaches 99xx, chiffres ronds).
   1. Synthèse des traites : kg → litres (÷ 1,03), égout / veaux en L, L/vache et % ; vaches des jours estimés recalculées ;
      statut « estimé » gardé pour les graphiques.
   2. « Liste des dernières traites » : traites/vache, refus/vache, échecs, vitesse, concentré/100 kg ; dernier jour du
      fichier (pas fini) ignoré ; lignes AVG/SUM ignorées ; un fichier n'est lu qu'une fois.
   3. Dossier « KPI – données » : Infolabo + MG/MP → lait 7 % produit (× (MG+MP) ÷ 7), livré (× (TB+TP) ÷ 70), écart par collecte.
   4. Saisies : refus du matin VL (premier du jour), ration validée avant 8 h (oui / non / pas encore).
   5. Relevé de l'heure : alertes rouges/orange, stocks, vaches à revoir ; « il y a 24 h ».
   6. Actions : tuiles (Kevin : tout + état ; Xavier : sa liste), série depuis 2024, regler (Kevin seul, contrôles), actualiser.
   7. rapportsVeille appelle le relevé KPI ; deuxième passage dans la même heure sans fichier nouveau : rien à faire.
   Usage : node tests/kpi_gs_test.js */
'use strict';
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const proche = (a, b, e = 0.01) => typeof a === 'number' && Math.abs(a - b) <= e;

const g = F.creer();
g.G.MimeType = {GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet'};
g.charger(['apps-script/Api.gs', 'apps-script/Journee.gs', 'apps-script/Veaux.gs', 'apps-script/Rapports.gs', 'apps-script/Kpi.gs']);
const G = g.G;
g.executer('function mel_planningRoles_(iso) { return { roles: {}, source: "planning (test)" }; }');
g.props.API_CLES = JSON.stringify({
  KEVINCLETEST000001: {prenom: 'Kevin', role: 'kevin', actif: true}, XAVIERCLETEST00001: {prenom: 'Xavier', role: 'salarie', actif: true},
  ALEXISCLETEST00001: {prenom: 'Elise', role: 'salarie', actif: true}, MATTEOCLETEST00001: {prenom: 'Matteo', role: 'chauffeur', actif: true},
  ALEXISVRAICLETEST1: {prenom: 'Alexis', role: 'salarie', actif: true}
});
g.personnes([{prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'}, {prenom: 'Xavier', role: 'salarie', mail: 'xavier@ferme-test.invalid'},
  {prenom: 'Elise', role: 'salarie', mail: 'elise@ferme-test.invalid'}, {prenom: 'Matteo', role: 'chauffeur', mail: 'matteo@ferme-test.invalid'},
  {prenom: 'Alexis', role: 'salarie', mail: 'alexis@ferme-test.invalid'}]);
g.executer('function accesSemaineTestApi_() { return true; }');
const K = 'KEVINCLETEST000001', XR = 'XAVIERCLETEST00001', X = 'ALEXISCLETEST00001', MA = 'MATTEOCLETEST00001', AL = 'ALEXISVRAICLETEST1';
const p2 = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const J = k => iso(new Date(Date.now() + k * 864e5));
const AUJ = J(0);

/* ---------- faux Drive ---------- */
let nId = 0;
const fichier = (nom, texte, maj = new Date()) => {
  const f = {id: 'kpiF' + (++nId) + '_abcdefghij', nom, texte, maj};
  f.getId = () => f.id; f.getName = () => f.nom; f.getLastUpdated = () => f.maj; f.getMimeType = () => /\.json$/.test(nom) ? 'application/json' : 'text/csv';
  f.getBlob = () => ({getDataAsString: () => f.texte, getBytes: () => Array.from(Buffer.from(f.texte, 'utf8'))});
  return f;
};
const iter = l => { const c = l.slice(); return {hasNext: () => c.length > 0, next: () => c.shift()}; };
const dossier = (nom, fichiers, sous = {}) => ({getName: () => nom, getId: () => 'D_' + nom, getFiles: () => iter(fichiers),
  getFoldersByName: n => iter(sous[n] ? [sous[n]] : []), createFolder: n => (sous[n] = dossier(n, []))});
const synth = [], traitesDossier = [], traitesImportes = [], donnees = [];
let donneesExiste = false;
const dImportes = dossier('importés', traitesImportes), dTraites = dossier('Horizon – Liste des dernières traites', traitesDossier, {'importés': dImportes});
const dDonnees = dossier('KPI – données', donnees), infolabo = [], dInfolabo = dossier('Infolabo – Lait livré et qualité', infolabo);
const avantDossiers = G.DriveApp.getFoldersByName;
G.DriveApp.getFoldersByName = n => n === 'Horizon – Liste des dernières traites' ? iter([dTraites]) : n === 'KPI – données' ? iter(donneesExiste ? [dDonnees] : [])
  : n === 'Infolabo – Lait livré et qualité' ? iter([dInfolabo]) : avantDossiers(n);
const infolaboUnique = [];
G.DriveApp.getFilesByName = n => iter(n === 'traites_brehand.json' ? synth : n === "Infolabo – Lait livré et qualité – Ferme d'Arvorik" ? infolaboUnique : []);

/* ---------- 1. synthèse (30 jours, réel depuis J-10) ---------- */
const parJour = [];
for (let k = -30; k <= -1; k++) {
  const reel = k >= -10, tot = 8240 + (k === -1 ? 103 : 0);           // kg
  parJour.push({date: J(k), statut: reel ? 'réel' : 'estimé', lait_total_robots: tot,
    litres: {tank_principal: 7800, tank_2: 200, egout: 103, m4use_canne: 30, veaux: 230},
    litres_par_vache: {tank_principal: 39, egout: 0.515, veaux: 1.15}, vaches_traites: reel ? 200 : null});
}
synth.push(fichier('traites_brehand.json', JSON.stringify({format: 'arvorik-traites-2', mis_a_jour: AUJ, dernier_jour: J(-1), par_jour: parJour})));

/* ---------- 2. export « Liste des dernières traites » (J-3 complet, J-2 complet, J-1 en cours) ---------- */
const csv = l => l.map(r => r.map(x => '"' + x + '"').join(',')).join('\n');
const tete = [['', '', '', '', '', '', '', '', '', '', 'Temps de traite', '', '', ''],
  ['N° d\'animal', 'Nom de l\'animal', 'Etiquette', 'Adresse périph.', 'Date et heure de visite', 'Production de la traite', 'Intervalle', 'Consommation totale réelle', 'Consommation 05', 'Description', 'AvG', 'Destination de lait', 'Raison destination de lait', 'Vitesse de traite'],
  ['AVG', '', '', '', '', '13,3', '', '1,62', '', '', '', '', '', ''], ['SUM', '', '', '', '', '68663,8', '', '8336,90', '', '', '', '', '', '']];
const visite = (an, quand, prod, conso, desc, vit) => [String(an), 'TEST', '', '101', quand, prod, '08:00', conso, '0.00', desc, '5:00', prod ? 'Tank à lait 1' : '', prod ? 'Sans raison' : '', vit];
const lignes = [];
[J(-3), J(-2)].forEach(d => {
  // 2 vaches : 9901 (3 traites réussies + 1 refus), 9902 (2 réussies, 1 échec de connexion avec un peu de lait, 1 blocage)
  lignes.push(visite(9901, d + ' 00:20', '12.0', '1.50', 'Réussite', '2.4'), visite(9901, d + ' 08:20', '11.0', '1.40', 'Réussite', '2.6'),
    visite(9901, d + ' 16:20', '13.0', '1.60', 'Réussite', '2.5'), visite(9901, d + ' 18:00', '', '', 'Intervalle traite mini non écoulé', ''),
    visite(9902, d + ' 02:00', '14.0', '1.20', 'Réussite', '2.0'), visite(9902, d + ' 13:00', '15.0', '1.30', 'Réussite', '3.0'),
    visite(9902, d + ' 20:00', '2.0', '0.30', 'Temps de connexion', '1.5'), visite(9902, d + ' 21:00', '', '', 'Heure de blocage', ''));
});
lignes.push(visite(9901, J(-1) + ' 00:30', '10.0', '1.00', 'Réussite', '2.4'));
const fTraites = fichier(J(-1) + ' – Liste des dernières traites (Horizon) – v1.csv', '﻿' + csv(tete.concat(lignes)));
traitesImportes.push(fTraites);

/* ---------- saisies de l'appli : Refus (VL) et Plans validés ---------- */
const shR = G.SpreadsheetApp.getActive().insertSheet('Refus');
shR.appendRow(['horodatage', 'date', 'heure', 'prenom', 'id', 'code_lot', 'lot', 'kg_restant']);
shR.appendRow([new Date(), "'" + J(-1), "'06:40", 'Xavier', 'r1', 'VL_BREHAND', 'Vaches laitières', 150]);
shR.appendRow([new Date(), "'" + AUJ, "'10:10", 'Xavier', 'r3', 'VL_BREHAND', 'Vaches laitières', 90]);
shR.appendRow([new Date(), "'" + AUJ, "'06:30", 'Xavier', 'r2', 'VL_BREHAND', 'Vaches laitières', 210]);
shR.appendRow([new Date(), "'" + AUJ, "'06:35", 'Xavier', 'r4', 'PREPA', 'Prépa vêlage', 40]);
const shP = G.SpreadsheetApp.getActive().insertSheet('Plans validés');
shP.appendRow(['horodatage', 'date', 'heure', 'prenom', 'decision', 'commentaire', 'proposition', 'plan_json']);
shP.appendRow([new Date(), "'" + J(-3), "'07:40", 'Kevin', 'Validée', '', '', '']);
shP.appendRow([new Date(), "'" + J(-1), "'08:30", 'Kevin', 'Validée', '', '', '']);

/* ---------- relevé : alertes imitées ---------- */
G.jr_alertesPour_ = () => [{niveau: 'rouge', module: 'sante', texte: 'a'}, {niveau: 'orange', module: 'stocks', texte: 'b'}, {niveau: 'orange', module: 'refus', texte: 'c'}, {niveau: 'jaune', module: 'gnr', texte: 'd'}];
G.sante_aRevoir_ = () => [{animal: '9901'}, {animal: '9901'}, {animal: '9902'}];

/* ---------- fonctions pures ---------- */
const SJ = G.kpiSyntheseJours_({par_jour: parJour}, 1.03);
const j1 = SJ[J(-1)], j20 = SJ[J(-20)];
ok(proche(j1.v.lait_l, 8343 / 1.03) && proche(j1.v.egout_l, 100) && proche(j1.v.veaux_l, 230 / 1.03), 'synthèse : kg ÷ 1,03 = litres (lait, égout, veaux)');
ok(proche(j1.v.egout_pct, 103 / 8343 * 100) && proche(j1.v.egout_lv, 0.5) && j1.v.vaches === 200 && j1.statut === 'réel', 'synthèse : égout en % et L/vache, vaches réelles');
ok(j20.statut === 'estimé' && j20.v.vaches === 200 && proche(j20.v.lait_vache, 8240 / 1.03 / 200), 'synthèse : jour estimé, vaches = tank ÷ L/vache (7800 ÷ 39 = 200)');
const TJ = G.kpiTraitesJours_(G.veauxLaitTable_('﻿' + csv(tete.concat(lignes))));
ok(Object.keys(TJ).sort().join(',') === [J(-3), J(-2)].join(','), 'traites : dernier jour du fichier (en cours) ignoré : ' + Object.keys(TJ).join(','));
const t2 = TJ[J(-2)];
ok(t2.traites === 6 && t2.refus === 1 && t2.echecs === 1 && t2.vaches === 2, 'traites : 6 traites (dont 1 incomplète), 1 refus, 1 échec, blocage ignoré, 2 vaches');
ok(proche(t2.lait, 67) && proche(t2.conc, 7.3) && proche(t2.vitesse, 12.5 / 5), 'traites : lait 67 kg, concentré 7,3 kg, vitesse moyenne des traites réussies');
const tk = G.kpiTraitesEnKpi_(t2);
ok(proche(tk.traites_vache, 3) && proche(tk.refus_vache, 0.5) && proche(tk.conc_100, 7.3 / 67 * 100), 'traites : 3 traites/vache, 0,5 refus/vache, concentré pour 100 kg');
/* v0.5.5 : par robot (échecs, concentré) et temps mort par quartier (format réel : titres « Temps de traite » / « Temps mort de traite » au-dessus) */
{
  const T2 = [['', '', '', '', '', '', '', '', '', '', 'Temps de traite', '', '', '', 'Temps mort de traite', '', '', '', '', '', '', ''],
    ['N° d\'animal', 'Nom de l\'animal', 'Etiquette', 'Adresse périph.', 'Date et heure de visite', 'Production de la traite', 'Intervalle', 'Consommation totale réelle', 'Consommation 05', 'Description', 'AvG', 'ArG', 'AvD', 'ArD', 'AvG', 'ArG', 'AvD', 'ArD', 'Indication Cellules', 'Destination de lait', 'Raison destination de lait', 'Vitesse de traite']];
  const v2 = (rob, quand, prod, conso, desc, tmArD) => ['9901', 'T', '', rob, quand, prod, '08:00', conso, '0', desc, '1:30', '1:30', '1:30', '1:30', '0:10', '0:10', '0:10', tmArD, '50', 'Tank à lait 1', 'Sans raison', '3'];
  const L2 = [];
  for (let k = 0; k < 25; k++) {
    L2.push(v2('101', J(-2) + ' 0' + (k % 9) + ':00', '200', '24', 'Réussite', '0:10'));     // 101 : 12 kg / 100 kg
    L2.push(v2('102', J(-2) + ' 1' + (k % 9) + ':00', '200', '12', 'Réussite', '0:40'));     // 102 : 6 kg / 100 kg, ArD qui traîne
  }
  for (let k = 0; k < 9; k++) L2.push(v2('102', J(-2) + ' 20:0' + k, '', '', 'Temps de connexion', ''));
  L2.push(v2('101', J(-1) + ' 00:10', '10', '1', 'Réussite', '0:10'));
  const R2 = G.kpiTraitesJours_(G.veauxLaitTable_(csv(T2.concat(L2))))[J(-2)], K2 = G.kpiTraitesEnKpi_(R2);
  ok(K2.robot_echecs_max === 9, 'robots : 9 échecs au robot 102 (le plus touché)');
  ok(proche(K2.conc_robot_ecart, 100 / 3), 'robots : concentré 12 et 6 kg / 100 kg → écart de 33 % à la moyenne (capteur d\'aliment)');
  ok(proche(K2.temps_mort_s, (25 * 4 * 10 + 25 * 3 * 10 + 25 * 40) / 200) && proche(K2.temps_mort_max_s, 40), 'robots : temps mort moyen, pire quartier = 102 ArD (40 s)');
}
const premierTard = G.kpiTraitesJours_(G.veauxLaitTable_(csv(tete.concat([visite(9901, J(-5) + ' 09:00', '10', '1', 'Réussite', '2'), visite(9901, J(-4) + ' 01:00', '10', '1', 'Réussite', '2'), visite(9901, J(-3) + ' 01:00', '10', '1', 'Réussite', '2')]))));
ok(!premierTard[J(-5)] && premierTard[J(-4)], 'traites : premier jour commencé après 2 h (fenêtre glissante) ignoré');
const DJ = G.kpiDonneesJours_({format: 'arvorik-kpi-1', source: 'x', jours: [{date: J(-2), livre_l: 5000, tb: 42, tp: 34, l7_prod: 1, inconnu: 3, mg: '4,1'}]});
ok(DJ[J(-2)].livre_l === 5000 && DJ[J(-2)].mg === 4.1 && DJ[J(-2)].l7_prod === undefined && DJ[J(-2)].inconnu === undefined, 'données : champs connus pris (virgule acceptée), calculés et inconnus refusés');
ok(Object.keys(G.kpiDonneesJours_({format: 'autre', jours: [{date: J(-2), mg: 4}]})).length === 0, 'données : format inconnu ignoré');

/* saisies (heure imposée) */
const a7 = new Date(); a7.setHours(7, 0, 0, 0);
const a9 = new Date(); a9.setHours(9, 0, 0, 0);
let SA = G.kpiSaisies_(100, a7);
ok(SA[AUJ].refus_vl === 210 && SA[J(-1)].refus_vl === 150, 'refus du matin VL = premier refus du jour (06:30 → 210 kg), autres lots ignorés');
ok(SA[J(-3)].ration_8h === 1 && SA[J(-1)].ration_8h === 0 && SA[J(-2)].ration_8h === 0, 'ration : validée à 7 h 40 = oui ; à 8 h 30 = non ; jour sans validation = non');
ok(SA[AUJ].ration_8h === undefined, 'ration du jour avant 8 h : pas encore');
SA = G.kpiSaisies_(100, a9);
ok(SA[AUJ].ration_8h === 0, 'ration du jour après 8 h sans validation : non');

/* ---------- 3. relevé complet (Kevin : « Relire maintenant ») ---------- */
let r = g.appel(K, 'kpi.actualiser', {});
ok(r.ok && r.kevin && r.relu && r.relu.changes.length >= 2, 'kpi.actualiser (Kevin) : ' + JSON.stringify(r.relu || r.erreur));
const sh = g.feuilles['KPI – jours'];
ok(sh && sh.d.length === 32 && sh.d[0][0] === 'Date', 'onglet « KPI – jours » : en-tête + 31 jours (' + (sh ? sh.d.length : 0) + ' lignes)');
ok(r.defs.length > 30 && r.etat && r.etat.synthese && r.etat.synthese.jours === 30, 'Kevin voit tous les KPI et l\'état des sources');
const jr = r.jours[J(-2)];
ok(jr && proche(jr.v.traites_vache, 3) && proche(jr.v.lait_l, 8240 / 1.03, 0.1), 'tuiles : jour J-2 avec traites (export) et lait (synthèse)');
ok(r.jours[AUJ] && r.jours[AUJ].v.alertes_rouges === 1 && r.jours[AUJ].v.alertes_oranges === 2 && r.jours[AUJ].v.stocks_bas === 1 && r.jours[AUJ].v.sante_revoir === 2,
  'relevé : 1 rouge, 2 orange, 1 alerte de stock, 2 vaches à revoir (sans doublon)');
ok(r.defs.find(d => d.id === 'mg').attente && !r.defs.find(d => d.id === 'egout_l').attente, 'MG robots « en attente de données », égout non');
ok(r.etat.donneesDossier === false, 'dossier « KPI – données » absent : signalé, pas d\'erreur');

/* série */
r = g.appel(K, 'kpi.serie', {id: 'egout_l'});
ok(r.ok && r.points.length === 30 && r.points[0][0] === J(-30) && r.points[0][2] === 1 && r.points[29][2] === 0, 'série égout : 30 jours, estimés marqués (1), réels (0)');
ok(proche(r.points[29][1], 100, 0.01), 'série égout : 100 L la veille');
r = g.appel(K, 'kpi.serie', {id: 'lait_l'});
ok(r.points.every(p => p[2] === 0), 'série lait : jamais « estimé » (le lait total des robots est exact)');
r = g.appel(K, 'kpi.serie', {id: 'nimporte'});
ok(!r.ok && /inconnu/.test(r.erreur), 'série : KPI inconnu refusé');

/* ---------- profils : Xavier (responsable) voit tout ; Elise (salarié aux vaches) et Matteo (mélangeuse) leur liste ---------- */
r = g.appel(XR, 'kpi.tuiles', {});
ok(r.ok && r.profil === 'direction' && r.defs.length > 50 && !r.etat && !r.reglages, 'Xavier (responsable) : tout, sans état ni réglages (' + r.defs.length + ' KPI)');
r = g.appel(X, 'kpi.tuiles', {});
const ids = r.defs.map(d => d.id);
ok(r.ok && r.profil === 'vaches' && !r.kevin && !r.etat && ids.includes('egout_pct') && ids.includes('mammites_pct') && !ids.includes('conc_100') && !ids.includes('ms_vache'), 'Elise (vaches) : liste par défaut (' + ids.length + ' KPI)');
ok(!Object.keys(r.jours[J(-2)].v).includes('conc_100'), 'Elise : les valeurs des KPI cachés ne partent pas');
r = g.appel(MA, 'kpi.tuiles', {});
ok(r.ok && r.profil === 'melangeuse' && r.defs.some(d => d.id === 'ms_vache') && !r.defs.some(d => d.id === 'mammites_pct'), 'Matteo (mélangeuse) : ration, pas la santé');
r = g.appel(X, 'kpi.serie', {id: 'conc_100'});
ok(!r.ok && /Kevin/.test(r.erreur), 'Elise : série d\'un KPI pas coché refusée');
r = g.appel(X, 'kpi.regler', {seuils: {}});
ok(!r.ok && /Kevin/.test(r.erreur), 'Elise ne peut pas régler');

/* ---------- réglages (Kevin) ---------- */
r = g.appel(K, 'kpi.regler', {seuils: {egout_l: {orange: 30, rouge: 20}}});
ok(!r.ok && /orange/.test(r.erreur), 'seuil orange > rouge refusé');
r = g.appel(K, 'kpi.regler', {seuils: {egout_l: {orange: 15, rouge: 35}, inconnu: {orange: 1}}, salaries: ['egout_l', 'conc_100', 'pasla']});
ok(r.ok && r.defs.find(d => d.id === 'egout_l').seuil.orange === 15 && r.reglages.salaries.join(',') === 'egout_l,conc_100', 'Kevin règle les seuils et la liste des salariés');
r = g.appel(X, 'kpi.tuiles', {});
ok(r.defs.map(d => d.id).join(',') === 'egout_l,conc_100' && r.defs[0].seuil.orange === 15, 'Elise voit la nouvelle liste et les seuils de Kevin');
r = g.appel(K, 'kpi.regler', {profils: {vaches: [], melangeuse: ['ms_vache', 'mammites_pct']}, seuils: {mammites_pct: {orange: 3, rouge: 5}}});
ok(r.ok && r.reglages.profils.melangeuse.join(',') === 'ms_vache,mammites_pct', 'Kevin coche les KPI de chaque profil (santé du mois comprise)');
r = g.appel(X, 'kpi.tuiles', {});
ok(r.ok && r.defs.length === 0, 'liste vide = aucun KPI pour les salariés aux vaches');
r = g.appel(MA, 'kpi.tuiles', {});
ok(r.defs.map(d => d.id).join(',') === 'ms_vache,mammites_pct' && r.defs[1].seuil.orange === 3 && r.defs[1].mode === 'mois', 'Matteo : sa liste, seuil mensuel réglé par Kevin');

/* v0.5.5 : profil « robots » ; Alexis = mélangeuse + robots (décision de Kevin du 07/12) ; Kevin change le profil de chacun */
r = g.appel(AL, 'kpi.tuiles', {});
ok(r.ok && r.profils.join('+') === 'melangeuse+robots' && r.defs.some(d => d.id === 'ms_vache') && r.defs.some(d => d.id === 'robot_echecs_max') && r.defs.some(d => d.id === 'mammites_recidives') && !r.defs.some(d => d.id === 'egout_pct'),
  'Alexis : mélangeuse + robots (pannes, capteur d\'aliment, temps mort, mammites récidivantes)');
r = g.appel(K, 'kpi.tuiles', {});
ok(r.reglages.personnes.map(x => x.prenom + ':' + x.profils.join('+')).join(',') === 'Alexis:melangeuse+robots,Elise:vaches,Matteo:melangeuse' && r.reglages.profils.robots.includes('conc_robot_ecart'), 'Kevin : profil de chaque salarié (Xavier, responsable, voit tout)');
r = g.appel(K, 'kpi.regler', {personnes: {elise: ['vaches', 'robots', 'pasla']}});
ok(r.ok && r.reglages.personnes.find(x => x.prenom === 'Elise').profils.join('+') === 'vaches+robots', 'Kevin donne deux profils à Elise');
ok(!g.appel(K, 'kpi.regler', {personnes: {Inconnu: ['vaches']}}).ok, 'personne inconnue : refusé');
ok(!g.appel(X, 'kpi.regler', {personnes: {Elise: ['robots']}}).ok, 'un salarié ne change pas les profils');
g.appel(K, 'kpi.regler', {personnes: {Elise: ['vaches']}});

/* ---------- 4. KPI – données (Infolabo + MG/MP) puis relevé automatique ---------- */
donneesExiste = true;
donnees.push(fichier('infolabo_test.json', JSON.stringify({format: 'arvorik-kpi-1', source: 'infolabo', jours: [
  {date: J(-5), livre_l: 16000, tb: 42, tp: 34}, {date: J(-3), livre_l: 15800, tb: 42, tp: 34}, {date: J(-1), livre_l: 16200, tb: 41, tp: 34, cellules: 190}]})));
const mgmp = [];
for (let k = -7; k <= -1; k++) mgmp.push({date: J(k), mg: 4.2, mp: 3.4});
donnees.push(fichier('mgmp_test.json', JSON.stringify({format: 'arvorik-kpi-1', source: 'horizon-mgmp', jours: mgmp})));
let e = G.rapportsVeille();
ok(e.kpi && e.kpi.changes.some(c => /infolabo/.test(c)) && e.kpi.changes.some(c => /mgmp/.test(c)), 'rapportsVeille → relevé KPI : 2 fichiers de données lus');
r = g.appel(K, 'kpi.serie', {id: 'l7_prod'});
const l7 = 8240 / 1.03 * (4.2 + 3.4) / 7;
ok(r.points.length === 7 && proche(r.points[0][1], l7, 0.1), 'lait 7 % produit = lait (L) × (MG + MP) ÷ 7');
r = g.appel(K, 'kpi.serie', {id: 'l7_livre'});
ok(r.points.length === 3 && proche(r.points[0][1], 16000 * 76 / 70, 0.1), 'lait 7 % livré = livré × (TB + TP) ÷ 70');
r = g.appel(K, 'kpi.serie', {id: 'ecart_l7'});
const prod2 = 2 * l7, livre2 = 15800 * 76 / 70;
ok(r.points.length === 2 && r.points[0][0] === J(-3) && proche(r.points[0][1], prod2 - livre2, 0.5), 'écart par collecte : 2 jours de lait 7 % produit − 1 collecte (' + (r.points[0] ? Math.round(r.points[0][1]) : '?') + ' L)');
r = g.appel(K, 'kpi.serie', {id: 'ecart_pct'});
ok(proche(r.points[0][1], (prod2 - livre2) / prod2 * 100, 0.01), 'écart en % du lait 7 % produit');
r = g.appel(K, 'kpi.serie', {id: 'ratio_mgmp'});
ok(r.points.length === 7 && proche(r.points[0][1], 4.2 / 3.4), 'ratio MG/MP');
const vus = JSON.parse(g.props.KPI_VUS || '{}');
ok(Object.keys(vus).some(k => k.startsWith('t:')) && Object.keys(vus).some(k => k.startsWith('d:')), 'fichiers lus notés (pas relus au prochain passage)');
e = G.kpiVeille_(false);
ok(e.rien === true, 'deuxième passage dans la même heure, rien de nouveau : rien à faire');
fTraites.maj = new Date(Date.now() + 1000);
e = G.kpiVeille_(false);
ok(!e.rien && e.etat.changes.some(c => /traites/.test(c)), 'export des traites remplacé : relu');
ok(g.feuilles['KPI – jours'].d.length === 32, 'pas de jour en double dans l\'onglet');

/* il y a 24 h : relevé de la veille dans KPI_HEURES */
const H = JSON.parse(g.props.KPI_HEURES);
const hier = new Date(Date.now() - 25 * 3600000), cleH = iso(hier) + ' ' + p2(hier.getHours());
H[cleH] = {alertes_rouges: 4, sante_revoir: 7};
g.props.KPI_HEURES = JSON.stringify(H);
G.kpiViderCache_();
r = g.appel(K, 'kpi.tuiles', {});
ok(r.il24h && r.il24h.v.alertes_rouges === 4, 'tuiles : valeurs d\'il y a 24 h (relevé de la veille)');
ok(!JSON.stringify(r).includes('€'), 'aucun « € » dans la réponse');

/* ---------- Infolabo : CSV du Claude de Kevin (TB/TP en g/L → g/kg) ---------- */
const csvI = 'Date de collecte,Date du résultat,Litres,TB (g/L),TP (g/L),Cellules (milliers/mL),Germes (milliers/mL),Inhibiteurs,Lipolyse,Source\n' +
  J(-14) + ',' + J(-12) + ',15000,43.26,35.02,210,,négatif,,mail test\n' + J(-12) + ',,15400,,,,,,,mail test\n' + J(-12) + ',' + J(-10) + ',,42.23,35.02,230,,,,mail test\n';
const IJ = G.kpiInfolaboJours_(G.veauxLaitTable_(csvI), 1.03);
ok(IJ[J(-14)].livre_l === 15000 && proche(IJ[J(-14)].tb, 42) && proche(IJ[J(-14)].tp, 34) && IJ[J(-14)].cellules === 210, 'Infolabo : litres, TB/TP g/L ÷ 1,03 = g/kg, cellules');
ok(IJ[J(-12)].livre_l === 15400 && proche(IJ[J(-12)].tb, 41) && IJ[J(-12)].cellules === 230, 'Infolabo : volume et résultats d\'une même collecte sur 2 lignes réunis');
const IJk = G.kpiInfolaboJours_(G.veauxLaitTable_('Date de collecte,Litres,TB (g/kg),TP (g/kg)\n' + J(-14) + ',15000,42,34\n'), 1.03);
ok(IJk[J(-14)].tb === 42, 'Infolabo : TB déjà en g/kg gardé tel quel');
const IJu = G.kpiInfolaboJours_(G.veauxLaitTable_('Date de collecte,Litres,TB (g/kg),TP (g/kg),Urée (mg/L)\n' + J(-14) + ',15000,42,34,"215"\n' + J(-13) + ',15000,42,34,abc\n' + J(-12) + ',15000,42,34,\n'), 1.03);
ok(IJu[J(-14)].uree === 215 && IJu[J(-14)].tb === 42, 'Infolabo : urée du tank (mg/L) rangée dans uree, TB inchangé');
ok(IJu[J(-13)].uree === undefined && IJu[J(-12)].uree === undefined && IJu[J(-13)].livre_l === 15000, 'Infolabo : urée illisible ou vide → pas de valeur (jamais 0), le reste est gardé');
ok(IJk[J(-14)].uree === undefined, 'Infolabo : pas de colonne urée → pas d\'urée');
const IJd = G.kpiInfolaboJours_(G.veauxLaitTable_('Date de collecte,Litres,Urée (mg/dL)\n' + J(-14) + ',15000,22\n'), 1.03);
ok(IJd[J(-14)].uree === 220, 'Infolabo : urée en mg/dL convertie en mg/L');
infolabo.push(fichier(J(0) + ' – Infolabo lait et qualité – v1.csv', csvI));
e = G.kpiVeille_(false);
ok(!e.rien && e.etat.changes.some(c => /Infolabo/.test(c)), 'relevé : fichier Infolabo lu');
r = g.appel(K, 'kpi.serie', {id: 'l7_livre'});
ok(r.points.some(p => p[0] === J(-14) && proche(p[1], 15000 * 76 / 70, 0.5)), 'lait 7 % livré depuis le CSV Infolabo');
r = g.appel(K, 'kpi.tuiles', {});
ok(r.etat.infolabo && r.etat.infolabo.collectes === 2 && r.etat.infolaboDossier === true, 'état des sources : Infolabo (2 collectes)');

/* tableur unique du Claude de Kevin, partagé (hors du dossier), complété chaque jour : relu quand il change */
const fU = fichier("Infolabo – Lait livré et qualité – Ferme d'Arvorik", 'Date de collecte,Date du résultat,Litres,TB (g/L),TP (g/L),Cellules (milliers/mL)\n' + J(-20) + ',' + J(-18) + ',14800,43.26,35.02,205\n');
fU.getMimeType = () => 'text/csv';
infolaboUnique.push(fU);
e = G.kpiVeille_(false);
r = g.appel(K, 'kpi.serie', {id: 'livre_l'});
ok(!e.rien && r.points.some(p => p[0] === J(-20) && p[1] === 14800), 'tableur Infolabo unique (partagé, trouvé par son nom) : lu');
fU.texte += J(-18) + ',' + J(-16) + ',15100,42.23,35.02,215\n'; fU.maj = new Date(Date.now() + 5000);
e = G.kpiVeille_(false);
r = g.appel(K, 'kpi.serie', {id: 'livre_l'});
ok(r.points.some(p => p[0] === J(-18) && p[1] === 15100) && r.points.some(p => p[0] === J(-20)), 'tableur complété le lendemain : relu, nouvelle collecte ajoutée, anciennes gardées');

/* ---------- ration (ancienne mélangeuse) : MS ingérée, concentré total, efficacité ---------- */
const sR = G.SpreadsheetApp.getActive().insertSheet('Ration_100');
for (let i = 0; i < 4; i++) sR.appendRow(['titre']);
sR.appendRow(['Maïs silo 4', 0.40, 0, 0, 0, 0, 0, 15]); sR.appendRow(['Tourteau de soja 48', 0.88, 0, 0, 0, 0, 0, 3.6]); sR.appendRow(['Concentré robot', 0.88, 0, 0, 0, 0, 0, 5.2]);
const sH = G.SpreadsheetApp.getActive().insertSheet('Historique rations');
sH.appendRow(['Date', 'Heure distribution', 'Lot', 'Melangeuse', 'Ligne', 'Aliment ou etape', 'Prevu (kg)', 'Charge ou sorti (kg)', 'Ecart', 'Operateur', 'Animaux', 'Jours couverts']);
const fr = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
[-4, -3, -2].forEach(k => [['Maïs silo 4', '3 000'], ['Tourteau de soja 48', '500'], ['Minéral vache', '100'], ['Eau', '400']].forEach(x => sH.appendRow([fr(J(k)), '10:00', 'Vaches laitieres', '1', 'Aliment', x[0], '', x[1], '', 'Test', '200', '1'])));
sH.appendRow([fr(J(-2)), '10:00', 'Vaches laitieres', '1', 'TOTAL', 'Total charge', '', '4 000', '', 'Test', '200', '1']);
sH.appendRow([fr(J(-2)), '10:00', 'Premix genisses et taries', '1', 'Aliment', 'Foin', '', '900', '', 'Test', '100', '1']);
const RJ = G.kpiRationJours_();
ok(RJ[J(-2)] && proche(RJ[J(-2)]._mix_ms_vache, 1728 / 200) && proche(RJ[J(-2)]._mix_conc_vache, 3) && proche(RJ[J(-2)]._mix_ms_pct, 48) && RJ[J(-2)]._robot_def === 5.2,
  'ration : MS du mélange par vache (eau et autres lots ignorés), concentrés + minéraux, % MS du mélange');
e = G.kpiVeille_(true);
/* v0.5.6b : MS ingérée = mélange distribué sur 7 jours ÷ (vaches × 7) + robot × 0,88, pour un jour de distribution (3 distributions au moins) */
const TJ7 = JSON.parse(JSON.stringify(G.kpiLireTable_().jours)), dens = G.kpiDensite_();
const att = jour => { let msT = 0, concT = 0, nD = 0, vT = 0, nV = 0, rT = 0, nR = 0, lT = 0, nL = 0;
  for (let k = 0; k < 7; k++) { const w = TJ7[G.kpiDecale_(jour, -k)] && TJ7[G.kpiDecale_(jour, -k)].v; if (!w) continue;
    if (w._mix_ms_vache && w._mix_animaux) { msT += w._mix_ms_vache * w._mix_animaux; concT += w._mix_conc_vache * w._mix_animaux; nD++; }
    const vc = w.vaches || w._csv_vaches || w._mix_animaux; if (vc) { vT += vc; nV++; }
    const rb = w.conc_100 && w._csv_lait_kg && w._csv_vaches ? w.conc_100 / 100 * w._csv_lait_kg / w._csv_vaches : null; if (rb) { rT += rb; nR++; }
    const lk = w.lait_l && w.vaches ? w.lait_l * dens / w.vaches : null; if (lk) { lT += lk; nL++; } }
  if (nD < 3 || nV < 4) return null;
  const vaches = vT / nV, robot = nR ? rT / nR : (TJ7[jour].v._robot_def || 0), ms = msT / (vaches * 7) + robot * 0.88, conc = concT / (vaches * 7) + robot;
  return {ms, conc, eff: nL ? lT / nL / ms : null}; };
const A2 = att(J(-2));
r = g.appel(K, 'kpi.serie', {id: 'ms_vache'});
ok(A2 && r.points.length === 1 && r.points[0][0] === J(-2) && proche(r.points[0][1], A2.ms, 0.01), 'MS ingérée/vache : moyenne glissante 7 jours de distributions + robot (' + (r.points[0] ? r.points[0][1] : '?') + ')');
ok(A2 && A2.ms < 1728 / 200, 'moins de vaches-jours servies que de jours : la moyenne 7 jours tient compte des jours sans mélangeuse');
r = g.appel(K, 'kpi.serie', {id: 'conc_total_vache'});
ok(proche(r.points[0][1], A2.conc, 0.01), 'concentré total/vache = concentrés et minéraux du mélange (7 jours) + robot');
r = g.appel(K, 'kpi.serie', {id: 'efficacite'});
ok(A2.eff === null ? !r.points.length : proche(r.points[0][1], A2.eff, 0.01), 'efficacité = lait (kg)/vache ÷ MS ingérée');
/* v0.5.6b : objectifs (ration de base de la feuille) et détail jour par jour */
r = g.appel(K, 'kpi.tuiles', {});
const dMs = r.defs.find(d => d.id === 'ms_vache');
ok(dMs && dMs.detail && dMs.objectif > 0 && /ration de base/.test(dMs.objectifSource), 'objectif de MS ingérée : ration de base (' + (dMs && dMs.objectif) + ')');
const det = g.appel(K, 'kpi.detail', {id: 'ms_vache'});
ok(det.lignes.length === 14 && det.lignes.some(l => l[0] === J(-2).slice(8, 10) + '/' + J(-2).slice(5, 7) && l[4] === '200 vaches'), 'détail : mélange distribué jour par jour (14 jours)');

/* ---------- santé du mois (JSON du PC) et lait jeté ---------- */
donnees.push(fichier('kpi_pc.json', JSON.stringify({format: 'arvorik-kpi-1', source: 'horizon-pc', jours: [{date: J(-3), rumination: 555, ingestion: 250, cellules_robot: 90}],
  mois: [{mois: '2025-11', mammites: 3, mammites_pct: 2.1, vaches: 140}, {mois: J(-1).slice(0, 7), mammites: 4, mammites_pct: 2.5, vaches: 160, velages: 20, metrites: 2, metrites_pct: 10, 'mauvais champ!': 1}]})));
e = G.kpiVeille_(false);
ok(e.etat.changes.some(c => /santé du mois/.test(c)), 'santé du mois écrite dans « KPI – mois »');
r = g.appel(K, 'kpi.serie', {id: 'mammites_pct'});
ok(r.mois && r.points.length === 2 && r.points[1][1] === 2.5 && r.points[1][3] === 4, 'série mensuelle : taux et nombre de cas');
r = g.appel(K, 'kpi.serie', {id: 'lait_jete_l'});
ok(r.points.length >= 1 && r.points.every(p => p[1] > 0), 'lait jeté du mois = égout de la synthèse (' + r.points.map(p => p[0] + ':' + p[1]).join(' ') + ')');
G.kpiViderCache_();
r = g.appel(K, 'kpi.tuiles', {});
const dm = r.defs.find(d => d.id === 'mammites_pct');
ok(dm && dm.mode === 'mois' && dm.bloc === 'sante' && !dm.attente && r.mois[J(-1).slice(0, 7)].mammites === 4, 'tuiles : définitions et valeurs du mois');
ok(r.defs.find(d => d.id === 'cellules_robot') && r.jours[J(-3)].v.rumination === 555, 'jour : rumination et cellules des robots (JSON du PC)');

/* tout relire (éditeur) */
const msg = G.kpiToutRelire();
ok(/KPI relus/.test(msg), 'kpiToutRelire : ' + msg.slice(0, 80));

console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
