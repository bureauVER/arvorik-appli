/* Tests node (sans Google) de la pharmacie v0.6.0 (santé v6) : apps-script/Pharmacie.gs avec Api.gs, Sante.gs et les faux services.
   Données INVENTÉES (produits « FAUX », animaux 99xx). Vérifie :
   - unités (kg, seau, fût, UI, aérosol, dispositif, poche) et « cc » (jamais lu comme des mL pour un produit en kg) ;
   - synchronisation de la liste v6 (pharmaV6Synchroniser_) : gardés, retirés « remplacé par », au besoin, à compléter, rejouable,
     ligne corrigée à la main gardée, unité jamais changée quand le stock a une histoire, aucun mot de prix ;
   - « au besoin » : jamais épuisé en rouge ; produit retiré saisi dans Horizon : remplaçant affiché (ou « à confirmer par Kevin ») ;
   - pharmaSortieSoin_ : sortie rejouée = une seule, pas de double décompte avec l'export Horizon (dans les deux sens),
     quantité non convertible → « à vérifier », alerte sous le stock minimum pour sante.v6.alerte_stock_pour (défaut Xavier) ;
   - droits, aucun prix.
   Avec ARVORIK_V6_DIR=/home/claude/travail_v6 : les mêmes contrôles sur les vrais 48 gardés / 53 retirés (sautés sinon).
   node tests/pharmacie6_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const F = require('./faux_google');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const egal = (a, b, m) => { assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m); n++; };

const g = F.creer();
g.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs']);
const G = g.G;
const p2 = x => String(x).padStart(2, '0');
const J = k => { const d = new Date(); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const KEVIN = {prenom: 'Kevin', role: 'kevin'}, XAVIER = {prenom: 'Xavier', role: 'salarie'}, MATTEO = {prenom: 'Matteo', role: 'salarie'};

g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Matteo', role: 'salarie'}]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
g.props.API_CLES = JSON.stringify({K: KEVIN, X: XAVIER, M: MATTEO});
const appel = (cle, action, d) => g.appel(cle, action, d);
const ecr = (cle, action, d) => appel(cle, action, Object.assign({_ecriture: true, _id: Math.random().toString(36).slice(2)}, d));
const reglage = (cle, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(cle) + ', ' + JSON.stringify(v) + ', "", "sante")');
let lignesHz = [];
G.pharmaLignesHorizon_ = () => lignesHz;   // l'export Horizon (lignes déjà lues) : fourni par le test

/* ---------- 1. unités et « cc » ---------- */
const P = o => Object.assign({id: 'PH001', nom: 'X', unite: 'flacon', contenance: 250, unite_contenance: 'mL', seuil: 1}, o);
const seau = P({nom: 'Seau FAUX', unite: 'seau', contenance: 10, unite_contenance: 'kg'}), fut = P({nom: 'Fût FAUX', unite: 'fût', contenance: 198, unite_contenance: 'kg'});
ok(G.pharmaQuantite_('1 kg', seau) === 0.1 && G.pharmaQuantite_('500 g', seau) === 0.05, 'seau de 10 kg : « 1 kg » = 0,1 seau, « 500 g » = 0,05');
ok(G.pharmaQuantite_('20 cc', seau) === null, '« 20 cc » pour un seau en kg : PAS lu comme 20 mL (à vérifier)');
ok(/« cc » écrit pour « Seau FAUX », qui se compte en kg/.test(G.pharmaRaison_('20 cc', seau)) && /à corriger/.test(G.pharmaRaison_('20 cc', seau)), 'raison claire : la saisie Horizon est à corriger en kg');
ok(G.pharmaQuantite_('20 cc', P()) === 0.08 && G.pharmaQuantite_('20 ml', P()) === 0.08, '« 20 cc » d\'un flacon de 250 mL = 0,08 flacon (cc = mL pour un liquide)');
ok(G.pharmaQuantite_('10 kg', fut) !== null && Math.abs(G.pharmaQuantite_('10 kg', fut) - 0.051) < 0.001, 'fût de 198 kg : 10 kg = 0,051 fût');
const ampoule = P({nom: 'Ampoule FAUSSE', unite: 'ampoule', contenance: 600, unite_contenance: 'UI'});
ok(Math.abs(G.pharmaQuantite_('400 UI', ampoule) - 0.667) < 0.001 && G.pharmaQuantite_('1 ampoule', ampoule) === 1, 'ampoule de 600 UI : 400 UI = 0,667 ampoule');
ok(G.pharmaQuantite_('1 aérosol', P({unite: 'aérosol', contenance: 200})) === 1 && G.pharmaQuantite_('2 dispositifs', P({unite: 'dispositif', contenance: '', unite_contenance: ''})) === 2 && G.pharmaQuantite_('1 poche', P({unite: 'poche', contenance: '', unite_contenance: ''})) === 1, 'aérosol, dispositif, poche : comptés à l\'unité');
const boite = P({nom: 'Boîte FAUSSE', unite: 'boîte', contenance: 20, unite_contenance: 'seringues'});
ok(G.pharmaQuantite_('2 tubes', boite) === 0.1 && G.pharmaQuantite_('1 seringue', boite) === 0.05 && G.pharmaQuantite_('1 Injection/Tube', boite) === 0.05, '« tube », « seringue », « injection » = le même objet : 2 d\'une boîte de 20 = 0,1');
ok(G.pharmaQuantite_('1 dose', P({contenance: 50, unite_contenance: 'mL'})) === null, '« 1 dose » d\'un flacon de 50 mL : pas de décompte inventé');
ok(G.pharmaQuantite_('1 injecteur', P({unite: 'injecteur', contenance: '', unite_contenance: ''})) === 1, 'inchangé : 1 injecteur');

/* ---------- 2. liste v6 : forme du paquet (contrat D.2) ---------- */
const cond = (texte, unite, contenance, uc) => ({texte, unite, contenance, unite_contenance: uc});
const garde = (id, nom, conditionnement, min, plus) => Object.assign({id, nom, statut: 'garde', conditionnement, stock_minimum: min, remplace_par: null, classes: []}, plus || {});
const retire = (id, nom, remplace, plus) => Object.assign({id, nom, statut: 'retire', conditionnement: {texte: '—', unite: null, contenance: null, unite_contenance: null}, stock_minimum: {texte: '—', quantite: null}, remplace_par: remplace, stock_restant_texte: 'ne plus en acheter'}, plus || {});
const PAQUET = {
  'P-901': garde('P-901', 'Flacon FAUX 250 mg/mL', cond('flacon de 250 mL (facturé au mL)', 'flacon', 250, 'mL'), {texte: '1 × flacon de 250 mL', quantite: 1}),
  'P-902': garde('P-902', 'Seau FAUX', cond('seau de 10 kg', 'seau', 10, 'kg'), {texte: '1 × seau de 10 kg', quantite: 1}),
  'P-903': garde('P-903', 'Vaccin FAUX', cond('flacon de 50 mL (10 doses)', 'flacon', 50, 'mL'), {texte: '0 (commande au besoin)', quantite: 0}),
  'P-904': garde('P-904', 'Pâte FAUSSE (produit exact [À COMPLÉTER])', cond('[À COMPLÉTER]', null, null, null), {texte: '[À COMPLÉTER]', quantite: null}),
  'P-905': garde('P-905', 'Boîte FAUSSE', cond('boîte de 20 seringues', 'boîte', 20, 'seringues'), {texte: '2 × boîte de 20 seringues', quantite: 2}),
  'P-906': garde('P-906', 'Colostrum FAUX', cond('poche', 'poche', null, null), {texte: 'au besoin', quantite: null}),
  'P-907': garde('P-907', 'Catosal FAUX', cond('flacons de 50, 100 ou 250 mL', 'flacon', null, null), {texte: '0 (commande au besoin)', quantite: 0}),
  'P-911': retire('P-911', 'Ancien FAUX 40 mg/mL', 'P-901'),
  'P-912': retire('P-912', 'Ancien chaîné FAUX', 'P-913'),
  'P-913': retire('P-913', 'Dernier retiré FAUX', null),
  'P-914': retire('P-914', 'Double remplaçant FAUX (démo)', ['P-902', 'P-905']),
  'P-915': retire('P-915', 'Retiré avec stock FAUX', 'P-905')
};
G.sante6Paquet_ = () => ({format: 'arvorik-sante6-1', produits: PAQUET});
/* un produit saisi à la main AVANT la liste v6 (même nom que P-915) et un autre dont l'unité diffère (P-905) */
ok(!ecr('M', 'pharmacie.v6_synchroniser', {}).ok, 'un salarié ne met pas la liste à jour');
ecr('X', 'pharmacie.produit', {nom: 'Retiré avec stock FAUX', unite: 'flacon', contenance: 100, unite_contenance: 'ml', seuil: 1});
ecr('X', 'pharmacie.produit', {nom: 'Boîte FAUSSE', unite: 'flacon', seuil: 3});
ecr('X', 'pharmacie.inventaire', {raison: 'départ du test', comptes: [{id: 'PH001', quantite: 4}, {id: 'PH002', quantite: 5}]});
let r = ecr('X', 'pharmacie.v6_synchroniser', {});
ok(r.ok && r.ajoutes === 10 && r.modifies === 2 && r.total_gardes === 7 && r.total_retires === 5, 'synchro : 10 lignes ajoutées, 2 adoptées (même nom), 7 gardés et 5 retirés');
ok(r.retires === 5, 'synchro : 5 produits marqués retirés');
ok(r.ecarts.some(e => e.produit === 'Boîte FAUSSE' && e.champ === 'unité de stock'), 'unité d\'un produit qui a déjà un stock : jamais changée, écart signalé');
ok(r.retires_avec_stock.length === 1 && r.retires_avec_stock[0].produit === 'Retiré avec stock FAUX', 'retiré mais il en reste : signalé, pas masqué');
ok(r.a_completer.stock_minimum.length === 1 && /Pâte FAUSSE/.test(r.a_completer.stock_minimum[0]) && r.a_completer.conditionnement.length === 2, 'à compléter : stock minimum (1) et conditionnement (pâte, Catosal à 3 tailles)');
const par6 = Object.fromEntries(G.pharmaProduits_().filter(p => p.id6).map(p => [p.id6, p]));
ok(par6['P-901'].unite === 'flacon' && par6['P-901'].contenance === 250 && par6['P-901'].unite_contenance === 'mL' && par6['P-901'].seuil === 1, 'flacon de 250 mL, minimum 1 (nombre lu dans le paquet)');
ok(par6['P-901'].cond_texte === 'flacon de 250 mL' && !/factur/.test(JSON.stringify(par6['P-901'])), '« (facturé au mL) » retiré : aucun mot de prix gardé');
ok(par6['P-902'].unite === 'seau' && par6['P-902'].contenance === 10 && par6['P-902'].unite_contenance === 'kg', 'seau de 10 kg');
ok(par6['P-903'].au_besoin && par6['P-906'].au_besoin && par6['P-907'].au_besoin && !par6['P-901'].au_besoin, '« 0 (commande au besoin) » et « au besoin » : drapeau pas de stock permanent');
ok(par6['P-904'].seuil_a_completer && !par6['P-904'].au_besoin && par6['P-904'].unite === 'unité' && par6['P-904'].contenance_a_completer, '[À COMPLÉTER] : ni minimum inventé, ni conditionnement inventé');
ok(par6['P-906'].unite === 'poche' && par6['P-907'].contenance_a_completer, 'poche ; 3 tailles : contenance à compléter');
ok(par6['P-911'].retire && par6['P-911'].actif === false && par6['P-911'].remplace_par.join() === 'P-901', 'retiré : jamais supprimé, désactivé, remplaçant noté');
ok(par6['P-915'].retire && par6['P-915'].actif === true && par6['P-915'].id === 'PH001', 'retiré avec stock : reste actif (règle pour finir les stocks : réponse de Kevin à QK-03), même Id qu\'avant');
ok(par6['P-905'].id === 'PH002' && par6['P-905'].unite === 'flacon' && par6['P-905'].id6 === 'P-905', 'produit adopté par son nom : même Id, historique intact');
ok(par6['P-901'].alias.split(' ; ').includes('Flacon FAUX'), 'nom Horizon déduit du nom (sans le dosage)');
r = ecr('X', 'pharmacie.v6_synchroniser', {});
ok(r.ok && r.ajoutes === 0 && r.modifies === 0 && r.retires === 0 && r.inchanges === 12, 'synchro rejouée : rien de nouveau, rien de dupliqué');
ok(G.pharmaProduits_().length === 12, '12 lignes en tout');
/* ligne corrigée à la main après la synchro : gardée */
ecr('X', 'pharmacie.produit', {id: par6['P-901'].id, nom: 'Flacon FAUX 250 mg/mL', unite: 'flacon', contenance: 250, unite_contenance: 'mL', seuil: 3, alias: par6['P-901'].alias});
r = ecr('X', 'pharmacie.v6_synchroniser', {});
ok(r.conserves.join() === 'Flacon FAUX 250 mg/mL' && G.pharmaProduits_().find(p => p.id6 === 'P-901').seuil === 3, 'minimum corrigé à la main : gardé (signalé)');
r = ecr('K', 'pharmacie.v6_synchroniser', {forcer: true});
ok(G.pharmaProduits_().find(p => p.id6 === 'P-901').seuil === 1, 'Kevin peut forcer : retour au minimum du paquet');
/* aucun prix dans la base */
const cellules = JSON.stringify(g.feuilles.Pharmacie_produits.d);
ok(!/€|\bprix\b|co[uû]t|tarif|factur/i.test(cellules), 'aucun mot de prix dans Pharmacie_produits');
ok(JSON.stringify(g.feuilles.Pharmacie_produits.d[0]) === JSON.stringify(G.PHARMA_ENTETES_PRODUITS) && g.feuilles.Pharmacie_produits.d[0].length === 23, 'en-têtes : 12 anciens + 11 de la v6');

/* ---------- 3. inventaire de départ, « au besoin » jamais en rouge ---------- */
const id6 = k => G.pharmaProduits_().find(p => p.id6 === k).id;
const inventaire = comptes => { const x = ecr('X', 'pharmacie.inventaire', {raison: 'test', comptes}); assert.ok(x.ok, x.erreur); };
inventaire([{id: id6('P-901'), quantite: 1.05}, {id: id6('P-902'), quantite: 2}, {id: id6('P-903'), quantite: 0}, {id: id6('P-904'), quantite: 0}, {id: id6('P-905'), quantite: 0.2},
  {id: id6('P-906'), quantite: 0}, {id: id6('P-907'), quantite: 0}]);
/* l'inventaire date d'il y a 3 jours (les lignes Horizon d'après comptent) */
const dateInventaire = () => g.feuilles.Pharmacie_mouvements.d.forEach(l => { if (l[4] === 'inventaire') { l[0] = J(-3) + ' 08:00:00'; l[1] = "'" + J(-3); } });
dateInventaire();
let e = appel('X', 'pharmacie.etat', {});
const st = Object.fromEntries(e.produits.map(p => [p.id6 || p.id, p]));
ok(st['P-903'].statut === 'au_besoin' && st['P-906'].statut === 'au_besoin' && st['P-907'].statut === 'au_besoin', '« au besoin » à 0 : « pas de stock permanent », jamais « épuisé »');
ok(st['P-904'].statut === 'a_completer' && /à compléter/.test(st['P-904'].note), 'minimum à compléter, stock 0 : pas d\'épuisé inventé');
ok(st['P-901'].statut === 'ok' && st['P-901'].stock === 1.05, 'produit ordinaire : ok');
ok(!e.commande.some(c => /Vaccin|Colostrum|Catosal|Pâte/.test(c.produit)), 'aucun produit « au besoin » ou à compléter dans la commande préparée');
ok(!e.produits.some(p => p.id6 === 'P-911') && e.produits.some(p => p.id6 === 'P-915' && p.retire && /À la place : Boîte FAUSSE/.test(p.note)), 'un retiré sans stock n\'est pas dans la liste du stock ; un retiré avec stock y est, avec son remplaçant');
ok(e.retires.length === 5 && e.v6.actif && e.v6.gardes === 7 && e.v6.retires === 5 && e.v6.a_completer === 2, 'état : 7 gardés, 5 retirés, 2 produits à compléter (pâte, Catosal)');
let al = appel('X', 'pharmacie.alertes', {}).alertes, alK = appel('K', 'pharmacie.alertes', {}).alertes;
ok(!alK.some(a => /rupture/.test(a.id)), 'aucune alerte « épuisé » (rouge) pour les produits « au besoin »');
ok(alK.some(a => a.id === 'pharma_a_completer') && !al.some(a => a.id === 'pharma_a_completer'), 'alerte « à compléter » : Kevin seulement');
const sal = appel('M', 'pharmacie.etat', {});
ok(sal.ok && !sal.commande && !sal.retires && !sal.inconnus && sal.produits.find(p => p.nom === 'Vaccin FAUX').au_besoin === true, 'salarié : stock seulement, avec « pas de stock permanent »');

/* ---------- 4. produit retiré saisi dans Horizon ---------- */
lignesHz = [
  {ref: 'hzA', date: J(-1), animal: '9951', produit: 'Ancien FAUX', dose: '10 ml'},
  {ref: 'hzB', date: J(-1), animal: '9952', produit: 'Ancien chaîné FAUX', dose: '1 flacon'},
  {ref: 'hzC', date: J(-1), animal: '9953', produit: 'Dernier retiré FAUX', dose: '1 flacon'},
  {ref: 'hzD', date: J(-1), animal: '9954', produit: 'Double remplaçant FAUX', dose: '1 flacon'},
  {ref: 'hzE', date: J(-1), animal: '9955', produit: 'Produit tout à fait inconnu', dose: '1 flacon'},
  {ref: 'hzF', date: J(-1), animal: '9956', produit: 'Seau FAUX', dose: '20 cc'}];
let d = G.pharmaDecompte_(lignesHz, G.pharmaProduits_(), {}, {}, J(-10));
const rr = Object.fromEntries(d.retires.map(x => [x.ref, x]));
ok(d.retires.length === 4 && d.inconnus.length === 2, 'Horizon : 4 retirés reconnus (pas dans « inconnus »), 2 lignes à vérifier');
ok(rr.hzA.statut === 'remplace' && rr.hzA.par[0].nom === 'Flacon FAUX 250 mg/mL' && /À la place : Flacon FAUX 250 mg\/mL/.test(rr.hzA.texte), 'Ancien FAUX → remplaçant affiché');
ok(rr.hzB.statut === 'a_confirmer' && /à confirmer par Kevin/.test(rr.hzB.texte) && rr.hzB.par.length === 0, 'remplaçant lui-même retiré (comme Suanovil → Spirovet) : « à confirmer par Kevin », jamais montré comme produit à acheter');
ok(rr.hzC.statut === 'aucun' && /Pas de remplaçant écrit/.test(rr.hzC.texte), 'sans remplaçant écrit : on le dit');
ok(rr.hzD.statut === 'remplace' && rr.hzD.par.length === 2, 'deux remplaçants gardés : les deux sont proposés');
ok(d.sorties.length === 0 && d.inconnus.some(x => x.ref === 'hzE' && /pas dans la pharmacie/.test(x.raison)), 'rien n\'est décompté pour un retiré ; un produit vraiment inconnu reste « à vérifier »');
ok(d.inconnus.some(x => x.ref === 'hzF' && /kg/.test(x.raison) && /corriger/.test(x.raison)), 'Seau « 20 cc » : à vérifier, saisie Horizon à corriger');
const info = G.pharmaRetireInfo_('ancien faux 40', G.pharmaProduits_());
ok(info && info.id === 'P-911' && info.statut === 'remplace', 'pharmaRetireInfo_ : un nom saisi à la main retrouve le produit retiré');
ok(G.pharmaRetireInfo_('Flacon FAUX', G.pharmaProduits_()) === null, 'un produit gardé n\'est pas « retiré »');
e = appel('X', 'pharmacie.etat', {});
ok(e.inconnus.length === 2 && e.retires_horizon.length === 4, 'écran : retirés et inconnus séparés');
ok(appel('X', 'pharmacie.alertes', {}).alertes.some(a => a.id === 'pharma_retires'), 'alerte jaune : traitements avec un produit retiré');
/* retiré mais encore en stock : décompté comme avant + remplaçant montré */
d = G.pharmaDecompte_([{ref: 'hzG', date: J(-1), animal: '9957', produit: 'Retiré avec stock FAUX', dose: '20 ml'}], G.pharmaProduits_(), {}, {}, J(-10));
ok(d.sorties.length === 1 && d.sorties[0].quantite === 0.2 && d.retires.length === 1 && d.retires[0].decompte === true, 'retiré avec stock : son stock baisse ET le remplaçant est montré');

/* ---------- 5. sortie de stock d'un soin (pharmaSortieSoin_) ---------- */
lignesHz = [];
const pr1 = id6('P-901'), pr2 = id6('P-902');
const lire = id => appel('X', 'pharmacie.etat', {}).produits.find(p => p.id === id);
const lignesDe = ref => g.feuilles.Pharmacie_mouvements.d.filter(l => l[7] === ref);
ecr('X', 'pharmacie.produit', {id: pr1, nom: 'Flacon FAUX 250 mg/mL', unite: 'flacon', contenance: 250, unite_contenance: 'mL', seuil: 1, alias: G.pharmaProduits_().find(p => p.id === pr1).alias});
let s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S1:M-01A#1:1', produit_id: 'P-901', produit_nom: 'Flacon FAUX', quantite: 17.5, unite: 'mL', date: J(0), animal: '9901', soin: 'S1'});
ok(s.ok && s.decompte && s.quantite === 0.07 && s.stock === 0.98 && s.sous_seuil && s.alerte, '17,5 mL sur un flacon de 250 mL = 0,07 flacon : stock 1,05 → 0,98, sous le minimum, alerte partie');
ok(lignesDe('soin:S1:M-01A#1:1').length === 1 && lignesDe('soin:S1:M-01A#1:1')[0][11] === '9901' && lignesDe('soin:S1:M-01A#1:1')[0][13] === 'S1', 'une ligne de mouvement : animal et soin notés');
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S1:M-01A#1:1', produit_id: 'P-901', quantite: 17.5, unite: 'mL', date: J(0), animal: '9901', soin: 'S1'});
ok(s.ok && s.deja && lignesDe('soin:S1:M-01A#1:1').length === 1 && lire(pr1).stock === 0.98, 'même référence rejouée : UNE seule sortie, stock inchangé');
const alertes = () => g.feuilles.Alertes ? g.feuilles.Alertes.d.slice(1).filter(l => /pharma_seuil_v6_/.test(l[0])) : [];
ok(alertes().length === 1 && alertes()[0][2] === 'orange' && alertes()[0][3] === 'xavier' && /sous le stock minimum/.test(alertes()[0][4]), 'alerte orange pour « xavier » (réglage par défaut)');
const msgStock = () => (g.feuilles.Messages ? g.feuilles.Messages.d.slice(1) : []).filter(l => /sous le stock minimum/.test(l[4]));
ok(msgStock().length >= 1 && msgStock().every(l => /^URGENT : /.test(l[4])) && msgStock().some(l => l[3] === 'xavier' || l[3] === 'Xavier'), 'v0.6.1 : l\'alerte de stock arrive aussi dans Messages, urgente, pour Xavier');
const nMsgStock = msgStock().length;
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S2:M-01A#1:1', produit_id: 'P-901', quantite: 17.5, unite: 'mL', date: J(0), animal: '9902', soin: 'S2'});
ok(s.decompte && s.sous_seuil && !s.alerte && alertes().length === 1 && msgStock().length === nMsgStock, 'encore sous le minimum : pas de 2e alerte (une fois tant que le stock reste dessous)');
ok(lire(pr1).stock === 0.91 && lire(pr1).statut === 'sous_seuil', 'stock 0,91 : sous le stock minimum (orange)');
/* pas de double décompte avec l'export Horizon : la ligne Horizon de l'administration de la 9901 */
lignesHz = [{ref: 'hz1', date: J(0), animal: '9901', produit: 'Flacon FAUX', dose: '20 ml'}, {ref: 'hz2', date: J(0), animal: '9903', produit: 'Flacon FAUX', dose: '25 ml'}];
const avantStock = lire(pr1).stock;
let dc = G.pharmacieDecompter_();
ok(dc.sorties === 1 && dc.deja_comptes_appli === 1, 'Horizon : la ligne de la 9901 est déjà comptée par l\'appli (pas 2 fois), celle de la 9903 est comptée');
ok(lignesDe('hz1')[0][4] === 'déjà compté (appli)' && lignesDe('hz1')[0][5] === 0 && lignesDe('hz1')[0][12] === 'soin:S1:M-01A#1:1', 'trace « déjà compté (appli) » de quantité 0, liée à la sortie de l\'appli');
ok(Math.abs(lire(pr1).stock - (avantStock - 0.1)) < 0.001, 'le stock baisse seulement de la ligne de la 9903 (25 mL = 0,1)');
dc = G.pharmacieDecompter_();
ok(dc.sorties === 0 && dc.deja_comptes_appli === 0, 'décompte relancé : rien de recompté');
/* l'inverse : Horizon est passé avant la remontée de l'appli (file hors réseau) */
lignesHz = [{ref: 'hz3', date: J(0), animal: '9904', produit: 'Flacon FAUX', dose: '20 ml'}];
G.pharmacieDecompter_();
const apresHz = lire(pr1).stock;
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S4:M-01A#1:1', produit_id: 'P-901', quantite: 20, unite: 'mL', date: J(0), animal: '9904', soin: 'S4'});
ok(s.ok && !s.decompte && s.deja_horizon && lire(pr1).stock === apresHz && lignesDe('soin:S4:M-01A#1:1')[0][4] === 'déjà compté (Horizon)', 'sortie de l\'appli arrivée après la ligne Horizon : pas de double décompte');
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S5:M-01A#1:1', produit_id: 'P-901', quantite: 20, unite: 'mL', date: J(0), animal: '9904', soin: 'S5'});
ok(s.decompte && lire(pr1).stock < apresHz, 'une 2e administration le même jour (autre soin) : comptée');
/* quantité non convertible → à vérifier */
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S6:C#1:1', produit_id: 'P-901', quantite: 5, unite: 'kg', date: J(0), animal: '9905', soin: 'S6'});
ok(s.ok && !s.decompte && s.a_verifier && lignesDe('soin:S6:C#1:1')[0][4] === 'à vérifier' && lignesDe('soin:S6:C#1:1')[0][5] === 5, 'quantité non convertible : « à vérifier », stock inchangé, rien d\'inventé');
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S7:C#1:1', produit_id: 'P-902', quantite: 20, unite: 'mL', date: J(0), animal: '9905', soin: 'S7'});
ok(s.a_verifier && /kg/.test(s.raison), 'mL pour un seau en kg : « à vérifier »');
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S8:C#1:1', produit_id: 'P-999', produit_nom: 'Produit inconnu', quantite: 1, unite: 'flacon', date: J(0), animal: '9905', soin: 'S8'});
ok(s.a_verifier && /pas dans la pharmacie/.test(s.raison), 'produit absent de la pharmacie : « à vérifier »');
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S9:C#1:1', produit_id: 'P-901', quantite: 2, date: J(0), animal: '9905', soin: 'S9'});
ok(s.a_verifier && /unité manquante/.test(s.raison), 'unité manquante : « à vérifier » (pas de supposition)');
e = appel('X', 'pharmacie.etat', {});
ok(e.inconnus.filter(x => /^soin:/.test(x.ref)).length === 4 && appel('X', 'pharmacie.alertes', {}).alertes.some(a => a.id === 'pharma_inconnus'), 'ces sorties à vérifier sont montrées au valideur (liste et alerte)');
ok(JSON.stringify(g.feuilles.Pharmacie_mouvements.d.filter(l => l[4] === 'sortie')).indexOf('S6') < 0, 'aucune sortie écrite pour une quantité non convertible');
/* seau en kg : sortie correcte, « 1 kg » */
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S10:V#1:1', produit_id: 'P-902', quantite: 1, unite: 'kg', date: J(0), animal: '9906', soin: 'S10'});
ok(s.decompte && s.quantite === 0.1 && s.stock === 1.9, 'Vitadrench-like : 1 kg = 0,1 seau (2 → 1,9)');
/* produit jamais compté : pas de stock négatif inventé */
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S11:B#1:1', produit_id: 'P-905', quantite: 3, unite: 'seringues', date: J(0), animal: '9907', soin: 'S11'});
ok(s.decompte && s.stock !== null, 'produit compté à l\'inventaire : sortie décomptée');
ecr('X', 'pharmacie.produit', {nom: 'Jamais compté FAUX', unite: 'flacon', contenance: 100, unite_contenance: 'ml', seuil: 1});
const pj = G.pharmaProduits_().find(p => p.nom === 'Jamais compté FAUX');
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S12:J#1:1', produit_id: pj.id, quantite: 10, unite: 'ml', date: J(0), quand: new Date(Date.now() - 7200000).toISOString(), animal: '9908', soin: 'S12'});
ok(s.decompte && s.stock === null && !s.sous_seuil && lire(pj.id).statut === 'inconnu', 'jamais compté : stock « inconnu » (pas de négatif, pas de fausse alerte rouge)');
/* sortie datée du jour de l'inventaire : comptée si APRÈS l'inventaire (heure exacte) */
inventaire([{id: pj.id, quantite: 3}]);
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S13:J#1:1', produit_id: pj.id, quantite: 50, unite: 'ml', date: J(0), animal: '9908', soin: 'S13'});
ok(s.decompte && s.stock === 2.5, 'sortie après l\'inventaire du jour : comptée (3 − 0,5 flacon)');
s = G.pharmaSortieSoin_(KEVIN, {ref: 'soin:S14:J#1:1', produit_id: pj.id, quantite: 50, unite: 'ml', date: J(0), quand: new Date(Date.now() - 3600000).toISOString(), animal: '9909', soin: 'S14'});
ok(s.ok && lire(pj.id).stock === 2.5, 'sortie faite AVANT l\'inventaire du jour (heure de l\'administration) : déjà dans le comptage');
const sansRef = (() => { try { G.pharmaSortieSoin_(KEVIN, {produit_id: 'P-901', quantite: 1, unite: 'mL'}); return false; } catch (x) { return /référence/.test(x.message); } })();
ok(sansRef, 'sortie sans référence : refusée (pas de sortie rejouable)');

/* ---------- 6. alerte sous le stock minimum : pour qui ---------- */
ok(G.alertesPourApi_(XAVIER).some(a => a.id === 'pharma_seuil_v6_' + pr1 && a.niveau === 'orange' && /sous le stock minimum/.test(a.texte)), 'Xavier : alerte « sous le stock minimum » (défaut du réglage : Xavier seulement)');
ok(!appel('X', 'pharmacie.alertes', {}).alertes.some(a => a.id === 'pharma_seuil_' + pr1), 'pas montrée deux fois : l\'alerte du module est masquée tant que l\'alerte stockée est ouverte');
ok(!appel('K', 'pharmacie.alertes', {}).alertes.some(a => a.id === 'pharma_seuil_' + pr1), 'Kevin : pas d\'alerte de stock du module par défaut');
ok(appel('K', 'pharmacie.alertes', {}).alertes.some(a => a.id === 'pharma_inventaire' || a.id === 'pharma_inconnus'), '… mais il garde les alertes de travail (inventaire, lignes à vérifier)');
reglage('sante.v6.alerte_stock_pour', 'Xavier ; Kevin');
ok(G.pharmaAlerteStockPour_(KEVIN) && G.pharmaAlerteStockPour_(XAVIER) && !G.pharmaAlerteStockPour_(MATTEO), 'réglage « Xavier ; Kevin » : les deux, pas Matteo');
ok(!appel('M', 'pharmacie.alertes', {}).alertes.length, 'un salarié non cité : aucune alerte pharmacie');
reglage('sante.v6.alerte_stock_pour', 'Matteo');
ok(appel('M', 'pharmacie.alertes', {}).alertes.some(a => a.id === 'pharma_seuil_' + pr1) && !appel('K', 'pharmacie.alertes', {}).alertes.some(a => a.id === 'pharma_seuil_' + pr1), 'réglage « Matteo » : lui (même un non-valideur) ; Kevin n\'a plus l\'alerte du module');
ok(G.pharmaAlerteStockCible_() === 'matteo', 'cible de alerteApi_ : le réglage');
reglage('sante.v6.alerte_stock_pour', 'valideurs');
ok(G.pharmaAlerteStockPour_(XAVIER) && G.pharmaAlerteStockPour_(KEVIN) && !G.pharmaAlerteStockPour_(MATTEO), 'réglage « valideurs »');
reglage('sante.v6.alerte_stock_pour', 'Xavier');
reglage('sante.v6.ouvert_pour', 'non');
ok(appel('X', 'pharmacie.alertes', {}).alertes.some(a => a.id === 'pharma_seuil_' + pr1), 'retour arrière (santé v6 coupée) : comme avant, les valideurs reçoivent l\'alerte');
reglage('sante.v6.ouvert_pour', 'Kevin ; Xavier');

/* le stock remonte (réception) : l'alerte stockée se ferme */
ok(G.alertesPourApi_(KEVIN).some(a => a.id === 'pharma_seuil_v6_' + pr1), 'alerte encore ouverte avant la réception');
ok(ecr('X', 'pharmacie.entree', {id: pr1, quantite: 2, source: 'réception test'}).ok && !G.alertesPourApi_(KEVIN).some(a => a.id === 'pharma_seuil_v6_' + pr1), 'réception : le stock repasse au-dessus du minimum, l\'alerte se ferme');

/* ---------- 7. aucun prix, aucun identifiant dans le code ---------- */
const reponses = JSON.stringify([appel('X', 'pharmacie.etat', {}), appel('M', 'pharmacie.etat', {}), appel('X', 'pharmacie.alertes', {}), appel('K', 'pharmacie.alertes', {}),
  g.feuilles.Pharmacie_produits.d, g.feuilles.Pharmacie_mouvements.d, g.feuilles.Alertes ? g.feuilles.Alertes.d : []]);
ok(!/€|\bprix\b|co[uû]t|tarif|factur/i.test(reponses), 'aucun prix ni mot de prix dans les réponses, les onglets et les alertes de la pharmacie v6');
const code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Pharmacie.gs'), 'utf8');
ok(!/\b(?=[\w-]*\d)(?=[\w-]*[a-z])(?=[\w-]*[A-Z])[\w-]{25,}\b/.test(code) && !/\d+[,.]\d{2}\s*€/.test(code), 'Pharmacie.gs : aucun identifiant de fichier, aucun prix');
ok(!/\b(Tolfine|Cepravin|Ubroseal|Vitadrench|Pharmasin|Metacam|Trisulmix|Suanovil|Spirovet|Glycoline|Catosal)\b/i.test(code), 'aucun vrai produit de la ferme écrit dans le code serveur');

/* ---------- 8. vrais produits (48 gardés, 53 retirés) : seulement avec ARVORIK_V6_DIR ---------- */
const dir = process.env.ARVORIK_V6_DIR, fichier = dir && path.join(dir, 'donnees', 'pharmacie_48.json');
if (!fichier || !fs.existsSync(fichier)) console.log('(vrais produits : sautés — ARVORIK_V6_DIR absent)');
else {
  const data = JSON.parse(fs.readFileSync(fichier, 'utf8'));
  const g2 = F.creer(); g2.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs']);
  const H = g2.G;
  const liste = data.gardes.map(x => Object.assign({}, x, {statut: 'garde'})).concat(data.retires.map(x => Object.assign({}, x, {statut: 'retire'})));
  const rs = H.pharmaV6Synchroniser_(liste);
  ok(rs.ajoutes === 101 && rs.total_gardes === 48 && rs.total_retires === 53 && rs.retires === 53, 'vrais produits : 48 gardés + 53 retirés ajoutés');
  const L = H.pharmaProduits_(), par = Object.fromEntries(L.map(p => [p.id6, p]));
  ok(L.filter(p => p.au_besoin).length === 11 && ['P-005', 'P-011', 'P-016', 'P-017', 'P-034', 'P-044', 'P-049', 'P-067', 'P-074', 'P-094', 'P-095'].every(k => par[k].au_besoin), '11 produits « au besoin » (3 « au besoin » + 8 « 0 (commande au besoin) »)');
  egal(L.filter(p => p.seuil_a_completer).map(p => p.id6).sort(), ['P-062', 'P-063', 'P-064', 'P-070', 'P-096'], '5 stocks minimum [À COMPLÉTER] : ni 0 ni alerte inventés');
  egal(L.filter(p => !p.retire && p.contenance_a_completer).map(p => p.id6).sort(), ['P-011', 'P-016', 'P-017', 'P-022', 'P-034', 'P-049', 'P-062', 'P-063', 'P-064', 'P-070', 'P-074', 'P-096'], 'conditionnements à compléter : 10 [À COMPLÉTER] + kit (nombre de tests) + Catosal (3 tailles)');
  const u = k => [par[k].unite, par[k].contenance, par[k].unite_contenance];
  egal(u('P-068'), ['seau', 10, 'kg'], 'Vitadrench : seau de 10 kg'); egal(u('P-055'), ['fût', 198, 'kg'], 'Glycoline : fût de 198 kg');
  egal(u('P-080'), ['ampoule', 600, 'UI'], 'PMSG : ampoule de 600 UI'); egal(u('P-071'), ['aérosol', 200, 'mL'], 'aérosol de 200 mL');
  ok(par['P-081'].unite === 'dispositif' && par['P-067'].unite === 'poche' && par['P-056'].unite === 'unité' && par['P-022'].unite === 'kit', 'dispositif, poche, à l\'unité, kit');
  egal(u('P-045'), ['boîte', 20, 'seringues'], 'Ubrolexin : boîte de 20 seringues'); egal(u('P-069'), ['boîte', 4, 'bolus'], 'bolus : boîte de 4');
  ok(par['P-045'].seuil === 2 && par['P-069'].seuil === 3 && par['P-097'].seuil === 2 && par['P-002'].seuil === 1, 'stocks minimum lus du PDF (2 boîtes, 3 boîtes, 2 bouteilles, 1 flacon)');
  ok(H.pharmaQuantite_('1 kg', par['P-068']) === 0.1 && H.pharmaQuantite_('20 cc', par['P-068']) === null, 'Vitadrench : « 1 kg » = 0,1 seau ; « 20 cc » refusé (à corriger en 1 kg)');
  ok(Math.abs(H.pharmaQuantite_('400 UI', par['P-080']) - 0.667) < 0.001, 'PMSG « 400 UI » = 0,667 ampoule');
  ok(H.pharmaQuantite_('3 seringues', par['P-045']) === 0.15 && H.pharmaQuantite_('2 tubes', par['P-045']) === 0.1, 'Ubrolexin « 3 seringues » = 0,15 boîte');
  ok(H.pharmaQuantite_('15 mL', par['P-051']) === 0.06 && H.pharmaQuantite_('25 mL', par['P-002']) === 0.025, 'Ketink 15 mL = 0,06 flacon ; Baycox 25 mL = 0,025 flacon de 1 L');
  const rem = k => H.pharmaRemplacement_(par[k], L);
  ok(rem('P-040').statut === 'a_confirmer' && /à confirmer par Kevin/.test(rem('P-040').texte), 'Suanovil → Spirovet (lui-même retiré) : « à confirmer par Kevin »');
  ok(rem('P-042').statut === 'remplace' && /Ketink/.test(rem('P-042').texte), 'Tolfine → Ketink');
  ok(rem('P-009').statut === 'remplace' && /Ubrostar/.test(rem('P-009').texte), 'Cepravin → Ubrostar');
  ok(rem('P-047').statut === 'remplace' && /Orbeseal/.test(rem('P-047').texte), 'Ubroseal → Orbeseal');
  ok(rem('P-075').par.length === 2, 'Intramar Lacto → 2 remplaçants (Ampiclox, Ubrolexin)');
  ok(['P-006', 'P-007', 'P-038', 'P-057', 'P-065', 'P-066', 'P-086', 'P-087', 'P-088', 'P-090', 'P-091', 'P-092', 'P-093', 'P-099', 'P-100', 'P-101'].every(k => rem(k).statut === 'aucun'), '16 retirés sans remplaçant : « pas de remplaçant écrit »');
  ok(L.filter(p => p.retire).every(p => ['remplace', 'a_confirmer', 'aucun'].includes(H.pharmaRemplacement_(p, L).statut)) && L.filter(p => p.retire).filter(p => H.pharmaRemplacement_(p, L).statut === 'a_confirmer').map(p => p.id6).join() === 'P-040', 'un seul « à confirmer » : P-040');
  ['Tolfine', 'Cepravin', 'Ubroseal', 'Intramar Lacto'].forEach(nom => { const i = H.pharmaRetireInfo_(nom, L); ok(i && i.statut === 'remplace', nom + ' saisi : le remplaçant est montré'); });
  const rejoue = H.pharmaV6Synchroniser_(liste);
  ok(rejoue.ajoutes === 0 && rejoue.modifies === 0 && rejoue.retires === 0 && H.pharmaProduits_().length === 101, 'vrais produits : synchro rejouée sans doublon');
  ok(!/€|\bprix\b|co[uû]t|tarif|factur|fournisseur|Centravet/i.test(JSON.stringify(g2.feuilles.Pharmacie_produits.d)), 'vrais produits : aucun prix, aucun fournisseur dans la base');
  ok(!Object.values(par).some(p => /\bprix\b|€/i.test(p.nom + p.cond_texte + p.seuil_texte + p.remplace_texte + p.stock_restant)), 'vrais produits : aucun champ de prix');
}
console.log('OK : ' + n + ' vérifications (pharmacie v6, serveur).');
