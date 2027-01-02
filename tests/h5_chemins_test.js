/* H-5 – La preuve des chemins (outils/sante7_chemins.js) : un arbre FAUX avec une impasse doit être dénoncé.
   Usage : node tests/h5_chemins_test.js */
'use strict';
const path = require('path');
const T = require(path.join(__dirname, '..', 'outils', 'sante7_chemins.js'));
const S6 = require(path.join(__dirname, '..', 'sante6', 'contrat.js'));
let nOk = 0, nKo = 0;
function ok(c, m, d) { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && d !== undefined ? ' → ' + JSON.stringify(d) : '')); }
const copie = o => JSON.parse(JSON.stringify(o));
const q = (id, oui, non) => ({id, t: 'question', texte: 'Question FAUSSE ?', sorties: [{r: 'Oui', vers: oui}, {r: 'Non', vers: non}]});
const fin = id => ({id, t: 'fin', texte: 'Surveiller.', sorties: []});
const P = S6.paquet.preparer({format: 'arvorik-sante6-1', version: 'FAUX', arbres: {'A-0': {id: 'A-0', type: 'A', titre: 'FAUX', depart: 'A-0/01',
  cases: {'A-0/01': q('A-0/01', 'A-0/02', 'A-0/03'), 'A-0/02': fin('A-0/02'), 'A-0/03': fin('A-0/03')}}}, cartes: {}, produits: {}, regles: []}, {});

let r = T.parcourir(P);
ok(r.fautes.length === 0 && r.fins > 0 && r.reponses.ATTENDRE > 0 && r.reponses.APPELER > 0, 'arbre complet : aucun chemin fautif', r.fautes);
const Pi = copie(P); Pi.arbres['A-0'].cases['A-0/01'].sorties[1].vers = 'A-0/77';
r = T.parcourir(Pi);
ok(r.fautes.length > 0 && r.fautes.some(f => f.chemin.join(' ').indexOf('A-0/01') >= 0), 'réponse vers une case absente : dénoncée avec le chemin', r.fautes[0]);
const Pb = copie(P);
Pb.reponses = {pause: {'A-0/02': {geste: 'flancs', vers: 'A-0/03'}, 'A-0/03': {geste: 'flancs', vers: 'A-0/02'}}};
r = T.parcourir(Pb);
ok(r.fautes.some(f => /rond/.test(f.quoi)), 'sauts de pause en rond : dénoncés', r.fautes[0]);
const Pv = copie(P); Pv.reponses = {fins: {'A-0/02': {reponse: 'ATTENDRE', raison: '  '}}};
ok(T.parcourir(Pv).fautes.some(f => /raison vide/.test(f.quoi)), 'réponse sans raison : dénoncée');
ok(T.parcourir(P, {max: 1}).fautes.some(f => /rien n'est prouvé/.test(f.quoi)), 'parcours arrêté : jamais un « tout va bien »');
console.log('\n' + nOk + ' réussis, ' + nKo + ' échecs');
process.exit(nKo ? 1 : 0);
