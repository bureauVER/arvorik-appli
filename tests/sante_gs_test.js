/* Tests node (sans Google) des parties serveur v0.5 : apps-script/Sante.gs et apps-script/Pharmacie.gs, avec Api.gs et les
   faux services de tests/faux_google.js. Données INVENTÉES (numéros 99xx, produits « démo »).
   Vérifie : lecture tolérante de l'export Horizon « Traitements saisis » (en-têtes, séparateurs, dates), fusion des exports
   qui se recouvrent, vérification du lendemain et message au valideur, contrôles « mieux / pareil / pire » (pire = message),
   vaches à revoir, efficacité des protocoles et rechutes, rapport mensuel (onglet + CSV, nouvelle version), décompte de la
   pharmacie (doses, unités, inventaire), stock, seuil, commande, alertes pour « Ma journée », droits.
   node tests/sante_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const F = require('./faux_google');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const egal = (a, b, m) => { assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m); n++; };   // objets venus du contexte vm : comparés en JSON

const g = F.creer();
g.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs']);
const G = g.G;
const p2 = x => String(x).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const J = k => { const d = new Date(); d.setDate(d.getDate() + k); return iso(d); };
const fr = s => s.split('-').reverse().join('/');

/* ---------- 1. lecture tolérante de l'export ---------- */
const brut = fs.readFileSync(path.join(__dirname, 'donnees', 'horizon_traitements_saisis_FAUX.csv'), 'utf8').replace(/JJ-(\d)/g, (_, k) => fr(J(-Number(k))));
let r = G.santeLireTraitementsCsv_(brut, 'a.csv');
egal(Object.keys(r.colonnes).sort(), ['date', 'delai', 'dose', 'maladie', 'produit', 'vache'], 'export : 6 colonnes trouvées');
ok(r.colonnes.vache === 'N° vache' && r.colonnes.delai === "Délai d'attente lait", 'n° vache (pas « Nom vache »), délai lait (pas « Délai viande »)');
ok(r.lignes.length === 5 && r.lignes[0].date === J(-2) && r.lignes[0].animal === '9901' && r.lignes[2].dose === '20 ml', '5 lignes, date et n° lus');
const B = '"Date du traitement","Numéro de travail","Diagnostic","Médicament","Quantité","Délai lait (jours)"\n"' + J(-1) + ' 08:15","FR 35 1234 9902","Pneumonie, aiguë","Pneumovac","20,5 mL","4"\n';
r = G.santeLireTraitementsCsv_(B);
ok(r.lignes.length === 1 && r.lignes[0].heure === '08:15' && r.lignes[0].maladie === 'Pneumonie, aiguë' && r.lignes[0].produit === 'Pneumovac', 'CSV virgules, guillemets, date AAAA-MM-JJ hh:mm');
ok(G.santeMemeAnimal_(r.lignes[0].animal, '9902'), 'numéro national → 4 derniers chiffres');
const C = 'Traitements saisis\tdu ' + fr(J(-7)) + '\n\nDate traitement\tAnimal\tNom vache\tMotif\tSpécialité\tPosologie\tFin d\'attente lait\n' + fr(J(-1)).slice(0, 6) + J(-1).slice(2, 4) + '\t9905\tDEMO\tMétrite\tProduit Z (démo)\t1 flacon\t' + fr(J(4)) + '\nTotal\t\t\t\t\t\t\n';
r = G.santeLireTraitementsCsv_(C);
ok(r.lignes.length === 1 && r.lignes[0].date === J(-1) && r.colonnes.maladie === 'Motif' && r.colonnes.dose === 'Posologie' && r.colonnes.delai === "Fin d'attente lait", 'tabulations, titre avant l\'en-tête, année sur 2 chiffres, ligne Total ignorée');
r = G.santeLireTraitementsCsv_('Vache;Lait du jour\n9901;32\n');
ok(r.erreur && r.lignes.length === 0, 'fichier qui n\'est pas l\'export : erreur claire, aucune ligne');

/* format exact de l'export réel (06/12/2026) : virgules, BOM, « Date d'application », « Catégorie de produit », « Unité » à part,
   « Application faite (x) » (vide = planifiée, pas faite), délais = dates de fin. Fichier FAUX (données inventées). */
const reel = fs.readFileSync(path.join(__dirname, 'donnees', 'horizon_traitements_saisis_FORMAT_REEL_FAUX.csv'), 'utf8')
  .replace(/JJ([+-])(\d+)/g, (_, sg, k) => J(sg === '-' ? -Number(k) : Number(k)));
r = G.santeLireTraitementsCsv_(reel, 'reel.csv');
ok(r.colonnes.date === "Date d'application" && r.colonnes.produit === 'Produit' && r.colonnes.unite === 'Unité' && r.colonnes.faite === 'Application faite (x)', 'format réel : date d\'application, produit (pas « Catégorie de produit »), unité, application faite');
ok(r.colonnes.delai === "Délai d'attente lait (fin de séparation du lait)" && r.colonnes.vache === 'N° vache' && r.colonnes.maladie === 'Maladie', 'format réel : délai lait (pas viande), n° vache, maladie');
ok(r.lignes.length === 5 && r.planifiees === 1, 'format réel : 5 applications faites, 1 planifiée ignorée');
ok(r.lignes[0].dose === '1 Injection/Tube' && r.lignes[2].dose === '20 cc' && r.lignes[4].dose === '2 Pilules', 'dose « 1.00 » + unité « Injection/Tube », « 20.00 cc »');
ok(r.lignes[0].delai_lait === "jusqu'au " + fr(J(3)) && r.lignes[3].delai_lait === '', 'délai lait = date de fin (souvent vide)');
ok(G.pharmaQuantite_('20 cc', {unite: 'flacon', contenance: 100, unite_contenance: 'ml'}) === 0.2 && G.pharmaQuantite_('1 Injection/Tube', {unite: 'injecteur'}) === 1 && G.pharmaQuantite_('2 Pilules', {unite: 'bolus'}) === 2, 'unités Horizon : cc = ml, Injection/Tube, Pilules');

/* ---------- 2. fusion des exports qui se recouvrent ---------- */
const L1 = G.santeLireTraitementsCsv_(brut).lignes, L2 = G.santeLireTraitementsCsv_(brut.split('\r\n').slice(0, 2).join('\r\n') + '\r\n').lignes;
const fus = G.santeFusionnerExports_([L1, L2]);
ok(fus.length === 5, 'même ligne dans deux exports = une seule ; deux injections identiques le même jour = deux lignes');
ok(fus[0].ref !== fus[1].ref && /#2$/.test(fus[1].ref), 'réf avec n° d\'ordre');

/* ---------- 3. vérification du lendemain ---------- */
const soins = [
  {id: 'S1', date: J(-2), animal: '9901', produit_donne: 'Mamivet', saisi_horizon: 'oui'},
  {id: 'S2', date: J(-1), animal: '9906', produit_donne: 'Pneumovac', saisi_horizon: 'oui'},
  {id: 'S3', date: J(0), animal: '9907', produit_donne: 'Pneumovac'},
  {id: 'S4', date: J(-1), animal: '9908', produit_donne: ''}
];
let v = G.santeVerifier_(soins, fus, J(0), J(-1));
ok(v.vus.length === 1 && v.vus[0].soin.id === 'S1', 'soin trouvé (produit « Mamivet » = « MAMIVET FORTE »)');
ok(v.manquent.length === 1 && v.manquent[0].soin.id === 'S2', 'soin d\'hier absent de l\'export du jour : manque');
ok(!v.attente.length, 'soin du jour : pas encore vérifié ; soin sans médicament : rien à vérifier');
v = G.santeVerifier_(soins, fus, J(0), J(-2));
ok(!v.manquent.length && v.attente.length === 1, 'export pas à jour : on attend, pas de fausse alerte');

/* ---------- 4. bout à bout par l'API (faux Google) ---------- */
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Matteo', role: 'salarie'}, {prenom: 'Elise', role: 'salarie'}]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');   // socle v0.5 : semaine de test coupée ici (testée dans journee_gs_test.js)
g.props.API_CLES = JSON.stringify({K: {prenom: 'Kevin', role: 'kevin'}, X: {prenom: 'Xavier', role: 'salarie'}, M: {prenom: 'Matteo', role: 'salarie'}, E: {prenom: 'Elise', role: 'salarie'}});
const fichiersHz = [];
const dossierHz = {nom: 'Horizon – Traitements saisis', getId: () => 'D_HZ', getFiles: () => { const l = fichiersHz.slice(); return {hasNext: () => l.length > 0, next: () => l.shift()}; }};
const fauxCsv = (nom, texte) => ({getName: () => nom, getId: () => 'id_' + nom, getMimeType: () => 'text/csv', getLastUpdated: () => new Date(),
  getBlob: () => { const b = Buffer.from(texte, 'utf8'); return {getBytes: () => [...b].map(x => x > 127 ? x - 256 : x), getDataAsString: () => texte}; }});
const ancienFolders = G.DriveApp.getFoldersByName;
G.DriveApp.getFoldersByName = nom => nom === 'Horizon – Traitements saisis' ? {hasNext: (() => { let u = true; return () => { const x = u; return x; }; })(), next: () => dossierHz} : ancienFolders(nom);
G.DriveApp.getFolderById = id => { if (id === 'D_HZ') return dossierHz; const d = Object.values(g.drive.dossiers).find(x => x.getId() === id); if (d) return d; throw new Error('dossier inconnu'); };
const appel = (cle, action, d) => { const x = g.appel(cle, action, d); return x; };
const ecr = (cle, action, d) => appel(cle, action, Object.assign({_ecriture: true, _id: Math.random().toString(36).slice(2)}, d));

let x = ecr('M', 'sante.soin', {id: 'T1', date: J(-1), animal: '9902', probleme: 'SG10', probleme_nom: 'Respire mal', fiche: 'TS15', fiche_titre: 'Pneumonie (démo)', etapes: '1',
  produits_proposes: ['Pneumovac'], produit_donne: 'Pneumovac', dose: '20 ml', controles: [{j: 1, date: J(0)}, {j: 3, date: J(2)}]});
ok(x.ok && x.controles.length === 2 && x.saisi_horizon === 'non', 'soin noté par Matteo, 2 contrôles prévus');
x = ecr('M', 'sante.soin', {id: 'T1', saisi_horizon: true});
ok(x.ok && x.saisi_horizon === 'oui', '« C\'est saisi dans Horizon » : mis à jour sur la même ligne');
ok(g.feuilles.Sante_soins.d.length === 2, 'une seule ligne pour le soin');
x = ecr('E', 'sante.soin', {id: 'T1', produit_donne: 'autre'});
ok(!x.ok && /Matteo/.test(x.erreur), 'un autre salarié ne change pas le soin de Matteo');
ecr('M', 'sante.soin', {id: 'T2', date: J(-1), animal: '9909', probleme: 'SG08', probleme_nom: 'Mammite', fiche: 'TS01', fiche_titre: 'Mammite clinique', etapes: '1',
  produit_donne: 'Mamivet', dose: '1 injecteur', controles: [{j: 1, date: J(0)}], saisi_horizon: true});
ecr('M', 'sante.soin', {id: 'T3', date: J(-2), animal: '9901', probleme: 'SG08', probleme_nom: 'Mammite', fiche: 'TS01', fiche_titre: 'Mammite clinique', etapes: '1',
  produit_donne: 'Mamivet', dose: '1 injecteur', controles: [{j: 1, date: J(-1)}, {j: 3, date: J(1)}], saisi_horizon: true});
fichiersHz.push(fauxCsv(J(0) + ' – Traitements saisis (Horizon) – v1.csv', 'vieux,fichier\n'), fauxCsv(J(0) + ' – Traitements saisis (Horizon) – v2.csv', reel), fauxCsv(J(-1) + ' – Traitements saisis (Horizon) – v1.csv', reel.split('\r\n').slice(0, 3).join('\r\n') + '\r\n'));
const msgAvant = g.feuilles.Messages ? g.feuilles.Messages.d.length : 1;   // 1 = la ligne d'en-tête créée avec l'onglet
x = G.santeHorizonQuotidien();
ok(x.import.nouvelles === 5 && x.import.lues === 5 && x.import.fichiers.length === 2, 'import (format réel) : v2 du jour seulement (pas la v1), exports qui se recouvrent → 5 lignes uniques');
ok(x.verification.vus === 2 && x.verification.manquent.join() === '9909', 'T1 et T3 vus dans Horizon ; T2 (9909) manque');
const msgs = g.feuilles.Messages.d.slice(msgAvant);
ok(msgs.length === 1 && msgs[0][3] === 'Xavier' && /9909/.test(msgs[0][4]) && /Horizon/.test(msgs[0][4]), 'un seul message groupé à Xavier pour le soin manquant');
x = G.santeHorizonQuotidien();
ok(x.import.nouvelles === 0 && g.feuilles.Messages.d.length === msgAvant + 1, 'relancer : rien de nouveau, pas de 2e message');

/* contrôles : à revoir, mieux / pire */
x = appel('E', 'sante.a_revoir', {});
ok(x.ok && x.dus.length === 3 && x.dus[0].soin.animal === '9901' && x.dus[0].retard === 1, 'à revoir : 3 contrôles dus, le plus en retard d\'abord');
ok(!x.valideur && appel('X', 'sante.a_revoir', {}).valideur, 'Xavier est valideur (réglage par défaut), Elise non');
x = ecr('E', 'sante.controle', {soin: 'T3', j: 1, etat: 'mieux', photo: {base64: Buffer.from('jpeg').toString('base64'), type: 'image/jpeg'}, proposer: 'mamelle_saine'});
ok(x.ok && x.statut === 'en cours' && !x.message.length, 'mieux au J1 (pas le dernier) : en cours, pas de message');
ok(g.feuilles.Sante_photos.d.length === 2 && g.feuilles.Sante_propositions.d.length === 2, 'photo du contrôle rangée + proposée pour la galerie');
x = ecr('E', 'sante.controle', {soin: 'T1', j: 1, etat: 'pire', remarque: 'respire plus vite'});
ok(x.ok && x.statut === 'pire' && x.message.join() === 'Xavier', 'PIRE : message à Xavier');
ok(/PIRE au contrôle J1/.test(g.feuilles.Messages.d.slice(-1)[0][4]), 'texte du message « PIRE »');
x = ecr('E', 'sante.controle', {soin: 'T2', j: 1, etat: 'bof'});
ok(!x.ok, 'état inconnu refusé');

/* alertes pour « Ma journée » */
let al = appel('X', 'sante.alertes', {}).alertes;
ok(al[0].niveau === 'rouge' && al.some(a => a.niveau === 'rouge' && /9902/.test(a.titre) && /PIRE/.test(a.titre) && a.messageEnvoye), 'Xavier : PIRE en rouge (message déjà envoyé)');
ok(al.some(a => a.niveau === 'rouge' && /9909/.test(a.titre) && /Horizon/.test(a.titre)), 'Xavier : soin pas trouvé dans Horizon (rouge : lait pas séparé)');
let ar = G.sante_aRevoir_({prenom: 'Xavier', role: 'salarie'});
ok(ar.length === 3 && ar.every(x => x.animal && x.type && x.motif && x.niveau && x.quand !== undefined && 'fiche' in x) && !JSON.stringify(ar).match(/dose|€|prix|injecteur/i), 'sante_aRevoir_ (assistant) : animal, type, motif, niveau, quand, fiche ; ni dose ni prix');
ok(ar[0].niveau === 'rouge' && ar.some(x => x.type === 'contrôle') && ar.some(x => x.type === 'horizon') && ar.some(x => x.type === 'soin en cours'), 'sante_aRevoir_ : contrôles, soin en cours, Horizon, rouge en tête');
ar = G.sante_aRevoir_({prenom: 'Elise', role: 'salarie'});
ok(ar.length === 1 && ar[0].type === 'contrôle' && ar[0].animal === '9909', 'sante_aRevoir_ d\'un salarié : ses contrôles, pas les soins des autres');
ok(appel('E', 'sante.a_revoir', {}).liste.length === 1, 'sante.a_revoir renvoie aussi « liste »');
ok(al.some(a => /photo/.test(a.titre) && a.lien === 'sante?onglet=valider'), 'Xavier : photos proposées à valider');
al = appel('E', 'sante.alertes', {}).alertes;
ok(al.length === 1 && al[0].niveau === 'jaune' && /9909 à revoir/.test(al[0].titre), 'Elise : seulement le contrôle du jour à faire');
al.concat(appel('X', 'sante.alertes', {}).alertes).forEach(a => ok(a.id && a.module === 'sante' && ['rouge', 'orange', 'jaune', 'bleu', 'vert'].includes(a.niveau) && a.titre && /^sante\?/.test(a.lien), 'forme d\'une alerte : ' + a.id));
x = ecr('X', 'sante.decision', {soin: 'T1', texte: 'Vétérinaire appelé', statut: 'vétérinaire'});
ok(x.ok && !appel('X', 'sante.alertes', {}).alertes.some(a => /PIRE/.test(a.titre)), 'décision de Xavier : l\'alerte PIRE disparaît');
ok(!ecr('E', 'sante.decision', {soin: 'T1', texte: 'x'}).ok, 'un salarié ne décide pas');

/* propositions de photos : Xavier valide → onglet Images */
let pr = appel('X', 'sante.propositions', {});
ok(pr.ok && pr.propositions.length === 1 && pr.propositions[0].pret && pr.propositions[0].url, 'propositions listées pour Xavier (photo prête)');
ok(!appel('M', 'sante.propositions', {}).ok, 'propositions : pas pour un salarié');
x = ecr('X', 'sante.proposition_decider', {id: pr.propositions[0].id, decision: 'valider', categorie: 'mamelle_saine', titre: 'Mamelle et lait normaux'});
const img = g.feuilles.Images.d.slice(-1)[0];
ok(x.ok && img[1] === 'mamelle_saine' && /validée par Xavier/.test(img[4]) && img[5] === 'oui', 'photo validée → nouvelle image de la galerie (source : ferme, validée par Xavier)');
ok(!ecr('X', 'sante.proposition_decider', {id: pr.propositions[0].id, decision: 'refuser'}).ok, 'déjà décidée');

/* photos d'une vache dans le temps */
x = appel('M', 'sante.photos_animal', {numero: '9901'});
ok(x.ok && x.photos.length === 1 && x.photos[0].etape === 'CONTROLE_J1' && x.photos[0].url && !x.photos[0].id, 'galerie de la vache 9901 (miniature, pas d\'id Drive pour un salarié)');

/* ---------- 5. efficacité des protocoles, rechutes, rapport ---------- */
const S = [
  {id: 'a', date: '2026-11-02', animal: '9901', fiche: 'TS01', fiche_titre: 'Mammite clinique', etapes: '1', produit_donne: 'Produit A (démo)'},
  {id: 'b', date: '2026-11-20', animal: '9901', fiche: 'TS01', fiche_titre: 'Mammite clinique', etapes: '1', produit_donne: 'Produit A (démo)'},
  {id: 'c', date: '2026-11-05', animal: '9902', fiche: 'TS01', fiche_titre: 'Mammite clinique', etapes: '2', produit_donne: 'Produit B (démo)'},
  {id: 'd', date: '2026-11-10', animal: '9903', fiche: '', probleme: 'SG05', probleme_nom: 'Boite'},
  {id: 'e', date: '2026-12-01', animal: '9902', fiche: 'TS01', fiche_titre: 'Mammite clinique', etapes: '2', produit_donne: 'Produit B (démo)'}
];
const Cc = [{soin: 'a', j: 1, etat: 'mieux'}, {soin: 'a', j: 3, etat: 'mieux'}, {soin: 'b', j: 1, etat: 'pareil'}, {soin: 'b', j: 3, etat: 'pire'}, {soin: 'c', j: 3, etat: 'mieux'}, {soin: 'c', j: 1, etat: 'pire'}];
const eff = G.santeEfficacite_(S, Cc, {du: '2026-11-01', au: '2026-11-30', rechute_jours: 30});
const ts01 = eff.lignes.find(l => l.protocole === 'TS01' && !l.detail);
ok(eff.cas === 4 && ts01.cas === 3 && ts01.controles === 3 && ts01.mieux === 1 && ts01.pct === 33 && ts01.pareil === 1 && ts01.pire === 2, 'TS01 : 3 cas, mieux au 1er contrôle 1/3 (contrôle J1 avant J3)');
ok(ts01.rechutes === 2, 'rechutes : 9901 (a → b, 18 j) et 9902 (c → e, 26 j, même si e est en décembre)');
ok(eff.lignes.find(l => l.protocole === 'Sans fiche · SG05').sans_controle === 1, 'problème sans fiche TS : ligne à part, sans contrôle');
ok(eff.lignes.filter(l => l.protocole === 'TS01' && l.detail).length === 2, 'détail par étape et produit');
ok(G.santeEfficacite_(S, Cc, {du: '2026-11-01', au: '2026-11-30', rechute_jours: 15}).lignes.find(l => l.protocole === 'TS01' && !l.detail).rechutes === 0, 'délai de rechute réglable');
const csv = G.santeRapportCsv_(eff, '2026-11', 1);
ok(/^﻿/.test(csv) && /à valider par le vétérinaire/.test(csv) && csv.split('\r\n').length === 4 + eff.lignes.length && !/€|prix|co[uû]t/i.test(csv), 'CSV pour le vétérinaire : BOM, règle de rechute à valider, aucun prix');
const mois = J(0).slice(0, 7);
x = ecr('X', 'sante.rapport', {mois});
ok(x.ok && x.rapport_version === 1 && /Rapport santé pour le vétérinaire – v1\.csv$/.test(x.fichier) && g.feuilles.Sante_rapport_mensuel.d.length > 1, 'rapport du mois : onglet + fichier v1');
x = ecr('X', 'sante.rapport', {mois});
ok(x.ok && x.rapport_version === 2 && /v2\.csv$/.test(x.fichier), 'nouvelle version plutôt qu\'écraser');
ok(!ecr('M', 'sante.rapport', {mois}).ok && !appel('M', 'sante.efficacite', {mois}).ok, 'efficacité et rapport : pas pour un salarié');
ok(appel('K', 'sante.efficacite', {mois}).ok, 'Kevin voit l\'efficacité');
egal(G.santeMoisBornes_('2026-02'), {du: '2026-02-01', au: '2026-02-28'}, 'bornes du mois');

/* ---------- 6. pharmacie : doses et unités ---------- */
const P = (o) => Object.assign({id: 'PH001', nom: 'X', unite: 'flacon', contenance: 100, unite_contenance: 'ml', seuil: 1}, o);
egal(G.pharmaDose_('2 x 10 mL'), {n: 20, unite: 'ml'}, 'dose « 2 x 10 mL »');
ok(G.pharmaDose_('10 ml/100 kg').erreur === 'dose par poids', 'dose par poids : illisible (pas de décompte inventé)');
ok(G.pharmaQuantite_('20 ml', P()) === 0.2, '20 ml d\'un flacon de 100 ml = 0,2 flacon');
ok(G.pharmaQuantite_('20,5 ml', P({unite: 'ml'})) === 20.5, 'stock en ml');
ok(G.pharmaQuantite_('1 injecteur', P({unite: 'injecteur', contenance: '', unite_contenance: ''})) === 1, '1 injecteur');
ok(G.pharmaQuantite_('2 tubes', P({unite: 'boîte', contenance: 20, unite_contenance: 'tube'})) === 0.1, '2 tubes d\'une boîte de 20');
ok(G.pharmaQuantite_('2 bolus', P({unite: 'bolus'})) === 2, '2 bolus');
ok(G.pharmaQuantite_('1 tube', P({unite: 'ml', contenance: ''})) === null, 'tube pour un produit en ml : à vérifier');
ok(G.pharmaQuantite_('', P()) === null, 'dose vide : à vérifier');
const produits = [{id: 'PH001', nom: 'Mamivet', unite: 'injecteur', seuil: 4, vise: 12, alias: 'MAMIVET FORTE'}, {id: 'PH002', nom: 'Pneumovac', unite: 'flacon', contenance: 100, unite_contenance: 'ml', seuil: 1},
  {id: 'PH003', nom: 'Calcibol', unite: 'bolus', seuil: 4}];
ok(G.pharmaTrouverProduit_('MAMIVET FORTE', produits).id === 'PH001' && G.pharmaTrouverProduit_('pneumovac 100ml', produits).id === 'PH002' && !G.pharmaTrouverProduit_('Pneu', produits), 'produit retrouvé (alias, début du nom), pas sur 4 lettres');
const lignesHz = G.santeFusionnerExports_([G.santeLireTraitementsCsv_(brut).lignes]);
let dc = G.pharmaDecompte_(lignesHz, produits, {}, {PH002: J(-1)}, J(-10));
ok(dc.sorties.length === 3 && dc.sorties.filter(s => s.id === 'PH001').length === 2 && dc.sorties.find(s => s.id === 'PH003').quantite === 2, 'décompte : 2 injecteurs, 2 bolus');
ok(!dc.sorties.some(s => s.id === 'PH002'), 'traitement du jour de l\'inventaire : déjà dans le comptage');
ok(dc.inconnus.length === 1 && /pas dans la pharmacie/.test(dc.inconnus[0].raison), 'produit inconnu : à vérifier, pas compté');
ok(G.pharmaDecompte_(lignesHz, produits, Object.fromEntries(dc.sorties.map(s => [s.ref, true])), {}, J(-10)).sorties.length === 1, 'déjà compté : pas recompté (il reste Pneumovac)');
const mv = [{quand: '2026-12-01 08:00:00', date: '2026-12-01', id: 'PH001', type: 'inventaire', quantite: 6}, {quand: '2026-12-02 10:00:00', date: '2026-12-02', id: 'PH001', type: 'sortie', quantite: 2},
  {quand: '2026-12-01 07:00:00', date: '2026-12-01', id: 'PH001', type: 'sortie', quantite: 1}, {quand: '2026-12-03 09:00:00', date: '2026-12-03', id: 'PH001', type: 'entrée', quantite: 12},
  {quand: '2026-12-01 09:00:00', date: '2026-12-01', id: 'PH003', type: 'inventaire', quantite: 3}];
const et = G.pharmaStock_(produits, mv);
ok(et[0].stock === 16 && et[0].statut === 'ok', 'stock = inventaire 6 − 2 (après) + 12 reçus ; la sortie du jour de l\'inventaire n\'est pas retirée');
ok(et[1].statut === 'inconnu' && et[1].stock === null, 'jamais compté : inconnu');
ok(et[2].statut === 'sous_seuil', '3 bolus pour un seuil de 4 : sous le seuil');
const cmd = G.pharmaCommande_([{id: 'A', nom: 'A', stock: 0, seuil: 2, vise: 0, unite: 'flacon', statut: 'rupture'}, {id: 'B', nom: 'B', stock: 3, seuil: 4, vise: 10, unite: 'bolus', statut: 'sous_seuil'}, {id: 'C', nom: 'C', stock: 1, seuil: 2, vise: 0, unite: 'x', statut: 'sous_seuil'}], {C: '2026-12-01'});
egal(cmd.map(c => [c.id, c.quantite]), [['A', 4], ['B', 7]], 'commande préparée : rupture d\'abord, stock visé sinon 2 × seuil, rien si déjà commandé');

/* ---------- 7. pharmacie par l'API ---------- */
ok(!ecr('M', 'pharmacie.produit', {nom: 'Mamivet'}).ok, 'un salarié ne crée pas de produit');
ok(!ecr('X', 'pharmacie.produit', {nom: 'Mamivet', unite: 'injecteur', remarque: 'prix 3 €'}).ok, 'aucun prix côté ferme');
ecr('X', 'pharmacie.produit', {nom: 'Mamivet', unite: 'injecteur', seuil: 4, vise: 12, alias: 'MAMIVET FORTE'});
ecr('X', 'pharmacie.produit', {nom: 'Pneumovac', unite: 'flacon', contenance: 100, unite_contenance: 'ml', seuil: 1});
ecr('X', 'pharmacie.produit', {nom: 'Calcibol', unite: 'bolus', seuil: 4, vise: 10});
x = appel('X', 'pharmacie.decompter', {});
ok(x.ok && /premier inventaire/.test(x.decompte.attente), 'pas de décompte avant le premier inventaire');
ok(!ecr('X', 'pharmacie.inventaire', {comptes: [{id: 'PH001', quantite: 5}]}).ok, 'inventaire : photo de l\'armoire ou raison obligatoire');
g.props.SANTE_PHOTOS_DOSSIER = '';
x = ecr('X', 'pharmacie.inventaire', {photo: {base64: Buffer.from('armoire').toString('base64'), type: 'image/jpeg'}, comptes: [{id: 'PH001', quantite: 5}, {id: 'PH002', quantite: 2}, {id: 'PH003', quantite: 6}]});
ok(x.ok && x.photo, 'inventaire avec photo');
/* l'inventaire est daté d'aujourd'hui : les lignes Horizon d'avant sont déjà dans le comptage ; on ajoute une ligne de demain (saisie après) */
g.feuilles.Mouvements_test = null;
const sh = g.feuilles.Pharmacie_mouvements; sh.d.slice(1).forEach(l => { l[1] = "'" + J(-3); });   // inventaire fait il y a 3 jours
x = appel('X', 'pharmacie.decompter', {});
ok(x.ok && x.decompte.sorties === 4 && x.decompte.inconnus === 1, 'décompte après l\'inventaire : 4 sorties (2 Mamivet, 1 Pneumovac, 1 Calcibol), 1 inconnue');
x = appel('X', 'pharmacie.etat', {});
const st = Object.fromEntries(x.produits.map(p => [p.nom, p]));
ok(st.Mamivet.stock === 3 && st.Mamivet.statut === 'sous_seuil' && st.Pneumovac.stock === 1.8 && st.Calcibol.stock === 4 && st.Calcibol.statut === 'sous_seuil', 'stock : 5 − 2 injecteurs = 3 (sous le seuil), 2 − 0,2 flacon, 6 − 2 bolus');
ok(x.commande.length === 2 && x.inconnus.length === 1 && x.inventaire_mois === true, 'liste de commande préparée, ligne inconnue montrée au valideur, inventaire du mois fait');
ok(appel('X', 'pharmacie.decompter', {}).decompte.sorties === 0, 'décompte relancé : rien de compté deux fois');
const salarie = appel('M', 'pharmacie.etat', {});
ok(salarie.ok && !salarie.commande && !salarie.inconnus && salarie.produits.length === 3, 'salarié : stock seulement');
al = appel('X', 'pharmacie.alertes', {}).alertes;
ok(al.filter(a => a.niveau === 'orange').length === 2 && al.some(a => a.id === 'pharma_inconnus') && !al.some(a => a.id === 'pharma_inventaire'), 'alertes pharmacie : 2 sous le seuil (orange), 1 traitement à vérifier');
ok(appel('M', 'pharmacie.alertes', {}).alertes.length === 0, 'pas d\'alerte pharmacie pour un salarié');
x = ecr('X', 'pharmacie.commander', {lignes: [{id: 'PH001', quantite: 9}]});
ok(x.ok && /Mamivet : 9 injecteur/.test(x.texte), 'commande notée, texte prêt pour la clinique (rien n\'est envoyé)');
al = appel('X', 'pharmacie.alertes', {}).alertes;
ok(al.find(a => a.id === 'pharma_seuil_PH001').niveau === 'bleu', 'produit commandé : bleu (en cours)');
ok(appel('X', 'pharmacie.etat', {}).commande.length === 1, 'plus dans la liste à commander');
const idc = appel('X', 'pharmacie.etat', {}).commandes[0].id;
ok(ecr('X', 'pharmacie.recu', {commande: idc}).ok && appel('X', 'pharmacie.etat', {}).produits.find(p => p.id === 'PH001').stock === 12, 'reçu : stock + 9');
x = appel('K', 'pharmacie.consommation', {du: J(-30), au: J(0)});
ok(x.ok && x.lignes.length === 3 && !JSON.stringify(x).match(/prix|€|co[uû]t/i), 'consommation par mois (quantités, pour la Partie Kevin), aucun prix');
ok(!appel('M', 'pharmacie.consommation', {}).ok, 'consommation : pas pour un salarié');
/* v0.5.6e : inventaire en photos : médicament pas dans la liste ajouté, retrouvé par un nom Horizon, contenance apprise */
ecr('X', 'pharmacie.produit', {nom: 'Excenel', unite: 'flacon', seuil: 1});
x = ecr('X', 'pharmacie.inventaire', {raison: 'photos des médicaments (3)', comptes: [{nom: 'Tolfine', quantite: 2.5, contenance: 100, unite_contenance: 'ml', remarque: '3 flacons, dont 1 entamé à ½ de 100 ml (photo)'},
  {nom: 'mamivet forte', quantite: 7}, {nom: 'EXCENEL', quantite: 1.25, contenance: 50, unite_contenance: 'ml'}, {id: 'PH003', quantite: 5, contenance: 20}]});
ok(x.ok && x.crees.join() === 'Tolfine', 'inventaire en photos : Tolfine (pas dans la liste) ajouté');
x = appel('X', 'pharmacie.etat', {});
const st2 = Object.fromEntries(x.produits.map(p => [p.nom, p]));
ok(st2.Tolfine && st2.Tolfine.unite === 'flacon' && Number(st2.Tolfine.contenance) === 100 && st2.Tolfine.stock === 2.5, 'Tolfine : 2,5 flacons de 100 ml');
ok(st2.Mamivet.inventaire.quantite === 7, 'retrouvé par son nom dans Horizon (MAMIVET FORTE) : 7 injecteurs');
ok(Number(st2.Excenel.contenance) === 50 && st2.Excenel.unite_contenance === 'ml' && st2.Excenel.stock === 1.25, 'contenance lue gardée (le produit n\'en avait pas)');
ok(!st2.Calcibol.contenance && st2.Calcibol.stock === 5, 'bolus : pas de contenance ajoutée');
ok(g.feuilles.Pharmacie_mouvements.d.some(l => l[3] === 'Tolfine' && /entamé à ½/.test(l[10])), 'détail de la photo gardé en remarque');
x = ecr('M', 'pharmacie.signaler', {produit: 'Calcibol', texte: 'plus que 2'});
ok(x.ok && x.a.join() === 'Xavier', 'un salarié signale un produit presque vide : message à Xavier');

/* ---------- 7 bis. v0.5.5 : passages de 13 h / 17 h, contrôle court, « c'était nécessaire ? » ---------- */
x = ecr('X', 'sante.revisite', {animal: '9921', passage: '13h', raisons: ['lait −25 % depuis ce matin'], faits: ['température'], marche: 'oui', temperature: '38,9', mange: 'oui', resultat: 'ok', necessaire: 'non', pourquoi: 'elle allait bien, le robot avait juste raté une traite', dicte: true});
ok(x.enregistre, 'contrôle court enregistré');
const rv = g.feuilles['Sante_revisites'].d;
ok(rv[0].join('|').includes('Nécessaire de la revoir') && rv[1][5] === "'9921" && rv[1][9] === 38.9 && rv[1][12] === 'non' && /raté une traite/.test(rv[1][13]) && rv[1][14] === 'oui', 'onglet Sante_revisites : animal, T°, « non », pourquoi, dicté');
ok(!ecr('X', 'sante.revisite', {animal: '9921', necessaire: 'non'}).ok, '« non » sans pourquoi : refusé');
ok(!ecr('X', 'sante.revisite', {animal: '9921'}).ok, 'sans réponse à « nécessaire ? » : refusé');
ok(!ecr('X', 'sante.revisite', {animal: '9921', necessaire: 'oui', temperature: '45'}).ok, 'température impossible : refusée');
ok(G.santeRevoirApi_({heure: '13:05', raisons: ['lait < 70 % de sa normale', 'rumination −60 % sur 4 h'], a_faire: ['marche']}).raisons.length === 2 && G.santeRevoirApi_(null) === null, 'revoir : raisons passées, bornées');
/* liste de 13 h avec une vache à revoir → message aux salariés, une seule fois */
g.drive.fichiers.LISTE13 = {getDataAsString: () => JSON.stringify({genere_le: J(0) + 'T13:05:00', passage: '13h', vaches: [
  {numero: '9921', niveau_attention: 40, vue_matin: true, revoir: {heure: '13:05', raisons: ['lait −25 % depuis ce matin']}}, {numero: '9922', niveau_attention: 10}]})};
g.props.SANTE_LISTE_FICHIER = 'LISTE13'; delete g.cache.sante_v03;
const avantMsg = (g.feuilles['Messages'] || {d: []}).d.length;
let pv = G.santeRevoirPrevenir_({});
const msgs13 = g.feuilles["Messages"].d.slice(avantMsg);
ok(pv.prevenu && pv.vaches === 1 && msgs13.length === 1 && msgs13[0][3] === 'salarie' && /Passage santé de 13 h/.test(msgs13[0][4]) && /pas encore examinée va moins bien : 9921 \(lait −25 %/.test(msgs13[0][4]) && /diagnostic complet/.test(msgs13[0][4]),
  '13 h : message aux salariés (Xavier compris) : 9921 pas encore examinée, raison, diagnostic complet');
ok(G.santeRevoirPrevenir_(pv) === pv && g.feuilles['Messages'].d.length === avantMsg + 1, 'même liste : pas de second message');
let lj = G.santeApi_();
ok(lj.passage === '13h' && lj.vaches.find(v => v.numero === '9921').revoir.raisons[0] === 'lait −25 % depuis ce matin' && lj.vaches.find(v => v.numero === '9921').vueMatin === false && lj.vaches.find(v => v.numero === '9922').revoir === null,
  'liste santé : passage et revoir passés ; « vue le matin » = examinée dans l\'appli (personne ne l\'a examinée : non)');
/* un salarié l'examine (diagnostic guidé) → à la liste suivante, « vue le matin » et contrôle court */
ok(ecr('X', 'sante.passage', {id: 'PV9921', animal: '9921', signes: 'S1', signe_noms: 'mange moins', niveau: 'jaune'}).enregistre, 'diagnostic de la 9921 enregistré');
g.drive.fichiers.LISTE13 = {getDataAsString: () => JSON.stringify({genere_le: J(0) + 'T23:59:00', passage: '17h', vaches: [
  {numero: '9921', niveau_attention: 40, vue_matin: true, revoir: {heure: '17:05', raisons: ['rumination encore en baisse']}}]})};
delete g.cache.sante_v03;
lj = G.santeApi_();
ok(lj.vaches[0].vueMatin === true, 'examinée aujourd\'hui avant la liste : « vue le matin »');
pv = G.santeRevoirPrevenir_(pv);
const m17 = g.feuilles['Messages'].d.slice(-1)[0][4];
ok(pv.prevenu && /Passage santé de 17 h : une vache examinée ce matin va moins bien : 9921 \(rumination encore en baisse\), contrôle court/.test(m17), '17 h : message « examinée ce matin… contrôle court »');

/* ---------- 8. aucun prix ni identifiant dans le code serveur ---------- */
['apps-script/Sante.gs', 'apps-script/Pharmacie.gs'].forEach(f => {
  const t = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  ok(!/\b(?=[\w-]*\d)(?=[\w-]*[a-z])(?=[\w-]*[A-Z])[\w-]{25,}\b/.test(t), f + ' : aucun identifiant de fichier (lettres + chiffres, 25 caractères et plus)');
  ok(!/\d+[,.]\d{2}\s*€/.test(t), f + ' : aucun prix');
});
console.log('OK : ' + n + ' vérifications (Sante.gs v0.5, Pharmacie.gs).');
