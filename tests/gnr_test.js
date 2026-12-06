/* Test des calculs du module GNR (node tests/gnr_test.js). Aucun réseau. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const c = {localStorage: {getItem() { return null; }, setItem() {}}, console};
c.window = c; vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../modules/gnr.js'), 'utf8'), c);
const M = c.ARVORIK.modules.gnr, C = M._calc, mach = C.DEFAUT.machines;
const d = M.demo['gnr.donnees']();
assert.strictEqual(d.pleins.length, 42, '42 pleins (carnet de démo inventé)');
assert.strictEqual(M.demo.donnees().pleins.length, 42, 'demo sans préfixe');
const k = C.controle(d.pleins, d.receptions, '2026-10-18', '2026-11-06', 100000, mach);
assert.deepStrictEqual([k.A, k.B, k.ecart, k.indexFin], [6352, 6097, 255, 106352]);   // carnet de démo inventé
const al = C.alertesJournal(d.pleins, mach, {indexDebut: 100000});
const vraies = Object.values(al).filter(a => a.some(x => x.type !== 'manque')).length;
assert.ok(vraies >= 5, 'alertes du carnet de démo : ' + vraies);
assert.deepStrictEqual(Object.assign({}, C.lirePompe('0 1 5 8\n0107347 TOTAL')), {litres: 158, index: 107347});
const av = C.trier(d.pleins);
assert.ok(C.analyser({id: 'a', date: '2026-11-07', machine: 'T7', heures: 5700, litres_gnr: 331, index_cuve_apres: 105230, plein_complet: true}, av, mach, {}).erreurs.some(e => /réservoir/.test(e)));
assert.ok(C.analyser({id: 'b', date: '2026-11-07', machine: '6R1', heures: 1780, litres_gnr: 100, index_cuve_apres: 106452, plein_complet: true}, av, mach, {}).confirmer.length === 1);
assert.ok(C.analyser({id: 'c', date: '2026-11-07', machine: '6R1', heures: 1810, litres_gnr: 100, index_cuve_apres: 106513, plein_complet: true}, av, mach, {}).alertes.some(a => a.type === 'plein_oublie'));
/* le carnet papier réel n'est plus dans le dépôt public (copie hors dépôt) : on le lit s'il est donné, sinon un faux extrait */
const csvReel = process.argv[2] && fs.existsSync(process.argv[2]) ? fs.readFileSync(process.argv[2], 'utf8') : null;
if (csvReel) assert.strictEqual(C.lireCsv(csvReel).length, 42, 'import du carnet n°1 : 42 pleins (les réceptions sont écartées)');
else assert.strictEqual(C.lireCsv('n;date;chauffeur;machine;heures;litres_gnr;index_cuve_apres\n1;2026-01-02;KD;6R1;100;50;1000\n2;2026-01-03;MG;T7;200;60;1060\n').length, 2);
/* v0.4 : lignes « reception » écartées de la reprise ; import des réglages initiaux ; aucun index ni heure réels dans le code */
assert.strictEqual(C.lireCsv('type;n;page;date;chauffeur;machine;heures;litres_gnr;index_cuve_apres;statut;a_verifier\nplein;1;2;2026-01-02;AN;6R1;100;50;1000;à vérifier;chauffeur AN\nreception;;;2026-01-03;;;;;;ok;\n').length, 1);
assert.ok(/À vérifier : chauffeur AN/.test(C.lireCsv('type;n;page;date;chauffeur;machine;heures;litres_gnr;index_cuve_apres;statut;a_verifier\nplein;1;2;2026-01-02;AN;6R1;100;50;1000;à vérifier;chauffeur AN\n')[0].remarque));
const R0 = C.lireReglagesCsv('liste;code;libelle;nom;immat;reservoir_gnr;reservoir_adblue;heures_debut;alias;actif;note;du;au;index_debut\nchauffeur;ZZ;Prénom;Nom;;;;;;oui;;;;\nmachine;M1;Machine test;;AA-000-AA;100;10;12,5;;oui;;;;\ncarnet;1;Carnet n°1;;;;;;;oui;;2026-01-01;2026-01-31;1234\n');
assert.deepStrictEqual([R0.chauffeurs.length, R0.machines[0].heuresDebut, R0.carnets[0].indexDebut, R0.carnets[0].du], [1, 12.5, 1234, '2026-01-01']);
assert.ok(C.DEFAUT.chauffeurs.some(c => c.code === 'BS') && C.DEFAUT.chauffeurs.some(c => c.code === 'BC') && !C.DEFAUT.chauffeurs.some(c => c.nom), 'BS et BC ajoutés, sans nom de famille');
assert.ok(C.DEFAUT.machines.every(m => m.heuresDebut == null) && C.DEFAUT.carnets.length === 0, 'heures et index de départ : pas dans le code');
assert.ok(M.demo.reception({}).ok === false, 'plus de saisie de réception (G4)');
const src = fs.readFileSync(path.join(__dirname, '../modules/gnr.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '../apps-script/Gnr.gs'), 'utf8');
assert.ok(!/€|prix_|montant_|\bprix\s*:/.test(src), 'aucun champ prix');
assert.ok(!/arr[êe]t(er)? du (carnet )?papier|plus de carnet/i.test(src), 'G7 : pas de message « arrêt du papier »');
/* données réelles (hors dépôt, 3e argument facultatif : gnr_reglages_initiaux.csv) : aucune ne doit être dans le code */
const regReel = process.argv[3] && fs.existsSync(process.argv[3]) ? C.lireReglagesCsv(fs.readFileSync(process.argv[3], 'utf8')) : null;
if (regReel) {
  const secrets = [].concat(regReel.carnets.map(c => String(c.indexDebut)), regReel.machines.map(m => m.immat).filter(Boolean),
    regReel.machines.filter(m => m.heuresDebut != null).map(m => String(m.heuresDebut)), regReel.chauffeurs.map(c => c.nom).filter(Boolean));
  const doc = fs.readFileSync(path.join(__dirname, '../docs/gnr.md'), 'utf8');
  secrets.filter(x => x.length >= 4).forEach(x => {   // nombres courts (ex. 103 h) : trop de faux positifs
    const re = new RegExp('(^|[^0-9.])' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^0-9]|$)');
    assert.ok(!re.test(src) && !re.test(doc), 'donnée réelle dans le dépôt');
  });
}
console.log('gnr_test : OK (' + vraies + ' lignes en alerte dans le carnet de démo, écart A − B = ' + k.ecart + ' L)');
