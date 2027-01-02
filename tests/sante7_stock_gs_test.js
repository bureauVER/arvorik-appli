/* Santé v7, SERVEUR : le stock des médicaments (apps-script/Sante6Stock.gs, Pharmacie.gs) sur les faux services de
   tests/faux_google.js, avec le paquet FAUX format 2 (tests/donnees/sante7_paquet_FAUX.json). Aucune donnée réelle.
   Vérifie : STOCK (périmé, ouvert, introuvable, remis en service) ; produit sans contenance = « contenance à compter » puis
   baisse une seule fois ; même sortie rejouée 3 fois + ligne Horizon du même soin = une seule baisse ; dates (une ligne, un seul
   message à Xavier) ; listes réservées ; texte à formule gardé comme texte ; synchro (unité changée seulement si meme_unite,
   ligne retrouvée par base_id, produit à finir).
   node tests/sante7_stock_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const F = require('./faux_google');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const g = F.creer();
g.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs', 'apps-script/Sante6Noyau.gs', 'apps-script/Sante6.gs', 'apps-script/Sante6Stock.gs']);
const G = g.G;
const p2 = x => String(x).padStart(2, '0');
const jour = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const J = k => { const d = new Date(); d.setDate(d.getDate() + k); return jour(d); };
const plain = o => JSON.parse(JSON.stringify(o));
const appel = (cle, action, d) => g.appel(cle, action, d || {});
let nE = 0;
const ecr = (cle, action, d) => appel(cle, action, Object.assign({_ecriture: true, _id: 'w' + (++nE)}, d));
const reglage = (cle, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(cle) + ', ' + JSON.stringify(v) + ', "", "sante")');
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Matteo', role: 'salarie'}]);
reglage('acces.semaine_test', 'non');
reglage('sante.v6.ouvert_pour', 'tous');
g.props.API_CLES = JSON.stringify({K: {prenom: 'Kevin', role: 'kevin'}, X: {prenom: 'Xavier', role: 'salarie'}, M: {prenom: 'Matteo', role: 'salarie'}});

const paquet = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees', 'sante7_paquet_FAUX.json'), 'utf8'));
delete paquet._stock;
paquet.produits['P-902'].stock.meme_unite = true;
paquet.produits['P-903'].stock.meme_unite = false;
const getFileById0 = G.DriveApp.getFileById;
G.DriveApp.getFileById = id => id === 'PQ' ? {getBlob: () => ({getDataAsString: () => JSON.stringify(paquet)}), getLastUpdated: () => new Date(1000)} : getFileById0(id);
g.props.SANTE6_PAQUET_FICHIER = 'PQ';

/* la pharmacie d'avant la v7 : des lignes aux Id attendus par le paquet, certaines avec des mouvements */
g.executer('pharmaOnglet_(PHARMA_ONGLET_PRODUITS, PHARMA_ENTETES_PRODUITS); pharmaOnglet_(PHARMA_ONGLET_MOUV, PHARMA_ENTETES_MOUV)');
const ligneBase = (id, nom, unite, actif) => g.feuilles.Pharmacie_produits.appendRow([id, nom, unite, '', '', 0, '', '', actif || 'oui', '', '', '']);
ligneBase('PH901', 'Ancien nom A', 'flacon', 'non');      // à finir, désactivé : redevient actif
ligneBase('PH902', 'Ancien nom B', 'boite');               // mouvements + meme_unite : l'unité change
ligneBase('PH903', 'Ancien nom C', 'boite');               // mouvements sans meme_unite : unité gardée
ligneBase('PH908', 'Produit fictif H', 'sachet');          // sans contenance
const mouv0 = (id) => g.feuilles.Pharmacie_mouvements.appendRow([J(-20) + ' 08:00:00', "'" + J(-20), id, 'x', 'entrée', 1, 'boite', '', 'essai', 'Xavier', '', '', '', '', '']);
mouv0('PH902'); mouv0('PH903');

const stock = (cle) => { const r = appel(cle || 'X', 'sante.v6_stock', {}); ok(r.ok, 'sante.v6_stock : ' + r.erreur); return r; };
const rows = () => plain(g.executer('pharmaProduits_()'));
const row = id6 => rows().filter(x => x.id6 === id6)[0];
const mouvements = () => plain(g.executer('pharmaMouvements_()'));

/* ---------- 1. synchro à la première lecture ---------- */
let r = stock();
ok(g.props.SANTE6_SYNCHRO_PAQUET === paquet.version, 'synchro notée pour cette version du paquet');
ok(row('P-901').id === 'PH901' && row('P-901').actif === true && row('P-901').a_finir === true && row('P-901').au_besoin === true, 'P-901 retrouvé par base_id, réactivé, à finir');
ok(row('P-901').contenance === 100 && row('P-901').seuil === 0 && !row('P-901').contenance_a_completer && !row('P-901').seuil_a_completer, 'à finir : jamais « à compléter », pas de seuil');
ok(row('P-902').id === 'PH902' && row('P-902').unite === 'flacon', 'meme_unite : unité changée malgré les mouvements');
ok(row('P-903').id === 'PH903' && row('P-903').unite === 'boite', 'sans meme_unite : unité gardée');
ok(/À finir/.test(appel('X', 'pharmacie.etat', {}).produits.filter(x => x.id === 'PH901')[0].note), 'note « à finir »');
ok(Object.keys(r.stock.produits).length === Object.keys(paquet.produits).length && r.stock.paquet === paquet.version, 'STOCK : tous les produits du paquet');
const e0 = r.stock.produits['P-905'];
ok(e0.stock === null && e0.perime_le === null && e0.stock_perime === 0 && e0.ouvert_le === null && e0.introuvable === null && e0.non_converti.length === 0, 'jamais compté : null, pas zéro');
ok(['base_id', 'nom', 'unite', 'contenance', 'unite_contenance', 'suppose_present'].every(k => k in e0), 'STOCK : tous les champs');
ok(stock('M').listes === null, 'salarié : pas de listes');
ok(Array.isArray(stock('K').listes.recompter), 'Kevin : listes');

/* ---------- 2. inventaire : périmés, ouvert ---------- */
const hier = {_cree: Date.now() - 2 * 864e5, _envoi: Date.now()};
let nI = 0;
const inventaire = (id, quantite, detail, extra) => { const x = ecr('X', 'pharmacie.inventaire', Object.assign({format: 2, inventaire: 'I' + (++nI), fini: true, comptes: [{id, nom: '', confirme: true, quantite, detail: detail || []}]}, extra)); ok(x.ok, 'inventaire ' + id + ' : ' + x.erreur); };
const id = p6 => row(p6).id;
inventaire(id('P-901'), 2, [{nb: 2, quantite: 2, perime_le: J(200)}], hier);
inventaire(id('P-902'), 3, [{nb: 1, quantite: 1, perime_le: J(-1)}, {nb: 2, quantite: 2, perime_le: J(100)}], hier);
inventaire(id('P-903'), 2, [{nb: 2, quantite: 2, perime_le: J(-3)}], hier);
inventaire(id('P-904'), 1.5, [{nb: 1.5, entame: 50, quantite: 1.5, ouvert_le: J(-10)}], hier);
inventaire(id('P-905'), 0.5, [{nb: 0.5, entame: 50, quantite: 0.5}], hier);
let S = stock().stock.produits;
ok(S['P-901'].stock === 2 && S['P-901'].perime_le === J(200) && S['P-901'].stock_perime === 0, 'périmés : rien');
ok(S['P-902'].stock === 3 && S['P-902'].stock_perime === 1 && S['P-902'].perime_le === J(100), 'un groupe devenu périmé : 1, la date des flacons encore bons');
ok(S['P-903'].stock_perime === 2 && S['P-903'].perime_le === J(-3), 'tout périmé');
ok(S['P-904'].ouvert_le === J(-10), 'ouvert : date notée à l\'inventaire');
ok(S['P-905'].ouvert_le === '2027-01-01', 'entamé sans date : réglage sante.v7.ouverts_depuis');
ok(S['P-901'].ouvert_le === null, 'rien d\'entamé : pas de date');

/* flacon en mL → fraction de flacon pour un « à finir » ; l'ouverture est calculée */
const sortie = (o) => plain(g.executer('pharmaSortieSoin_({prenom: "Matteo", role: "salarie"}, ' + JSON.stringify(Object.assign({date: J(0), animal: '9901', soin: 's1'}, o)) + ')'));
let s = sortie({ref: 'soin:s1:Z-01#1:1', produit_id: 'P-901', quantite: 20, unite: 'mL', a_finir: true});
ok(s.decompte === true && s.quantite === 0.2, '20 mL = 0,2 flacon');
S = stock().stock.produits;
ok(S['P-901'].stock === 1.8 && S['P-901'].ouvert_le === J(0), 'le flacon s\'ouvre à la première sortie');
sortie({ref: 'soin:s1:Z-01#1:2', produit_id: 'P-901', quantite: 80, unite: 'mL', a_finir: true});
S = stock().stock.produits;
ok(S['P-901'].stock === 1 && S['P-901'].ouvert_le === null, 'flacon fini : plus rien d\'ouvert');

/* ---------- 3. produit sans contenance ---------- */
inventaire(id('P-908'), 5, [], hier);
const avant = mouvements().length;
for (let i = 0; i < 3; i++) s = sortie({ref: 'soin:s2:Z-05#7:1', produit_id: 'P-908', quantite: 50, unite: 'mL', conditionnement: {unite: 'sachet'}, meme_unite: false, soin: 's2', animal: '9902'});
ok(mouvements().length === avant + 1, 'rejoué 3 fois : une seule ligne');
let l = mouvements().filter(m => m.ref === 'soin:s2:Z-05#7:1')[0];
ok(l.type === 'à vérifier' && l.quantite === 50 && l.unite === 'mL' && /^contenance à compter/.test(l.remarque), 'ligne « contenance à compter » avec la dose, aucun nombre de flacons inventé');
S = stock().stock.produits;
ok(S['P-908'].stock === 5 && S['P-908'].non_converti.length === 1 && S['P-908'].non_converti[0].quantite === 50 && S['P-908'].non_converti[0].unite === 'mL', 'STOCK : non converti');
const msgs = motif => g.feuilles.Messages ? g.feuilles.Messages.d.filter(m => m.some(c => motif.test(String(c)))).length : 0;
ok(msgs(/contenance à compter/) === 1, 'Xavier prévenu une fois');
sortie({ref: 'soin:s2:Z-05#7:2', produit_id: 'P-908', quantite: 50, unite: 'mL', soin: 's2', animal: '9902'});
ok(msgs(/contenance à compter/) === 1, 'deuxième sortie du même produit : pas de nouveau message');
ok(stock().listes.recompter.some(x => x.produit === 'P-908' && x.raisons.some(t => /100 mL sortis, contenance à compter/.test(t))), 'liste à recompter');

/* la ligne Horizon du même soin ne compte pas une 2e fois */
g.executer('santeOnglet_(SANTE_ONGLET_HORIZON, SANTE_ENTETES_HORIZON)');
g.feuilles.Horizon_traitements.appendRow(['hz1', "'" + J(0), '08:00', "'9902", 'x', 'Produit fictif H', '2 sachets', '', 'e.csv', new Date()]);
g.executer('pharmacieDecompter_(); sante6StockOublier_()');
ok(mouvements().filter(m => m.ref === 'hz1')[0].type === 'déjà compté (appli)', 'Horizon : déjà compté par l\'appli');
ok(stock().stock.produits['P-908'].stock === 5, 'stock inchangé');
/* la contenance est remplie : les deux sorties comptent, une fois */
let x = ecr('X', 'pharmacie.produit', {id: id('P-908'), nom: 'Produit fictif H', unite: 'sachet', contenance: 500, unite_contenance: 'mL'});
ok(x.ok, x.erreur);
S = stock().stock.produits;
ok(S['P-908'].stock === 4.8 && S['P-908'].non_converti.length === 0, 'contenance remplie : stock baissé une fois par sortie (5 - 0,2 = ' + S['P-908'].stock + ')');
g.executer('pharmacieDecompter_(); sante6StockOublier_()');
ok(stock().stock.produits['P-908'].stock === 4.8, 'relance du décompte : rien de plus');
ok(!appel('X', 'pharmacie.etat', {}).inconnus.some(i => /^soin:s2/.test(i.ref)), 'plus dans les traitements à vérifier');

/* Horizon passé AVANT la remontée de l'appli, dose inconvertible : « déjà compté (Horizon) », pas « à compter » */
g.feuilles.Horizon_traitements.appendRow(['hz2', "'" + J(0), '09:00', "'9903", 'x', 'Produit fictif H', '1 sachet', '', 'e.csv', new Date()]);
g.executer('pharmacieDecompter_(); sante6StockOublier_()');
const s3 = sortie({ref: 'soin:s3:Z-05#7:1', produit_id: 'P-908', quantite: 3, unite: 'seringue', soin: 's3', animal: '9903'});
ok(s3.deja_horizon === true && mouvements().filter(m => m.ref === 'soin:s3:Z-05#7:1')[0].type === 'déjà compté (Horizon)', 'ligne Horizon cherchée avant la conversion');

/* meme_unite : la fiche de la base n'a pas de contenance, le paquet la donne */
g.executer('(function () { var sh = SpreadsheetApp.getActive().getSheetByName("Pharmacie_produits"); var p = pharmaProduits_().filter(function (x) { return x.id6 === "P-906"; })[0]; sh.getRange(p._ligne, 4, 1, 2).setValues([["", ""]]); sh.getRange(p._ligne, 3).setValue("unité"); })()');
const s4 = sortie({ref: 'soin:s4:Z-04#1:1', produit_id: 'P-906', quantite: 10, unite: 'mL', meme_unite: true, conditionnement: {unite: 'flacon', contenance: 100, unite_contenance: 'mL'}, soin: 's4', animal: '9904'});
ok(s4.decompte === true && s4.quantite === 0.1 && s4.unite === 'unité', 'conversion par le paquet, écrite dans l\'unité de la base');

/* ---------- 4. dates, pas trouvé, ouverture, fini ---------- */
const date = (cle, o) => ecr(cle || 'M', 'sante.v6_date_produit', Object.assign({fait_le: new Date().toISOString()}, o));
const lignesDates = () => g.feuilles.Pharmacie_dates ? g.feuilles.Pharmacie_dates.d.slice(1) : [];
x = date('M', {id: 'd_1', produit: 'P-901', type: 'pas_trouve', date: ''});
ok(x.ok && x.enregistre && x.previens.join() === 'Xavier' && x.produit.introuvable && x.produit.introuvable.par === 'Matteo', 'pas trouvé : noté, Xavier prévenu : ' + JSON.stringify(x));
ok(msgs(/Produit fictif A|Ancien nom A/) === 1 && msgs(/pas trouvé dans l'armoire par Matteo\. À recompter\./) === 1, 'message à Xavier');
x = date('M', {id: 'd_1', produit: 'P-901', type: 'pas_trouve', date: ''});
ok(x.ok && x.deja === true && lignesDates().length === 1, 'même envoi deux fois : une seule ligne');
x = date('M', {id: 'd_2', produit: 'P-901', type: 'pas_trouve', date: ''});
ok(x.ok && x.previens.length === 0 && msgs(/pas trouvé dans l'armoire/) === 1, 'un seul message tant qu\'il n\'y a pas d\'inventaire');
ok(stock().listes.recompter[0].produit === 'P-901' && /Pas trouvé/.test(stock().listes.recompter[0].raisons[0]), 'les introuvables d\'abord');
inventaire(id('P-901'), 1, [{nb: 1, quantite: 1, perime_le: J(200)}]);
ok(stock().stock.produits['P-901'].introuvable === null, 'un recomptage le remet en service');
x = date('X', {id: 'd_3', produit: 'P-901', type: 'pas_trouve', date: ''});
ok(x.previens.length === 0, 'Xavier ne s\'écrit pas à lui-même');
ecr('X', 'pharmacie.entree', {id: id('P-901'), quantite: 1});
ok(stock().stock.produits['P-901'].introuvable === null, 'une réception le remet en service');

x = date('M', {id: 'd_4', produit: 'P-904', type: 'peremption', date: J(-2), remarque: '=1+1', animal: '9901'});
ok(x.ok && x.perime === true && x.produit.stock_perime === x.produit.stock && x.previens.join() === 'Xavier', 'péremption passée : tout le stock périmé, message');
const rem = lignesDates()[lignesDates().length - 1][7];
ok(String(rem).charAt(0) === "'" && /=1\+1/.test(rem), 'texte à formule gardé comme texte : ' + rem);
x = date('M', {id: 'd_5', produit: 'P-904', type: 'peremption', date: J(0)});
ok(x.ok && x.perime === false && x.produit.stock_perime === 0 && x.produit.perime_le === J(0), 'le jour même est encore bon');
ok(!date('M', {id: 'd_6', produit: 'P-904', type: 'peremption', date: '2012-01-01'}).ok, 'péremption hors 2015-2045 refusée');
ok(!date('M', {id: 'd_7', produit: 'P-904', type: 'peremption', date: '2027-02-31'}).ok, 'date qui n\'existe pas refusée');
ok(!date('M', {id: 'd_8', produit: 'P-904', type: 'ouverture', date: J(3)}).ok, 'ouverture dans le futur refusée');
ok(!date('M', {id: 'd_9', produit: 'P-999', type: 'fini', date: ''}).ok && !date('M', {id: 'd_10', produit: 'P-904', type: 'autre', date: ''}).ok, 'produit ou type inconnu refusé');
x = date('M', {id: 'd_11', produit: 'P-904', type: 'ouverture', date: J(-1)});
ok(x.ok && x.produit.ouvert_le === J(-1), 'ouverture notée');
x = date('M', {id: 'd_12', produit: 'P-904', type: 'fini', date: '', fait_le: new Date(Date.now() + 1000).toISOString()});
ok(x.ok && x.produit.ouvert_le === null, 'flacon fini');
x = date('M', {id: 'd_13', produit: 'P-905', type: 'illisible', date: ''});
ok(x.ok && stock().listes.recompter.some(p => p.produit === 'P-905' && p.raisons.some(t => /illisible/.test(t))), 'date illisible à recompter');

/* ---------- 5. à commander ---------- */
inventaire(id('P-902'), 0, []);
inventaire(id('P-901'), 0, []);
const L = stock().listes;
const c = L.commander.filter(p => p.produit === 'P-902')[0];
ok(c && c.stock === 0 && c.cartes.join() === 'Z-03,Z-05' && c.commandee_le === '', 'produit de la liste v6 à zéro : à commander, avec ses cartes : ' + JSON.stringify(L.commander));
ok(!L.commander.some(p => p.produit === 'P-901'), 'un produit à finir n\'est jamais à racheter');
ecr('X', 'pharmacie.commander', {lignes: [{id: id('P-902'), quantite: 2}]});
ok(stock().listes.commander.filter(p => p.produit === 'P-902')[0].commandee_le === J(0), 'commande en cours notée');
ok(L.recompter.every(p => p.raisons.length && p.nom), 'listes : noms et raisons');

console.log('sante7_stock_gs_test : ' + n + ' OK, 0 ECHEC');
