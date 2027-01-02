/* H-5 – La surcouche des arbres (outils/sante7_surcouche.js), sur le paquet FAUX. Usage : node tests/h5_surcouche_test.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const RACINE = path.join(__dirname, '..');
const T = require(path.join(RACINE, 'outils', 'sante7_surcouche.js'));
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
let nOk = 0, nKo = 0;
function ok(c, m, d) { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && d !== undefined ? ' → ' + JSON.stringify(d) : '')); }
function jette(f) { try { f(); return ''; } catch (e) { return e.message || String(e); } }
const copie = o => JSON.parse(JSON.stringify(o));
const P = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees', 'sante6_paquet_FAUX.json'), 'utf8'));
const dep = P.arbres['A-0.1'].depart, marque = {ajoutee: 'ajoutée le 03/01/2027', surcouche: true};
const q = (id, texte, oui, non) => Object.assign({id, t: 'question', texte, sorties: [{r: 'Oui', vers: oui}, {r: 'Non', vers: non}]}, marque);
const attendu = id => ({case: id, commence_par: P.arbres[id.split('/')[0]].cases[id].texte.slice(0, 8)});
const S = {format: 'arvorik-sante7-surcouche-1', version: '2027-01-03.1', base: P.version,
  operations: [
    {op: 'ajouter_case', id: 'A-0.1/09', case: q('A-0.1/09', 'Signe ajouté FAUX ?', 'T-7.1', 'A-0.1/04'), attendu: attendu('A-0.1/03')},
    {op: 'changer_sortie', case: 'A-0.1/03', r: 'Non', de: 'A-0.1/04', vers: 'A-0.1/09', attendu: attendu('A-0.1/03')},
    {op: 'inserer_au_depart', arbre: 'A-0.1', case: q('A-0.1/10', 'Première question FAUSSE ?', dep, dep), attendu: attendu(dep)}],
  reponses: {ne_sait_pas: {'A-0.1/09': {vers: 'A-0.1/04'}}, fins: {'T-1/04': {reponse: 'ATTENDRE', raison: 'La revoir demain.'}}}};

const avant = JSON.stringify(P);
const r = T.appliquer(P, S);
ok(JSON.stringify(P) === avant, 'le paquet reçu n\'est pas modifié (retirer la surcouche = paquet de départ)');
ok(r.paquet.arbres['A-0.1'].depart === 'A-0.1/10' && r.paquet.arbres['A-0.1'].cases['A-0.1/03'].sorties.some(s => s.vers === 'A-0.1/09') && r.journal.length === 3, 'les 3 opérations passent', r.journal);
ok(['cartes', 'produits', 'regles'].every(k => JSON.stringify(r.paquet[k]) === JSON.stringify(P[k])), 'cartes, produits et règles identiques');
ok(r.paquet.reponses.version === '2027-01-03.1' && r.paquet.reponses.base === P.version, 'reponses ajouté au paquet');
const defait = copie(r.paquet);
delete defait.reponses;
delete defait.arbres['A-0.1'].cases['A-0.1/09']; delete defait.arbres['A-0.1'].cases['A-0.1/10'];
defait.arbres['A-0.1'].depart = dep;
defait.arbres['A-0.1'].cases['A-0.1/03'].sorties.find(s => s.r === 'Non').vers = 'A-0.1/04';
ok(JSON.stringify(defait) === avant, 'appliquer puis retirer = paquet de départ');

const avec = f => { const s = copie(S); f(s); return jette(() => T.appliquer(P, s)); };
ok(/ne commence pas comme prévu/.test(avec(s => { s.operations[0].attendu.commence_par = 'Autre texte'; })), 'refus : texte différent');
ok(/n'est pas permise/.test(avec(s => { s.operations.push({op: 'changer_carte', attendu: attendu(dep)}); })), 'refus : opération sur une carte');
ok(/dose/.test(avec(s => { s.operations[0].case.texte = 'Donner 20 mL ?'; })), 'refus : chiffre de dose');
ok(/dose/.test(avec(s => { s.reponses.fins['T-1/04'].raison = 'Refaire 2 bolus.'; })), 'refus : chiffre de dose dans une règle');
ok(/nom de produit/.test(avec(s => { s.operations[0].case.texte = 'Ancien produit Z (démo) déjà fait ?'; })), 'refus : nom de produit');
ok(/vérifier/.test(avec(s => { s.operations[0].statut = 'a_verifier'; })), 'refus : opération à vérifier');
ok(/absente/.test(avec(s => { s.reponses.ne_sait_pas['A-0.1/88'] = {vers: 'A-0.1/04'}; })), 'refus : règle sur une case absente');
ok(/appeler » ou « attendre/.test(avec(s => { s.reponses.fins['T-1/04'] = {reponse: 'TRAITER', raison: 'x'}; })), 'refus : la surcouche ne fait jamais traiter');
const m = copie(P); m.cartes['X-01'].nom = 'Autre';
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'h5-'));
const f = (n, o) => { const x = path.join(dossier, n); fs.writeFileSync(x, JSON.stringify(o)); return x; };
const base = f('base.json', P), v7 = f('v7.json', {arbres: {}, cartes: {}}), sur = f('s.json', S);
ok(/dans le dépôt/.test(jette(() => T.principal(['--arbres', '--base', base, '--v7', v7, '--surcouche', sur, '--sortie', path.join(RACINE, 'interdit.json')]))) && !fs.existsSync(path.join(RACINE, 'interdit.json')), 'refus : sortie dans le dépôt');
const ret = path.join(dossier, 'ret.json');
T.principal(['--arbres', '--base', base, '--v7', v7, '--surcouche', sur, '--sortie', ret]);
const arbres = JSON.parse(fs.readFileSync(ret, 'utf8'));
ok(Object.keys(arbres).join() === 'arbres' && Object.keys(arbres.arbres).join() === 'A-0.1', 'retouches : des arbres entiers seulement');
ok(/retouche des arbres/.test(jette(() => T.principal(['--reponses', '--paquet', base, '--surcouche', sur, '--sortie', path.join(dossier, 'h.json')]))), 'refus : réponses sur un paquet sans les retouches');
const ass = copie(P); ass.arbres['A-0.1'] = arbres.arbres['A-0.1'];
const h = path.join(dossier, 'h.json');
T.principal(['--reponses', '--paquet', f('ass.json', ass), '--surcouche', sur, '--sortie', h]);
const H = JSON.parse(fs.readFileSync(h, 'utf8'));
ok(H.version !== P.version && H.reponses.fins['T-1/04'] && JSON.stringify(H.cartes) === JSON.stringify(P.cartes), 'réponses ajoutées, version refaite', H.version);
ok(S6.paquet.filtrer(H, 'salarie', {}).reponses.fins['T-1/04'] !== undefined, 'le salarié reçoit les règles');
fs.rmSync(dossier, {recursive: true, force: true});
console.log('\n' + nOk + ' réussis, ' + nKo + ' échecs');
process.exit(nKo ? 1 : 0);
