/* Inventaire des aliments (V1 « Rien de faux »), côté serveur et calcul : node tests/inv1_aliments_gs_test.js
   Le VRAI apps-script/Api.gs + Stocks.gs, services Google imités, données INVENTÉES. Le dernier « D » d'un nom = défaut corrigé :
   ces tests échouent sur le code d'avant (e61ded6). Tous les tests tournent, même après un échec. */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), F = require('./faux_google');
let bons = 0, rates = 0;
const t = (nom, f) => { try { f(); bons++; console.log('ok -', nom); } catch (e) { rates++; process.exitCode = 1; console.log('ECHEC -', nom, ':', String(e.message).split('\n')[0]); } };
const K = 'KEVINTESTANCIENLIEN1', L = 'LEATESTANCIENLIEN01';
function base() {
  const g = F.creer(); g.charger(['apps-script/Api.gs', 'apps-script/Stocks.gs']);
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'chauffeur', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  const racine = g.G.DriveApp.createFolder('racine'); g.G.DriveApp.getRootFolder = () => racine;
  let n = 0;
  g.inv = (lignes, plus = {}) => g.appel(L, 'stocks.inventaire', {_ecriture: true, _id: 'i' + (++n), _cree: Date.now(), _envoi: Date.now(), inventaire: 'inv1', lignes, ...plus});
  g.lignes = nom => { const d = g.feuilles[nom] ? g.feuilles[nom].d : [[]]; return d.slice(1).map(r => Object.fromEntries(d[0].map((h, i) => [h, r[i]]))); };
  g.photos = () => Object.values(g.drive.fichiers).filter(f => f.type === 'image/jpeg').length;
  return g;
}
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const hier = () => { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(17, 30, 0, 0); return d; };
const PHOTO = {base64: Buffer.from('image de test').toString('base64'), type: 'image/jpeg', largeur: 1600, hauteur: 1200, id: 'uidtelephone123'};   // forme exacte du socle : un « id » du téléphone
const silo = (r, id) => r.silos.find(s => s.id === id), couloir = (r, id) => r.couloirs.find(s => s.id === id);

/* --- défauts corrigés --- */
t('photo AVEC id = un vrai fichier Drive (jauge, front, bon) D', () => {
  const g = base();
  let r = g.appel(L, 'stocks.releve', {_ecriture: true, _id: 'a', id: 'silo8', valeur: 5000, unite: 'kg', kg: 5000, photo: PHOTO}); assert(r.ok, r.erreur);
  r = g.appel(L, 'stocks.couloir', {_ecriture: true, _id: 'b', id: 'silo4', longueurRestante: 20, hauteurFront: 3, photo: PHOTO}); assert(r.ok, r.erreur);
  r = g.appel(L, 'stocks.bon', {_ecriture: true, _id: 'c', id: 'silo8', date: iso(new Date()), valeur: 8, unite: 't', kg: 8000, photo: PHOTO}); assert(r.ok, r.erreur);
  assert.strictEqual(g.photos(), 3, 'fichiers Drive');
  for (const n of ['Stocks_releves', 'Stocks_releves_couloirs', 'Bons_livraison_photos']) assert(g.drive.fichiers[g.lignes(n)[0].photo_id], n + ' : photo_id = ' + g.lignes(n)[0].photo_id);
});
t('chiffre lu = un nombre ou vide, jamais « [object Object] » ; un chiffre tapé n\'est pas « lu » D', () => {
  const g = base(), env = (id, c) => g.appel(L, 'stocks.bon', {_ecriture: true, _id: id, id: 'silo8', date: iso(new Date()), kg: 8000, raison: 'x', chiffreLu: c});
  env('a', {nombre: 8000, lu: 8000, texte: '8000', confiance: 80, corrige: false}); env('b', {nombre: 8000, lu: null, texte: ''}); env('c', null); env('d', {nombre: null, lu: null}); env('e', 7990);
  assert.deepStrictEqual(g.lignes('Bons_livraison_photos').map(x => x.chiffre_lu), [8000, '', '', '', 7990]);
});
t('ZeoBooster en sacs, plus au même emplacement que le soja ; une ancienne liste enregistrée aussi D', () => {
  const g = base(), D = g.executer('JSON.parse(JSON.stringify(STOCKS_DEFAUTS))');
  const z = D.silos.find(s => s.id === 'silo9v2'); assert.strictEqual(z.mesure, 'sacs'); assert(!/silo|vis/i.test(z.nom));
  const vieux = {silos: [{id: 'silo8', nom: 'Mon silo 8', codes: ['A027'], capacite_kg: 9000, mesure: 'kg'}, {id: 'silo9v2', nom: 'Silo 9 (vis 2) – ZeoBooster', codes: ['A123'], mesure: 'kg', fournisseur: 'Vitalac', delai_livraison_j: 6}]};
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "stocks.reglages", ' + JSON.stringify(JSON.stringify(vieux)) + ', "", "stocks", 45000)');
  const r = g.appel(L, 'stocks.etat', {}); assert(r.ok, r.erreur);
  assert.strictEqual(silo(r, 'silo9v2').mesure, 'sacs'); assert(!/vis 2/.test(silo(r, 'silo9v2').nom)); assert.strictEqual(silo(r, 'silo9v2').delai_livraison_j, 6, 'réglage de Kevin gardé');
  assert.strictEqual(silo(r, 'silo8').capacite_kg, 9000); assert.strictEqual(silo(r, 'silo8').nom, 'Mon silo 8');
});
t('ancienne liste de silos enregistrée = nouveaux aliments visibles, et comptables D', () => {
  const g = base();
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "stocks.reglages", ' + JSON.stringify(JSON.stringify({silos: [{id: 'silo8', nom: 'S8', codes: ['A027']}]})) + ', "", "stocks", 45000)');
  const r = g.appel(L, 'stocks.etat', {});
  assert.deepStrictEqual(['paille_broyee', 'foin_broye', 'foin_rgi', 'vitacarte_taries'].map(i => (silo(r, i) || {codes: []}).codes[0]), ['A134', 'A133', 'A129', 'A117']);
  assert(g.inv([{id: 'paille_broyee', valeur: 6, unite: 'bottes'}]).ok);
});
t('stocks calculés : aucune ligne vide avant l\'inventaire, une ligne avec des kilos après D', () => {
  const g = base(); g.appel(L, 'stocks.etat', {});
  assert.strictEqual(g.lignes('Stocks_calcules').length, 0, 'lignes sans aucun kilo');
  const r = g.inv([{id: 'silo8', valeur: 5, unite: 't'}]); assert(r.ok, r.erreur);
  const c = g.lignes('Stocks_calcules'); assert.strictEqual(c.length, 1); assert.deepStrictEqual([c[0].id_stock, c[0].stock_calcule_kg, c[0].releve_kg], ['silo8', 5000, 5000]);
});
t('onglet plein (1 000 lignes) : l\'écran des stocks marche encore D', () => {
  const g = base(); g.executer('stocksOnglet_("Stocks_alertes", ["date_heure", "id", "niveau", "type", "texte"])');
  const sh = g.feuilles.Stocks_alertes; let max = 1000; while (sh.d.length < 1000) sh.d.push(['', 'x', '', '', '']);
  const gr = sh.getRange; sh.getMaxRows = () => max; sh.insertRowsAfter = (a, n) => { max += n; };
  sh.getRange = (r, c, nr = 1, nc = 1) => { if (r + nr - 1 > max) throw new Error('coordonnées en dehors de la feuille'); return gr(r, c, nr, nc); };
  const r = g.appel(L, 'stocks.etat', {}); assert(r.ok, r.erreur); assert(sh.d.length > 1000);
});
t('relevé compté hier, reçu aujourd\'hui = daté d\'hier (ancienne action aussi) D', () => {
  const g = base(), h = hier();
  const r = g.appel(L, 'stocks.releve', {_ecriture: true, _id: 'a', _cree: +h, _envoi: Date.now(), id: 'silo8', valeur: 5000, unite: 'kg', kg: 5000, raison: 'x'}); assert(r.ok, r.erreur);
  assert.strictEqual(g.lignes('Stocks_releves')[0].Date, iso(h));
});

/* --- inventaire --- */
t('ZeoBooster 4 sacs et demi, poids inconnu = « 4 sacs » gardés, pas de kg inventé', () => {
  const g = base(), r = g.inv([{id: 'silo9v2', valeur: 4, unite: 'sacs', entame: 0.5, source: 'tapé'}]); assert(r.ok, r.erreur);
  const x = g.lignes('Stocks_releves')[0]; assert.deepStrictEqual([x.valeur, x.unite, x.kg, x.entame, x.source, x.inventaire, x['Prénom']], [4, 'sacs', '', 0.5, 'tapé', 'inv1', 'Léa']);
  const s = silo(r, 'silo9v2'); assert.deepStrictEqual([s.dernierCompte.valeur, s.dernierCompte.kg, s.stockCalcule, s.joursRestants, s.compteSemaine], [4, null, null, null, true]);
  assert(r.silos.every(x => !x.releveSemaine || x.dernierReleve), 'téléphone pas à jour (0.6.4) : « relevé » sans kilos le ferait tomber en erreur');
  assert.deepStrictEqual(r.sans_poids, ['silo9v2']); assert.deepStrictEqual(r.ecarts, []);
});
t('le jour où Kevin saisit le poids du sac, le comptage déjà fait donne des kilos', () => {
  const g = base(); g.inv([{id: 'silo9v2', valeur: 4, unite: 'sacs', entame: 0.5}]);
  const R = g.appel(K, 'stocks.etat', {}).reglages; R.silos.find(s => s.id === 'silo9v2').poids_sac_kg = 20; R.silos.find(s => s.id === 'paille_broyee').mesure = 'bottes'; R.silos.find(s => s.id === 'paille_broyee').poids_botte_kg = 300;
  const r = g.appel(K, 'stocks.reglages', {_ecriture: true, _id: 'r', reglages: R}); assert(r.ok, r.erreur);
  assert.strictEqual(silo(r, 'silo9v2').stockCalcule, 90); assert.deepStrictEqual([silo(r, 'paille_broyee').mesure, silo(r, 'paille_broyee').poids_botte_kg], ['bottes', 300]);
  assert.strictEqual(silo(g.inv([{id: 'paille_broyee', valeur: 2, unite: 'bottes'}]), 'paille_broyee').stockCalcule, 600);
});
t('un comptage en sacs après un relevé en kilos : l\'ancien chiffre en kilos ne reste pas affiché', () => {
  const g = base(), h = hier(); g.inv([{id: 'silo9v2', valeur: 800, unite: 'kg'}], {_cree: +h});
  const s = silo(g.inv([{id: 'silo9v2', valeur: 4, unite: 'sacs'}]), 'silo9v2'); assert.strictEqual(s.stockCalcule, null); assert.strictEqual(s.dernierReleve, null);
});
t('silo 4 en mètres sans hauteur = gardé ; silo 2 sans largeur aussi ; ce qui manque est dit', () => {
  const g = base(), r = g.inv([{id: 'silo4', valeur: 12, unite: 'm'}, {id: 'silo2', valeur: 30, unite: 'm', hauteur: 2.5}]); assert(r.ok, r.erreur);
  assert.deepStrictEqual(g.lignes('Stocks_releves_couloirs').map(x => [x.id_silo, x.longueur_restante_m, x.hauteur_front_m, x.source, x.inventaire]), [['silo4', 12, '', 'tapé', 'inv1'], ['silo2', 30, 2.5, 'tapé', 'inv1']]);
  assert.deepStrictEqual([couloir(r, 'silo4').releve.longueurRestante, couloir(r, 'silo4').releve.tMs, couloir(r, 'silo4').releve.manque], [12, null, ['hauteur du front']]);
  assert.deepStrictEqual(couloir(r, 'silo2').releve.manque, ['largeur', 'densité']);
  const r2 = g.inv([{id: 'silo4', valeur: 12, unite: 'm', hauteur: 3}]); assert.strictEqual(couloir(r2, 'silo4').releve.tMs, 74.5);
});
t('compté hier, reçu aujourd\'hui = daté d\'hier, à l\'heure du geste ; horloge du téléphone fausse = pareil', () => {
  const g = base(), h = hier(); g.inv([{id: 'silo8', valeur: 5, unite: 't'}], {_cree: +h});
  assert.strictEqual(g.lignes('Stocks_releves')[0].Date, iso(h)); assert(Math.abs(g.lignes('Stocks_releves')[0].Horodatage - h) < 5000);
  const faux = 40 * 864e5; g.inv([{id: 'kaolin', valeur: 1, unite: 't'}], {_cree: +h - faux, _envoi: Date.now() - faux});
  assert.strictEqual(g.lignes('Stocks_releves')[1].Date, iso(h)); assert(!/vérifier/.test(g.lignes('Stocks_releves')[1].mots));
});
t('geste de plus de 7 jours ou dans le futur = date du jour, « date à vérifier »', () => {
  const g = base(); g.inv([{id: 'silo8', valeur: 5, unite: 't'}], {_cree: Date.now() - 9 * 864e5}); g.inv([{id: 'kaolin', valeur: 5, unite: 't'}], {_cree: Date.now() + 864e5, _envoi: undefined});
  assert.deepStrictEqual(g.lignes('Stocks_releves').map(x => [x.Date, x.mots.split(' · ')[0]]), [[iso(new Date()), 'date à vérifier'], [iso(new Date()), 'date à vérifier']]);
});
t('même envoi reçu deux fois = même stock, même si le serveur a oublié le premier', () => {
  const g = base(), d = {_ecriture: true, _id: 'X', _cree: Date.now(), inventaire: 'i', lignes: [{id: 'silo8', valeur: 5, unite: 't'}]};
  const a = g.appel(L, 'stocks.inventaire', d); assert(g.appel(L, 'stocks.inventaire', d).doublon); assert.strictEqual(g.lignes('Stocks_releves').length, 1);
  Object.keys(g.cache).filter(k => /^fait_/.test(k)).forEach(k => delete g.cache[k]);
  assert.strictEqual(silo(g.appel(L, 'stocks.inventaire', d), 'silo8').stockCalcule, silo(a, 'silo8').stockCalcule);
});
t('une ligne fausse = rien d\'écrit du tout, et le message dit laquelle', () => {
  const g = base();
  for (const [l, re] of [[{id: 'silo8', valeur: 50, unite: 't'}, /capacité/], [{id: 'inconnu', valeur: 1, unite: 'kg'}, /inconnu/], [{id: 'silo8', valeur: 'deux', unite: 't'}, /nombre/], [{id: 'silo8', valeur: 2, unite: 'seaux'}, /unité/], [{id: 'silo8', valeur: -1, unite: 't'}, /nombre/], [{id: 'kaolin', valeur: 50, unite: 'pct'}, /capacité/]]) {
    const r = g.inv([{id: 'silo_prepa', valeur: 1, unite: 't'}, l]); assert(!r.ok && re.test(r.erreur), JSON.stringify(l) + ' → ' + r.erreur);
  }
  assert(!g.inv([]).ok); assert(!g.inv([{id: 'silo8', valeur: 1, unite: 't'}, {id: 'silo8', valeur: 2, unite: 't'}]).ok);
  assert.strictEqual(g.lignes('Stocks_releves').length, 0);
});
t('gros écart : plus de 20 % ET une unité entière ; rien au premier inventaire', () => {
  const g = base(), h = hier();
  assert.deepStrictEqual(g.inv([{id: 'silo8', valeur: 5, unite: 't'}, {id: 'silo4', valeur: 30, unite: 'm', hauteur: 3}], {_cree: +h}).ecarts, [], 'premier inventaire');
  assert.deepStrictEqual(g.inv([{id: 'silo8', valeur: 4.1, unite: 't'}, {id: 'silo4', valeur: 26, unite: 'm', hauteur: 3}]).ecarts, [], '18 % et 13 %');
  const r = g.inv([{id: 'silo8', valeur: 3, unite: 't'}, {id: 'silo4', valeur: 10, unite: 'm', hauteur: 3}]);
  assert.deepStrictEqual(r.ecarts.map(e => [e.id, e.unite, e.attendu, e.gros]), [['silo8', 'kg', 5000, true], ['silo4', 't MS', 186.3, true]], 'comparé au calcul, pas au comptage d\'avant du même jour');
  const e = (a, q) => g.executer('stocksEcartInventaire_(' + JSON.stringify(a) + ',' + JSON.stringify(q) + ')');
  const o = {dernierReleve: {date: '2026-01-01'}, stockCalcule: 40, poids_sac_kg: 20};
  assert.strictEqual(e(o, {jour: '2026-01-02', valeur: 1, unite: 'sacs', entame: 0.5}).gros, false, '25 %, mais un demi-sac'); assert.strictEqual(e(o, {jour: '2026-01-02', valeur: 1, unite: 'sacs', entame: 0}).gros, true);
});
/* --- assemblage : gros écart dit au valideur, comme pour la pharmacie --- */
function avecSante() { const g = base(); g.charger(['apps-script/Sante.gs']); g.feuilles.Personnes.appendRow(['Xavier', 'salarie', '', 'oui', 'test']); delete g.cache.personnes_v04; g.messages = () => g.lignes('Messages'); return g; }
t('gros écart confirmé : UN message dans l\'appli à Xavier, au nom de la personne ; ni au premier inventaire, ni pour un compte juste, ni deux fois', () => {
  const g = avecSante(); g.inv([{id: 'silo8', valeur: 5, unite: 't'}, {id: 'silo4', valeur: 30, unite: 'm', hauteur: 3}], {_cree: +hier()});
  assert.strictEqual(g.messages().length, 0, 'premier inventaire'); g.inv([{id: 'silo8', valeur: 4.5, unite: 't'}]); assert.strictEqual(g.messages().length, 0, '10 %');
  const r = g.inv([{id: 'silo8', valeur: 3, unite: 't', recompte: true}]); assert.deepStrictEqual(r.prevenus, ['Xavier']);
  let m = g.messages(); assert.strictEqual(m.length, 1); assert.strictEqual(m[0].De, 'Léa'); const txt = Object.values(m[0]).join(' ');
  assert(/Xavier/.test(txt) && /Stocks, inventaire : Silo 8/.test(txt) && /Compté 3 tonnes \(3000 kg\), l'appli calculait 5000 kg/.test(txt) && /Recompté : c'est bien ça/.test(txt), txt);
  assert.deepStrictEqual(g.inv([{id: 'silo8', valeur: 3, unite: 't', recompte: true}]).prevenus, []); assert.strictEqual(g.messages().length, 1, 'même compte renvoyé');
  g.inv([{id: 'silo8', valeur: 4.9, unite: 't'}]); m = g.messages(); assert.strictEqual(m.length, 2); assert(/Ce n'est plus un gros écart/.test(Object.values(m[1]).join(' ')));
  g.inv([{id: 'silo4', valeur: 10, unite: 'm', hauteur: 3}]); m = g.messages(); assert.strictEqual(m.length, 3); assert(/10 mètres \([\d,]+ t MS\)/.test(Object.values(m[2]).join(' ')) && /Pas recompté/.test(Object.values(m[2]).join(' ')), Object.values(m[2]).join(' '));
  assert.strictEqual(g.boite.length, 0, 'aucun mail');
});
t('le valideur qui compte ne s\'écrit pas à lui-même ; sans Sante.gs, le comptage est gardé quand même', () => {
  const g = avecSante(); g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "sante.valideurs", "Léa", "", "sante")'); g.inv([{id: 'silo8', valeur: 5, unite: 't'}], {_cree: +hier()});
  let r = g.inv([{id: 'silo8', valeur: 3, unite: 't', recompte: true}]); assert(r.ok && r.ecarts.length === 1 && !r.prevenus.length); assert.strictEqual(g.messages().length, 0);
  const h = base(); h.inv([{id: 'silo8', valeur: 5, unite: 't'}], {_cree: +hier()}); r = h.inv([{id: 'silo8', valeur: 3, unite: 't'}]); assert(r.ok && r.ecarts.length === 1 && !r.prevenus.length);
});
t('aliment en sacs compté en kilos : « 1 unité entière » reste 1 sac', () => {
  const g = base(), e = v => g.executer('stocksEcartInventaire_(' + JSON.stringify({dernierReleve: {date: '2026-01-01'}, stockCalcule: 40, mesure: 'sacs', poids_sac_kg: 25}) + ',' + JSON.stringify({jour: '2026-01-02', valeur: v, unite: 'kg'}) + ').gros');
  assert.strictEqual(e(20), false, '20 kg de moins, un sac = 25 kg'); assert.strictEqual(e(10), true);
});
t('photo de l\'inventaire : gardée par photos.enregistrer, retrouvée par son numéro dans la ligne', () => {
  const g = base(); const r = g.appel(L, 'photos.enregistrer', {_ecriture: true, _id: 'photo77', module: 'stocks', cle: 'stocks_inventaire', ref: 'silo8 inv1', photo: PHOTO}); assert(r.ok && g.drive.fichiers[r.fichier]);
  g.inv([{id: 'silo8', valeur: 5, unite: 't', photo: 'photo77'}]);
  const l = g.lignes('Stocks_releves')[0]; assert(g.drive.fichiers[g.lignes('Photos').find(p => p.Id === l.photo_id)['Fichier Drive']]);
});
t('onglet plus ancien (12 colonnes) : les colonnes en plus se posent à droite, rien ne bouge', () => {
  const g = base(), T = ['Horodatage', 'Date', 'Prénom', 'id_stock', 'code_ferme', 'valeur', 'unite', 'kg', 'photo_id', 'raison_sans_photo', 'choix_exemple', 'chiffre_lu'];
  g.executer('ongletApi_("Stocks_releves", ' + JSON.stringify(T) + ')'); const sh = g.feuilles.Stocks_releves; sh.largeur(12);
  const vieille = [hier(), iso(hier()), 'Léa', 'silo8', 'A027', '5000', 'kg', 5000, '', 'x', '', '']; sh.d.push(vieille.slice());
  const r = g.inv([{id: 'kaolin', valeur: 1, unite: 't'}]); assert(r.ok, r.erreur);
  assert.deepStrictEqual(sh.d[0], T.concat(['entame', 'source', 'mots', 'inventaire'])); assert.deepStrictEqual(sh.d[1].slice(0, 12), vieille); assert.strictEqual(silo(r, 'silo8').stockCalcule, 5000);
});
t('« J\'ai fini » : une ligne au journal, rien dans les relevés ; mots dictés jamais pris pour une formule', () => {
  const g = base(), r = g.inv([], {fini: true, comptes: 5, pas_comptes: 9}); assert(r.ok, r.erreur); assert(g.journal().some(l => /inventaire fini/.test(l.join(' ')) && /5 aliment/.test(l.join(' '))));
  g.inv([{id: 'silo8', valeur: 1, unite: 't', source: 'dit', mots: '=IMPORTXML("x")'}]); assert.strictEqual(g.lignes('Stocks_releves')[0].mots[0], "'");
});
t('droits : stocks décochés par Kevin = refusé', () => { const g = base(); g.executer('ecrireDroitApi_("Léa", "stocks", false)'); assert(/accès/.test(g.inv([{id: 'silo8', valeur: 1, unite: 't'}]).erreur)); });

/* --- téléphone : fonctions pures --- */
global.window = global; global.localStorage = {getItem() { return null; }, setItem() {}}; require('../modules/stocks.js');
const M = global.ARVORIK.modules.stocks.moteur;
t('téléphone : la case reçoit un nombre ou rien, la photo part sans son id D', () => {
  assert.deepStrictEqual(M.chiffrePhoto({nombre: 7750, lu: 7750, texte: '7750'}), {nombre: 7750, lu: 7750}); assert.deepStrictEqual(M.chiffrePhoto({nombre: null, lu: null}), {nombre: null, lu: null}); assert.deepStrictEqual(M.chiffrePhoto(null), {nombre: null, lu: null});
  assert(!('id' in M.photoAEnvoyer(PHOTO)) && M.photoAEnvoyer(PHOTO).base64);
});
t('téléphone : « douze », « 3x », sacs à virgule = refusés avec une phrase claire ; « 1 200,5 » = 1200,5', () => {
  const E = M.calculer({}, {}, iso(new Date())), O = M.objetsInventaire(E), c = (id, l) => M.controlerLigne(O.find(x => x.id === id), l, E, iso(new Date()));
  for (const v of ['', 'douze', '3x', '-2']) assert(c('silo8', {v, u: 'kg'}).err, v);
  assert(/virgule/.test(c('silo9v2', {v: '4,5', u: 'sacs'}).err)); assert(/unité/.test(c('foin_broye', {v: '3'}).err)); assert(/contenir/.test(c('silo8', {v: '20', u: 't'}).err));
  assert.strictEqual(c('silo8', {v: '1 200,5', u: 'kg'}).q.valeur, 1200.5); assert.strictEqual(c('silo4', {v: '12'}).q.unite, 'm');
});
/* --- 2e passe : un comptage vaut pour l'INSTANT où il est fait --- */
const J2 = '2026-03-04', H = (h, j = J2) => +new Date(j + 'T' + h + ':00'), LEND = '2026-03-05';
/* base à horloge réglable ; mel(heure | '', kg) : mélangeuse notée (avec Chargements si l'heure est connue) ; camion(kg) : fichier du soir, sans heure */
function jour(codeId = 'silo8', code = 'A027') {
  const g = base(); g.G.HORLOGE = {t: H('07:00')}; let n = 0; const liv = [];
  g.executer('Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(HORLOGE.t); } static now() { return HORLOGE.t; } };');
  g.G.stocksLivraisons_ = () => ({fichier: null, lignes: liv.map(x => ({...x})), erreur: ''});
  g.executer('ongletApi_("Consommations_jour", ["date", "code_ferme", "kg_brut_charge", "id_chargement", "date_maj"]); ongletApi_("Chargements", ["date", "heure", "type", "id_chargement", "code_ferme", "fin_chargement"])');
  g.a = h => { g.G.HORLOGE.t = H(h); return g; };
  g.mel = (h, kg, note, j = J2) => { const id = 'C' + (++n); g.feuilles.Consommations_jour.d.push([j, code, kg, id, note || j + ' ' + (h || '06:00') + ':00']); if (h) { g.feuilles.Chargements.d.push([j, h, 'aliment', id + '#1', code, '']); g.feuilles.Chargements.d.push([j, '23:59', 'fin', id + '#fin', '', h]); } };
  g.camion = (kg, j = J2) => liv.push({date: j, code, kg});
  g.compte = (kg, avant, plus = {}) => { const r = g.appel(L, 'stocks.inventaire', {_ecriture: true, _id: 'n' + (++n), _cree: g.G.HORLOGE.t, _envoi: g.G.HORLOGE.t, inventaire: 'i', lignes: [{id: codeId, valeur: kg, unite: 'kg', avant}], ...plus}); assert(r.ok, r.erreur); return r; };
  g.stock = (h, j) => { g.G.HORLOGE.t = H(h, j); const r = g.appel(L, 'stocks.etat', {}); assert(r.ok, r.erreur); return silo(r, codeId); };
  return g;
}
t('R1 : 8 000 kg comptés après un camion de 5 000 et une ration de 500 = 8 000 affichés D', () => {
  const g = jour(); g.mel('', 500); g.camion(5000); g.a('10:00');
  assert.strictEqual(silo(g.compte(8000, {melangeuse: 'oui', camion: 'oui'}), 'silo8').stockCalcule, 8000); assert.strictEqual(g.stock('22:00').stockCalcule, 8000); assert.strictEqual(g.stock('07:00', LEND).stockCalcule, 8000);
});
t('R1 : ancien téléphone, sans réponse : ce qui était déjà noté est dans le nombre compté D', () => {
  const g = jour(); g.mel('', 500); g.camion(5000); g.a('10:00');
  const r = g.appel(L, 'stocks.releve', {_ecriture: true, _id: 'v', id: 'silo8', valeur: 8000, unite: 'kg', kg: 8000, raison: 'x'}); assert.strictEqual(silo(r, 'silo8').stockCalcule, 8000);
});
t('R1 : heures connues → tout seul, sans réponse : avant = déjà compté, après = retiré ou ajouté D', () => {
  const g = jour(); g.mel('08:00', 500); g.a('10:00'); assert.strictEqual(silo(g.compte(8000), 'silo8').stockCalcule, 8000);
  g.a('15:00'); g.mel('15:00', 300); assert.strictEqual(g.stock('15:05').stockCalcule, 7700);
  g.a('16:00'); let r = g.appel(L, 'stocks.bon', {_ecriture: true, _id: 'b', _cree: H('16:00'), _envoi: H('16:00'), id: 'silo8', date: J2, valeur: 1500, unite: 'kg', kg: 1500, raison: 'x'}); assert(r.ok, r.erreur); assert.strictEqual(silo(r, 'silo8').stockCalcule, 9200);
  g.camion(1500); assert.strictEqual(g.stock('22:00').stockCalcule, 9200, 'le fichier du soir remplace le bon et garde son heure');
  const h = jour(); h.a('09:00'); h.appel(L, 'stocks.bon', {_ecriture: true, _id: 'b', _cree: H('09:00'), _envoi: H('09:00'), id: 'silo8', date: J2, valeur: 1500, unite: 'kg', kg: 1500, raison: 'x'});
  h.a('10:00'); h.compte(8000); h.camion(1500); assert.strictEqual(h.stock('22:00').stockCalcule, 8000, 'camion avant le comptage');
});
t('R1 : mélangeuse finie dans l\'appli pendant ou après le comptage : c\'est l\'heure de la pesée de l\'aliment qui compte', () => {
  const g = jour(); g.a('08:10'); g.compte(5000, {melangeuse: 'non'}); g.mel('08:00', 400, J2 + ' 08:40:00'); assert.strictEqual(g.stock('08:45').stockCalcule, 5000, 'déjà sorti à 8 h 00');
  g.mel('08:20', 100, J2 + ' 08:40:00'); assert.strictEqual(g.stock('08:46').stockCalcule, 4900);
});
t('R1 : « Non » : la mélangeuse et le camion déjà notés ne bougent pas le stock aujourd\'hui, ils comptent demain', () => {
  const g = jour(); g.mel('', 500); g.camion(1000); g.a('07:00'); const s = silo(g.compte(6000, {melangeuse: 'non', camion: 'non'}), 'silo8');
  assert.deepStrictEqual([s.stockCalcule, s.attenteJour], [6000, {livre: 1000, sorti: 500}]); assert.strictEqual(g.stock('07:00', LEND).stockCalcule, 6500);
});
t('R1 : « Oui », puis une 2e mélangeuse sans heure : notée avant = comptée, notée après = retirée', () => {
  const g = jour(); g.mel('', 500); g.a('10:00'); assert.strictEqual(silo(g.compte(6000, {melangeuse: 'oui'}), 'silo8').stockCalcule, 6000); g.mel('', 300, J2 + ' 17:00:00'); assert.strictEqual(g.stock('18:00').stockCalcule, 5700);
});
t('R1 : « Oui », puis la mélangeuse du matin notée le soir sans heure : pas retirée une 2e fois D', () => { const g = jour(); g.a('10:00'); g.compte(6000, {melangeuse: 'oui'}); g.mel('', 500, J2 + ' 19:00:00'); assert.strictEqual(g.stock('20:00').stockCalcule, 6000); });
t('R1 : gros écart, même règle : deux comptages justes faits le soir = aucun message ; un vrai manque = dit D', () => {
  const h = jour(); h.charger(['apps-script/Sante.gs']); h.feuilles.Personnes.appendRow(['Xavier', 'salarie', '', 'oui', 'test']); delete h.cache.personnes_v04;
  h.mel('', 500, '2026-03-02 09:00:00', '2026-03-02'); h.mel('', 500, '2026-03-03 09:00:00', '2026-03-03'); h.mel('', 500, J2 + ' 09:00:00');
  h.G.HORLOGE.t = H('18:00', '2026-03-02'); h.compte(3400, {melangeuse: 'oui'}); h.a('18:00'); let r = h.compte(2400, {melangeuse: 'oui'}); assert.deepStrictEqual([r.ecarts, r.prevenus], [[], []]);
  h.a('19:00'); r = h.compte(1200, {melangeuse: 'oui'}); assert.deepStrictEqual(r.ecarts.map(e => e.attendu), [2400]); assert.deepStrictEqual(r.prevenus, ['Xavier']);
});
t('R1 : silos en mètres : même règle (tonnes juste après = tonnes mesurées) D', () => {
  const g = jour('silo4', 'A130'); g.mel('', 4000); g.a('10:00');
  const r = g.appel(L, 'stocks.inventaire', {_ecriture: true, _id: 'm', inventaire: 'i', lignes: [{id: 'silo4', valeur: 20, unite: 'm', hauteur: 3, avant: {melangeuse: 'oui'}}]}); assert.strictEqual(couloir(r, 'silo4').calc1, couloir(r, 'silo4').releve.tMs);
});
t('R1 : 200 cas au hasard, heure de comptage variable : affiché juste après = compté ; le soir et le lendemain = la vérité D', () => {
  let x = 4242; const al = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, ri = (a, b) => a + Math.floor(al() * (b - a + 1)), hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  let apresJour = 0;
  for (let k = 0; k < 200; k++) {
    const g = jour('kaolin', 'A135'), m0 = ri(6 * 60, 20 * 60), kg = ri(0, 9000); let vrai = kg, vraiDemain = kg; const plusTard = [];
    if (al() < .5) { g.G.HORLOGE.t = H('08:00', '2026-03-02'); g.compte(ri(0, 9000), {melangeuse: 'oui'}); g.mel('08:00', ri(50, 500), '', '2026-03-03'); }   // un comptage d'avant ne change rien
    for (let i = ri(0, 2); i > 0; i--) { const m = ri(5 * 60, 22 * 60), q = ri(50, 900); if (m <= m0) g.mel(hm(m), q); else { plusTard.push([m, () => g.mel(hm(m), q)]); vrai -= q; vraiDemain -= q; } }   // mélangeuses à heure connue
    const flou = ri(0, 3), qf = ri(50, 900), rep = ['oui', 'non', '', 'oui'][flou]; if (al() < .6) { g.mel('', qf, J2 + ' 05:00:00'); if (rep === 'non') vraiDemain -= qf; }
    const cam = al() < .4, qc = ri(1000, 5000), rc = al() < .5 ? 'oui' : 'non'; if (cam) { g.camion(qc); if (rc === 'non') vraiDemain += qc; }
    g.a(hm(m0)); const s = silo(g.compte(kg, {melangeuse: rep, camion: cam ? rc : ''}), 'kaolin'); assert.strictEqual(s.stockCalcule, kg, `cas ${k}, ${hm(m0)} : compté ${kg}, affiché ${s.stockCalcule}`);
    plusTard.sort((a, b) => a[0] - b[0]).forEach(p => p[1]()); if (plusTard.length) apresJour++;
    assert.strictEqual(g.stock('23:00').stockCalcule, Math.max(0, vrai), 'cas ' + k + ', le soir'); assert.strictEqual(g.stock('06:00', LEND).stockCalcule, Math.max(0, vraiDemain), 'cas ' + k + ', le lendemain');
  }
  assert(apresJour > 40);
});
t('R8 : aliment renvoyé après la perte du cache : une seule ligne, un seul message, même stock ; bon aussi D', () => {
  const g = base(), d = {_ecriture: true, _id: 'X', _cree: Date.now(), inventaire: 'i', lignes: [{id: 'silo8', valeur: 5, unite: 't'}, {id: 'silo4', valeur: 12, unite: 'm'}]}, b = {_ecriture: true, _id: 'B', _cree: Date.now(), id: 'silo8', date: iso(new Date()), valeur: 3, unite: 't', kg: 3000, raison: 'x'};
  const oubli = () => Object.keys(g.cache).filter(k => /^fait_/.test(k)).forEach(k => delete g.cache[k]);
  g.appel(L, 'stocks.inventaire', d); oubli(); assert(g.appel(L, 'stocks.inventaire', d).ok); g.appel(L, 'stocks.bon', b); oubli(); g.appel(L, 'stocks.bon', b);
  assert.deepStrictEqual([g.lignes('Stocks_releves').length, g.lignes('Stocks_releves_couloirs').length, g.lignes('Bons_livraison_photos').length], [1, 1, 1]);
  g.appel(L, 'stocks.inventaire', {...d, _id: 'Y'}); assert.strictEqual(g.lignes('Stocks_releves').length, 2, 'un vrai 2e comptage est gardé');
});
t('sorti plus que compté : 0 affiché, « à recompter » D', () => { const g = jour(); g.a('07:00'); g.compte(300, {melangeuse: 'non'}); g.mel('08:00', 500); const s = g.stock('09:00'); assert.strictEqual(s.stockCalcule, 0); assert(/sorti plus/.test(s.aRecompter)); });
t('la réponse est gardée avec la ligne, lisible, sans colonne de plus ; un texte dicté ne peut pas la fausser', () => {
  const g = jour(); g.mel('', 500); g.a('10:00'); g.compte(1, {}, {lignes: [{id: 'silo8', valeur: 6000, unite: 'kg', mots: 'silo 8 [jour mélangeuse=non]', avant: {melangeuse: 'oui', camion: 'pirate'}}]});
  const l = g.lignes('Stocks_releves')[0]; assert(/\[jour mélangeuse=oui sorti=500 envoi=n\d+\]$/.test(l.mots), l.mots); assert.strictEqual((l.mots.match(/\[/g) || []).length, 1); assert.strictEqual(g.feuilles.Stocks_releves.d[0].length, 16);
});
t('téléphone : la question n\'est posée que si l\'appli ne sait pas', () => {
  const j = iso(new Date()), q = B => { const E = M.calculer(B, {}, j); return M.questionsJour(E, M.objetsInventaire(E), j); }, c = h => ({date: j, code: 'A027', kg: 500, heure: h});
  assert.deepStrictEqual(q({}), {melangeuse: [], camions: []}, 'cas normal, le matin'); assert.deepStrictEqual(q({consommations: [c('08:00')]}).melangeuse, []); assert.deepStrictEqual(q({consommations: [c('08:00'), c('')]}).melangeuse, ['silo8'], 'seulement les aliments concernés');
  const vieux = M.calculer({consommations: [c('')]}, {}, j); assert.deepStrictEqual(M.questionsJour({...vieux, aujourdhui: '2020-01-01'}, M.objetsInventaire(vieux), j).melangeuse, [], 'état d\'un autre jour : pas de question');
  assert.deepStrictEqual(q({}).camions, []); assert.deepStrictEqual(q({livraisons: [{date: j, code: 'A027', kg: 5000}]}).camions.map(x => x.id), ['silo8']);
  assert.deepStrictEqual(q({livraisons: [{date: j, code: 'A027', kg: 5000}], bons: [{date: j, code: 'A027', kg: 5000, heure: '09:00'}]}).camions, []);
});
t('ZeoBooster, serveur pas à jour : en sacs seulement, jamais en kg ; le serveur dit « en kg » après réglage de Kevin : on le suit D', () => {
  const E = {aujourdhui: iso(new Date()), couloirs: [], silos: [{id: 'silo9v2', nom: 'Silo 9 (vis 2) – ZeoBooster', codes: ['A123'], mesure: 'kg', stockCalcule: null}]};
  const z = M.objetsInventaire(E).find(x => x.id === 'silo9v2'); assert.deepStrictEqual([z.unites, z.defaut], [['sacs'], 'sacs']); assert(/sacs/.test(z.nom));
  assert.strictEqual(M.controlerLigne(z, {v: '4', u: 'kg'}, E, iso(new Date())).q.unite, 'sacs', 'brouillon commencé en kg');
  E.silos[0].dernierCompte = null; E.silos[0].nom = 'ZeoBooster'; assert.deepStrictEqual(M.objetsInventaire(E).find(x => x.id === 'silo9v2').unites, ['kg', 't']);
});
t('même nombre un autre jour = à cocher de nouveau D', () => {
  const l = {v: '5', u: 't', e: 0, h: '', env: {_id: 'a', sig: JSON.stringify(['5', 't', 0, '']), etat: 'parti', jour: iso(new Date())}}; assert.strictEqual(M.etatLigne(l), 'parti'); l.env.jour = iso(hier()); assert.strictEqual(M.etatLigne(l), 'ancien');
});
t('heure pas sûre = jamais de faux gros écart ; un vrai manque est encore dit D', () => {
  const V = '2026-03-02';
  const cas = (prep, kg, veille = 3000) => { const g = jour(); g.a('07:00'); g.G.HORLOGE.t = H('18:00', V); g.compte(veille); prep(g); g.a('18:00'); return g.compte(kg).ecarts.length; };
  assert.strictEqual(cas(g => g.mel('', 900, V + ' 21:00:00', V), 3000), 0, 'mélangeuse du 1er jour notée le soir, sans heure : déjà comptée'); assert.strictEqual(cas(g => g.mel('', 900, V + ' 21:00:00', V), 2100), 0, 'ou pas');
  assert.strictEqual(cas(g => g.camion(5000, V), 3000), 0, 'camion du 1er jour déjà vidé'); assert.strictEqual(cas(g => g.camion(5000, V), 8000), 0, 'ou pas');
  assert.strictEqual(cas(g => g.mel('', 900), 3000), 0, 'sans réponse, mélangeuse du jour sans heure'); assert.strictEqual(cas(g => g.mel('', 900), 2100), 0);
  assert.strictEqual(cas(g => { g.mel('', 900); g.camion(5000, V); }, 5000), 1, 'loin dans tous les cas'); assert.strictEqual(cas(g => g.mel('08:00', 900), 3000), 1, 'heure connue : vrai écart dit');
});
t('mélangeuse commencée, pas finie : ce qui est déjà pesé n\'est pas un gros écart D', () => {
  const g = jour(); g.mel('08:00', 10, '', '2026-03-01'); g.G.HORLOGE.t = H('18:00', '2026-03-03'); g.compte(2000); g.executer('SpreadsheetApp.getActive().getSheetByName("Chargements").getRange(1, 7).setValue("pese_net_kg")');
  g.feuilles.Chargements.d.push([J2, '08:05', 'aliment', 'ENCOURS#1', 'A027', '', 700]); g.a('08:20'); const r = g.compte(1300); assert.deepStrictEqual(r.ecarts, []); assert.strictEqual(silo(r, 'silo8').stockCalcule, 1300);
  g.mel('', 700, J2 + ' 08:40:00'); g.feuilles.Consommations_jour.d[g.feuilles.Consommations_jour.d.length - 1][3] = 'ENCOURS'; assert.strictEqual(g.stock('08:45').stockCalcule, 1300, 'finie : pas retirée une 2e fois');
});
t('camion noté le soir sans heure : ne rentrerait pas dans le silo → déjà vidé ; sinon ajouté, et l\'écran le dit D', () => {
  let g = jour(); g.a('10:00'); g.compte(8000); g.camion(5000); let s = g.stock('22:00'); assert.strictEqual(s.stockCalcule, 8000); assert(/pas ajouté/.test(s.aRecompter));
  g = jour(); g.a('07:00'); g.compte(2000); g.camion(5000); s = g.stock('22:00'); assert.strictEqual(s.stockCalcule, 7000); assert(/déjà vidé/.test(s.aRecompter));
});
/* --- recalage 0.6.6 : 2e contrôle (E1, E4, E6) --- */
const bon = (g, h, kg, codeId) => { g.a(h); const r = g.appel(L, 'stocks.bon', {_ecriture: true, _id: 'bon' + h, _cree: H(h), _envoi: H(h), id: codeId, date: J2, valeur: kg, unite: 'kg', kg, raison: 'x'}); assert(r.ok, r.erreur); return silo(r, codeId); };
t('E1 : bon photographié APRÈS le comptage : « à recompter », le jour même et ensuite ; bon d\'avant ou recompté = rien', () => {
  const g = jour('kaolin', 'A135'); g.a('14:00'); g.compte(7000); let s = bon(g, '18:00', 5000, 'kaolin'); assert.strictEqual(s.stockCalcule, 12000); assert(/photographié après/.test(s.aRecompter), s.aRecompter);
  g.camion(5000); s = g.stock('08:00', LEND); assert.strictEqual(s.stockCalcule, 12000); assert(/photographié après/.test(s.aRecompter), 'le fichier du soir remplace le bon, l\'avis reste');
  g.G.HORLOGE.t = H('09:00', LEND); assert(!silo(g.compte(7000), 'kaolin').aRecompter, 'recompté : plus d\'avis');
  const h = jour('kaolin', 'A135'); bon(h, '10:00', 5000, 'kaolin'); h.a('14:00'); s = silo(h.compte(7000), 'kaolin'); assert.deepStrictEqual([s.stockCalcule, s.aRecompter], [7000, undefined], 'bon à l\'arrivée : juste, aucun avis');
});
t('E4 : comptage de 30 jours, puis 3 000 pesées d\'autres aliments : le stock ne bouge pas (aliment et silo en mètres), peu de lectures', () => {
  for (const [id, code, unite, lire] of [['kaolin', 'A135', 'kg', s => s.stockCalcule], ['silo4', 'A130', 'm', s => s.calc1]]) {
    const g = jour(id, code), objet = r => r.silos.concat(r.couloirs).find(s => s.id === id); g.mel('08:00', 500); g.a('14:00');
    const r0 = g.appel(L, 'stocks.inventaire', {_ecriture: true, _id: 'v', inventaire: 'i', lignes: [{id, valeur: unite === 'm' ? 30 : 5000, unite, hauteur: unite === 'm' ? 3 : ''}]}); assert(r0.ok, r0.erreur); const v0 = lire(objet(r0));
    for (let i = 0; i < 3000; i++) g.feuilles.Chargements.d.push(['2026-03-' + String(5 + Math.floor(i / 120)).padStart(2, '0'), '08:00', 'aliment', 'X' + (i >> 3) + '#' + (i % 8 + 1), 'A000', '']);
    const sh = g.feuilles.Chargements, vrai = sh.getRange; let lus = 0, cases = 0; sh.getRange = (...a) => { const p = vrai(...a), gv = p.getValues; p.getValues = () => { lus++; cases += (a[2] || 1) * (a[3] || 1); return gv(); }; return p; };
    g.G.HORLOGE.t = H('10:00', '2026-04-03'); const r = g.appel(L, 'stocks.etat', {}); assert.strictEqual(lire(objet(r)), v0, id); assert(lus <= 4 && cases < 6000, lus + ' lectures, ' + cases + ' cases');
  }
});
t('E6 : compté à 23 h 58, aliment pesé à 0 h 05 dans une mélangeuse commencée la veille : retiré', () => {
  const g = jour('kaolin', 'A135'); g.a('23:58'); g.compte(5000);
  g.feuilles.Chargements.d.push([LEND, '00:05', 'aliment', 'NUIT#1', 'A135', ''], [J2, '00:20', 'fin', 'NUIT#fin', '', '00:20']); g.feuilles.Consommations_jour.d.push([J2, 'A135', 400, 'NUIT', LEND + ' 00:20:00']);
  assert.strictEqual(g.stock('06:00', LEND).stockCalcule, 4600);
  const h = jour('kaolin', 'A135'); h.feuilles.Chargements.d.push([J2, '23:50', 'aliment', 'NUIT#1', 'A135', ''], [J2, '00:20', 'fin', 'NUIT#fin', '', '00:20']); h.feuilles.Consommations_jour.d.push([J2, 'A135', 400, 'NUIT', LEND + ' 00:20:00']);
  h.a('23:58'); assert.strictEqual(silo(h.compte(5000), 'kaolin').stockCalcule, 5000); assert.strictEqual(h.stock('06:00', LEND).stockCalcule, 5000, 'pesé à 23 h 50 : déjà compté');
});
t('un tableau vide ou des espaces ne comptent pas 0 D', () => { const g = base(); assert(!g.inv([{id: 'silo8', valeur: [], unite: 'kg'}]).ok); assert(!g.inv([{id: 'silo8', valeur: '  ', unite: 'kg'}]).ok); assert(g.inv([{id: 'silo8', valeur: 0, unite: 'kg'}]).ok); });
t('A1 : mélangeuse nommée « constructor », « toString », « __proto__ » : l\'écran Stocks s\'ouvre, les kilos sont retirés D', () => {
  for (const nom of ['constructor', 'toString', '__proto__', 'valueOf', 'hasOwnProperty']) for (const heure of [false, true]) {
    const g = jour(); g.a('07:00'); g.compte(5000); g.feuilles.Consommations_jour.d.push([J2, 'A027', 500, nom, J2 + ' 08:40:00']);
    if (heure) g.feuilles.Chargements.d.push([J2, '08:00', 'aliment', nom + '#1', 'A027', ''], [J2, '08:40', 'fin', nom + '#fin', '', '08:40']);
    assert.strictEqual(g.stock('10:00').stockCalcule, 4500, nom); g.feuilles.Stocks_releves.d.push([new Date(H('09:00')), J2, 'Léa', nom, '', 1, 'kg', 1, '', '', '', '', '', '', '', '']); assert.strictEqual(g.stock('10:01').stockCalcule, 4500, 'aliment ' + nom);
  }
});
console.log(`\n${bons} tests OK, ${rates} échec(s)`);
