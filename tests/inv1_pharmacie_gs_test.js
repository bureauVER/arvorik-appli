/* Inventaire V1 « Rien de faux », pharmacie, SERVEUR (vrais Api.gs, Sante.gs, Pharmacie.gs ; services Google imités). Produits INVENTÉS.
   node tests/inv1_pharmacie_gs_test.js
   Chaque vérification est indépendante : on voit tout ce qui échoue (utile pour comparer avec l'ancien code). */
'use strict';
const fs = require('fs'), path = require('path'), F = require('./faux_google');
let n = 0, ko = 0;
const ok = (c, m) => { let v = false; try { v = !!(typeof c === 'function' ? c() : c); } catch (e) { m += ' [' + e.message + ']'; } if (v) n++; else { ko++; console.log('ÉCHEC ' + m); } };
const g = F.creer({colonnes: 26});
g.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs']);
const G = g.G, p2 = x => String(x).padStart(2, '0');
const J = k => { const d = new Date(); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier'}, {prenom: 'Elise'}, {prenom: 'Kerian'}, {prenom: 'Matteo'}]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
g.props.API_CLES = JSON.stringify({K: {prenom: 'Kevin', role: 'kevin'}, X: {prenom: 'Xavier', role: 'salarie'}, E: {prenom: 'Elise', role: 'salarie'}, R: {prenom: 'Kerian', role: 'salarie'}, M: {prenom: 'Matteo', role: 'salarie'}});
let nEnvoi = 0;
const lire = (c, a, d) => g.appel(c, a, d || {}), ecr = (c, a, d) => g.appel(c, a, Object.assign({_ecriture: true, _id: 'env' + (++nEnvoi), _cree: Date.now(), _envoi: Date.now()}, d));
let lignesHz = []; G.pharmaLignesHorizon_ = () => lignesHz;
/* 6 produits gardés + 53 retirés (inventés), par la vraie synchronisation */
const c0 = (unite, contenance, uc) => ({texte: unite, unite, contenance, unite_contenance: uc}), garde = (id, nom, cond, q) => ({id, nom, statut: 'garde', conditionnement: cond, stock_minimum: {texte: '1', quantite: q || 1}});
const PROD = [garde('T-1', 'Produit Alpha', c0('flacon', 100, 'mL')), garde('T-2', 'Flacon Bravo', c0('flacon', 250, 'mL')), garde('T-3', 'Boîte Charlie', c0('boîte', 20, 'seringues')), garde('T-4', 'Seau Delta', c0('seau', 10, 'kg')), garde('T-5', 'Bolus Echo', c0('bolus', null, null)), garde('T-6', 'Tube Foxtrot', c0('tube', null, null))];
const lettres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', nomRetire = i => 'Vieux' + lettres[i % 26].toLowerCase().repeat(3) + lettres[Math.floor(i / 26)].toLowerCase().repeat(4);
for (let i = 0; i < 53; i++) PROD.push({id: 'R-' + (i + 1), nom: nomRetire(i), statut: 'retire', conditionnement: {}, stock_minimum: {}, remplace_par: i % 2 ? 'T-1' : null});
G.pharmaV6Synchroniser_(PROD);
const id = nom => G.pharmaProduits_().find(p => p.nom === nom).id, A = id('Produit Alpha'), B = id('Flacon Bravo');
const mouv = () => (g.feuilles.Pharmacie_mouvements ? g.feuilles.Pharmacie_mouvements.d.slice(1) : []), lignesProduits = () => JSON.stringify(g.feuilles.Pharmacie_produits.d);
const stock = (nom, c) => { const p = lire(c || 'X', 'pharmacie.etat').produits.find(x => x.nom === nom); return p ? p.stock : undefined; };
const messages = () => (g.feuilles.Messages ? g.feuilles.Messages.d.slice(1) : []).filter(l => /inventaire/.test(l[4]));
const compte = (cle, inventaire, prod, q, plus, env) => ecr(cle, 'pharmacie.inventaire', Object.assign({format: 2, inventaire, fini: false, raison: 'x', comptes: [Object.assign({id: prod, nom: 'n', confirme: true, quantite: q, perimes: 0, remarque: q + ' flacons (sans photo)', detail: [{nb: q, quantite: q, source: 'sans photo'}]}, plus)]}, env));
const produitsAvant = lignesProduits();

/* 1. DÉFAUT CORRIGÉ : une lecture de photo ne crée ni ne choisit un produit */
for (let i = 0; i < 53; i++) ecr('X', 'pharmacie.inventaire', {raison: 'photos des médicaments (1)', comptes: [{nom: nomRetire(i), quantite: 2, contenance: 100, unite_contenance: 'ml', remarque: '2 flacons (photo)'}]});
let r = ecr('X', 'pharmacie.inventaire', {raison: 'photos des médicaments (1)', comptes: [{nom: 'Zorglub', quantite: 1, contenance: 50, unite_contenance: 'ml', remarque: '1 flacon (photo)'}]});
ok(() => r.crees.length === 0 && lignesProduits() === produitsAvant, 'mot en majuscules lu sur une étiquette inconnue : aucun produit créé');
ok(() => lignesProduits() === produitsAvant, '53 noms retirés lus sur une photo : 0 créé, 0 modifié dans Pharmacie_produits');
ok(() => mouv().every(l => l[4] === 'à vérifier'), '53 noms retirés : 0 enregistré sans « Oui, c\'est lui »');
ecr('X', 'pharmacie.inventaire', {raison: 'photos', comptes: [{nom: 'Produit Alpha', quantite: 3, contenance: 999, unite_contenance: 'ml', remarque: '3 flacons (photo)'}, {id: B, quantite: 3, remarque: '3 flacons (photo)'}]});
ok(() => stock('Produit Alpha') === null && stock('Flacon Bravo') === null && lignesProduits() === produitsAvant, 'vieux téléphone : un nom venu d\'une photo n\'est pas compté, la contenance lue n\'est pas écrite');
r = compte('E', 'I1', A, 3, {confirme: false});
ok(() => r.ok && r.a_ranger.length === 1 && r.crees.length === 0 && stock('Produit Alpha') === null, 'sans « confirme » : à vérifier, jamais dans le stock');
ok(() => lire('X', 'pharmacie.etat').a_ranger.length > 0 && !lire('X', 'pharmacie.alertes').alertes.some(a => a.id === 'pharma_inconnus'), 'les médicaments à ranger sont montrés à part, pas comme des traitements Horizon');
ok(() => compte('E', 'I1', 'PH999', 3).a_ranger.length === 1, 'Id inconnu : à vérifier');

/* 2. qui compte */
ok(() => compte('M', 'I1', A, 1).ok === false && compte('M', 'I1', A, 1).erreur.includes('compt'), 'Matteo ne compte pas');
r = compte('E', 'I1', A, 6); ok(() => r.ok && stock('Produit Alpha') === 6, 'Elise compte');
ok(() => compte('R', 'I2', B, 4).ok && stock('Flacon Bravo') === 4, 'Kerian compte');
ok(() => !ecr('E', 'pharmacie.commander', {lignes: [{id: A, quantite: 1}]}).ok && !ecr('E', 'pharmacie.produit', {nom: 'Produit Zoulou'}).ok && !ecr('E', 'pharmacie.entree', {id: A, quantite: 1}).ok && !ecr('E', 'pharmacie.v6_synchroniser').ok, 'Elise ne commande pas, ne touche pas aux produits');
const eE = lire('E', 'pharmacie.etat'), eM = lire('M', 'pharmacie.etat');
ok(() => eE.compteur && eE.retires.length === 53 && eE.retires[0].id && eE.produits.find(p => p.id === A).contenance === 100 && !('commande' in eE) && !('commandes' in eE) && !('inconnus' in eE), 'Elise reçoit contenances et retirés (avec leur Id), pas les commandes');
ok(() => !eM.compteur && !eM.retires && !('contenance' in eM.produits[0]), 'Matteo : stock seulement, comme avant');
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "pharmacie.compteurs", "Kerian", "", "pharmacie")');
ok(() => !compte('E', 'I1', A, 6).ok && compte('R', 'I1', A, 6).ok, 'réglage pharmacie.compteurs : Kevin choisit qui compte');
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "pharmacie.compteurs", "Élise ; Kerian", "", "pharmacie")');

/* 3. premier inventaire, gros écart, message à Xavier */
ok(() => messages().length === 0, 'premier inventaire : aucun message');
const DateGs = g.executer('Date');   // la même « Date » que le script imité
const reculer = () => mouv().forEach(l => { l[0] = new DateGs(new Date(l[0]).getTime() - 2 * 864e5); l[1] = "'" + J(-2); });
reculer();
r = compte('E', 'I3', A, 5); ok(() => r.ok && r.ecarts.length === 1 && r.gros_ecarts.length === 0 && messages().length === 0, '5 pour 6 calculés (17 %) : petit écart, pas de message');
r = compte('E', 'I3', B, 2, {recompte: true, perimes: 1, detail: [{nb: 2, quantite: 2}, {nb: 1, quantite: 1, perime_le: J(-30), perime: true}]});
ok(() => r.gros_ecarts.length === 1 && r.gros_ecarts[0].calcule === 4 && r.prevenus.join() === 'Xavier', '2 pour 4 calculés : gros écart, Xavier est prévenu');
ok(() => messages().length === 1 && messages()[0][2] === 'Elise' && messages()[0][3] === 'Xavier' && /Flacon Bravo.*Compté 2.*calculait 4.*périmé mis à part : 1.*Recompté/.test(messages()[0][4]), 'UN message, au nom d\'Elise');
ok(() => lire('X', 'socle.messages').liste.some(m => /Flacon Bravo/.test(m.texte)) && g.boite.length === 0, 'Xavier le voit dans « Messages » ; aucun mail');
ok(() => stock('Flacon Bravo') === 2, 'les périmés ne sont pas dans le stock');
ok(() => { const l = mouv().filter(x => x[2] === B && x[4] === 'inventaire').pop(), d = JSON.parse(l[14]); return d.perimes === 1 && d.flacons.length === 2 && d.flacons[1].perime && d.calcule === 4; }, 'détail du comptage : chaque groupe, périmé compris');
r = compte('E', 'I3', B, 4, {recompte: true});
ok(() => r.gros_ecarts.length === 0 && stock('Flacon Bravo') === 4 && messages().length === 2 && /plus un gros écart/.test(messages()[1][4]), '« Ajouter » : comparé au calcul d\'AVANT l\'inventaire, Xavier apprend que ce n\'est plus un gros écart');
reculer();
ok(() => compte('X', 'I4', B, 1).gros_ecarts.length === 1 && messages().length === 2, 'Xavier compte lui-même : pas de message à lui-même');
const ge = G.pharmaGrosEcart_;
ok(() => !ge(4, 5, {unite: 'flacon'}) && ge(3, 5, {unite: 'flacon'}) && !ge(0.2, 1, {unite: 'flacon'}) && ge(0, 1, {unite: 'flacon'}) && !ge(9, null, {}) && !ge(100, 180, {unite: 'ml', contenance: 100, unite_contenance: 'ml'}) && ge(100, 200, {unite: 'ml', contenance: 100, unite_contenance: 'ml'}) && !ge(100, 200, {unite: 'ml', contenance: 1, unite_contenance: 'L'}), 'règle : plus de 20 % ET au moins 1 unité entière (20 % pile : non)');

/* 4. date du geste, rejeu */
const D = 864e5, hier = Date.now() - D;
r = compte('E', 'I5', id('Bolus Echo'), 8, {}, {_cree: hier, _envoi: Date.now()});
ok(() => { const l = mouv().pop(); return l[1] === "'" + J(-1) && Math.abs(new Date(l[0]) - hier) < 5000; }, 'compté hier, reçu aujourd\'hui : daté d\'hier');
compte('E', 'I6', id('Bolus Echo'), 3); compte('E', 'I5', id('Bolus Echo'), 9, {}, {_cree: hier, _envoi: Date.now()});
ok(() => stock('Bolus Echo') === 3, 'un vieux compte reçu en retard ne remplace pas un compte plus récent');
compte('E', 'I7', id('Tube Foxtrot'), 5, {}, {_cree: Date.now() - 9 * D, _envoi: Date.now()});
ok(() => { const l = mouv().pop(); return l[1] === "'" + J(0) && /date à vérifier/.test(l[10]); }, 'geste de plus de 7 jours : date du jour, « date à vérifier »');
compte('E', 'I7', id('Tube Foxtrot'), 5, {}, {_cree: Date.now() + 3 * D, _envoi: Date.now()});
ok(() => /date à vérifier/.test(mouv().pop()[10]), 'geste dans le futur : « date à vérifier »');
const nb = mouv().length, st = stock('Seau Delta');
const env = {_id: 'meme_envoi'}; compte('E', 'I8', id('Seau Delta'), 1.5, {}, env); const s1 = stock('Seau Delta');
Object.keys(g.cache).filter(k => /^fait_/.test(k)).forEach(k => { delete g.cache[k]; });   // le cache de 6 h est passé
r = compte('E', 'I8', id('Seau Delta'), 1.5, {}, env);
ok(() => st === null && s1 === 1.5 && r.ok && r.deja && mouv().length === nb + 1 && stock('Seau Delta') === 1.5, 'même envoi reçu deux fois, même après 6 h : une ligne, même stock');

/* 5. refusé clairement, jamais perdu en silence */
ok(() => !compte('E', 'I8', A, 'abc').ok && !compte('E', 'I8', A, -1).ok && !compte('E', 'I8', A, '').ok, 'nombre illisible : refusé (la saisie reste « À corriger » sur le téléphone)');

/* 6. J'ai fini */
ok(() => lire('X', 'pharmacie.etat').inventaire_mois === false, 'tant que personne n\'a dit « J\'ai fini » : inventaire du mois pas fait');
ecr('E', 'pharmacie.inventaire', {format: 2, inventaire: 'I3', fini: true, comptes: []}); ecr('E', 'pharmacie.inventaire', {format: 2, inventaire: 'I3', fini: true, comptes: []});
ok(() => { const l = g.feuilles.Pharmacie_inventaires.d.slice(1).filter(x => /inventaire I3/.test(x[7])); return l.length === 1 && l[0][5] === 2 && /Produit Alpha : compté 5, calculé 6/.test(l[0][6]); }, '« J\'ai fini » : une seule ligne, 2 produits, écarts écrits');
ok(() => lire('X', 'pharmacie.etat').inventaire_mois === true, 'inventaire du mois fait');

/* 7. un retiré est compté sous SON nom ; ce qu'il en reste s'affiche avec les retirés */
const vieux = eE.retires ? eE.retires[1] : {};
r = compte('E', 'I9', vieux.id, 2);
ok(() => r.ok && mouv().pop()[3] === vieux.nom && lire('X', 'pharmacie.etat').retires.find(x => x.id === vieux.id).stock === 2 && stock('Produit Alpha') === 5, 'produit retiré : compté sous son nom, le remplaçant ne bouge pas');
ok(() => G.pharmaProduits_().length === 59, 'toujours 59 produits : jamais un de plus');

/* 8. la photo arrive vraiment dans Drive, par l'action du socle */
r = ecr('E', 'photos.enregistrer', {_id: 'php_essai1', module: 'pharmacie', cle: 'a_ranger', ref: 'médicament pas reconnu', photo: {base64: Buffer.from('IMAGE').toString('base64'), type: 'image/jpeg', largeur: 10, hauteur: 10}});
ok(() => { const l = g.feuilles.Photos.d.slice(1).find(x => x[0] === 'php_essai1'); return r.ok && g.drive.fichiers[l[6]] && Buffer.from(g.drive.fichiers[l[6]].bytes).toString() === 'IMAGE' && l[4] === 'a_ranger'; }, 'photo « Je ne sais pas » : le fichier est dans Drive, la ligne dans « Photos »');

/* 9. une base d'avant (14 colonnes) : la colonne s'ajoute à droite, le décompte Horizon écrit des lignes à la bonne largeur */
const sh = g.feuilles.Pharmacie_mouvements; sh.d.forEach((l, i) => { sh.d[i] = l.slice(0, 14); }); compte('E', 'I10', A, 5);
ok(() => sh.d[0].length === 15 && sh.d[0][14] === 'Détail du comptage' && sh.d[0][13] === 'Id soin', 'colonne « Détail du comptage » à droite, rien de déplacé');
const vrai = sh.getRange; sh.getRange = (l, c, nl, nc) => { const x = vrai(l, c, nl, nc), sv = x.setValues; x.setValues = v => { if (v.some(y => y.length !== (nc || 1))) throw new Error('largeur des lignes ≠ plage'); return sv(v); }; return x; };
lignesHz = [{ref: 'hzV1', date: J(1), animal: '9901', produit: 'Produit Alpha', dose: '50 ml'}];
ok(() => G.pharmacieDecompter_().sorties === 1 && stock('Produit Alpha') === 4.5, 'décompte Horizon après l\'inventaire : toujours juste');
ok(() => !/€|\bprix\b/i.test(JSON.stringify([eE, lire('X', 'pharmacie.etat'), mouv()])), 'aucun prix');
/* 10. 2e passe : « Ajouter » le même jour seulement ; même produit deux fois ; pluriel ; vrais nombres */
const produitNeuf = nom => { ecr('X', 'pharmacie.produit', {nom, unite: 'flacon', contenance: 100, unite_contenance: 'ml', seuil: 1}); return id(nom); }, H = 36e5;
const golf = produitNeuf('Produit Golf'), hotel = produitNeuf('Produit Hotel'), t0 = Date.now() - 24 * H;
compte('E', 'J1', golf, 5, {}, {_id: 'phi_g1', _cree: t0, _envoi: Date.now()});
G.pharmaSortieSoin_({prenom: 'Elise'}, {ref: 'soin:G:1', produit_id: golf, quantite: 200, unite: 'ml', date: J(0), quand: new Date(Date.now() - 60000).toISOString(), animal: '9902', soin: 'G'});
const jm = J(-1).slice(8, 10) + '/' + J(-1).slice(5, 7), avantG = mouv().length;
r = compte('E', 'J1', golf, 6, {ajoute: true, compte_envoi: 'phi_g1', compte_le: t0});
ok(() => !r.ok && r.erreur === 'Ce comptage date du ' + jm + '. Recompte tout ce produit.' && stock('Produit Golf') === 3 && mouv().length === avantG, 'R3 : 5 comptés hier, 2 utilisés, « Ajouter » 1 aujourd\'hui → refusé, le stock reste 3 (pas 6)');
r = compte('E', 'J1', golf, 6, {ajoute: true, compte_envoi: 'pas_encore_recu', compte_le: Date.now() - 24 * H});
ok(() => !r.ok && /Recompte tout ce produit/.test(r.erreur), 'R3 : premier compte pas encore reçu : refusé aussi, d\'après l\'heure du téléphone');
ok(() => !compte('E', 'J1', golf, 6, {ajoute: true}).ok, 'R3 : ajout sans dire à quel comptage : refusé');
r = compte('E', 'J1', golf, 1, {recompte: true});
ok(() => r.ok && r.gros_ecarts.length === 1 && r.gros_ecarts[0].calcule === 3, 'R3 : nouveau comptage entier un autre jour : comparé au stock du jour (3), pas à celui d\'avant l\'inventaire');
r = compte('E', 'J1', golf, 4, {recompte: true}, {_id: 'phi_g4'});
r = compte('E', 'J1', golf, 5, {ajoute: true, compte_envoi: 'phi_g4', compte_le: Date.now()});
ok(() => r.ok && stock('Produit Golf') === 5, 'R3 : « Ajouter » le même jour marche toujours');
/* E7 : le champ « ajoute » oublié */
const kilo = produitNeuf('Produit Kilo'); compte('E', 'K1', kilo, 5, {}, {_id: 'phi_k1', _cree: t0, _envoi: Date.now()});
G.pharmaSortieSoin_({prenom: 'Elise'}, {ref: 'soin:K:1', produit_id: kilo, quantite: 200, unite: 'ml', date: J(0), quand: new Date(Date.now() - 60000).toISOString(), animal: '9902', soin: 'K'});
const nK = mouv().length, g2 = [{nb: 5, quantite: 5}, {nb: 1, quantite: 1}];
ok(() => [{compte_envoi: 'phi_k1'}, {compte_le: t0}, {ajoute: 'true', compte_envoi: 'phi_k1'}, {detail: g2}].every(x => /Recompte tout ce produit/.test(compte('E', 'K1', kilo, 6, x).erreur || '')) && mouv().length === nK && stock('Produit Kilo') === 3, 'E7 : ajout d\'un autre jour sans le champ « ajoute » : refusé, le stock reste 3 (pas 6)');
ok(() => compte('E', 'K1', kilo, 4, {detail: [{nb: 4, quantite: 4}]}).ok && stock('Produit Kilo') === 4 && compte('E', 'K1', kilo, 6, {detail: g2}).ok && stock('Produit Kilo') === 6, 'E7 : tout recompté = accepté ; plusieurs groupes le même jour = accepté');
const derMsg = () => messages().pop()[4];
compte('E', 'J2', hotel, 1); r = compte('E', 'J3', hotel, 5, {recompte: true});
ok(() => r.gros_ecarts.length === 1 && /Compté 5 flacons,/.test(derMsg()), 'R9 : « Compté 5 flacons » : ' + derMsg());
r = compte('E', 'J4', hotel, 1, {recompte: true}); ok(() => /Compté 1 flacon,/.test(derMsg()), 'R9 : « Compté 1 flacon »');
r = ecr('E', 'pharmacie.inventaire', {format: 2, inventaire: 'J5', comptes: [{id: hotel, nom: 'n', confirme: false, quantite: 9}, {id: hotel, nom: 'n', confirme: true, quantite: 2}, {id: hotel, nom: 'n', confirme: true, quantite: 3}]});
ok(() => r.ok && r.avertissements.join() === 'compté deux fois : Produit Hotel, garde le dernier' && stock('Produit Hotel') === 3 && r.a_ranger.length === 1, 'R6 : même produit deux fois dans un envoi : dit, et le dernier compte');
const nM = mouv().length, faux = [[], [4], {}, {n: 3}, true, false, 'abc', '3 flacons', '1e3', ' ', '-2'];
ok(() => faux.every(v => /Nombre illisible/.test(compte('E', 'J6', hotel, v).erreur || '')) && mouv().length === nM && stock('Produit Hotel') === 3, 'R9 : tableau, objet, vrai/faux, texte : refusés, jamais comptés 0');
ok(() => faux.every(v => !compte('E', 'J6', hotel, 3, {perimes: v}).ok) && !ecr('X', 'pharmacie.inventaire', {raison: 'x', comptes: [{id: hotel, quantite: []}]}).ok && mouv().length === nM, 'R9 : même règle pour les périmés et pour un vieux téléphone');
ok(() => compte('E', 'J6', hotel, '2,5').ok && stock('Produit Hotel') === 2.5, '« 2,5 » en texte reste un nombre');
console.log((ko ? 'ÉCHECS : ' + ko + ' · ' : '') + 'OK : ' + n + ' vérifications (inventaire V1 pharmacie, serveur).');
process.exit(ko ? 1 : 0);
