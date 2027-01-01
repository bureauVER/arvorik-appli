/* v0.6.8 – Auge 6 h, côté serveur : VRAIS Api.gs, Refus.gs et Melangeuse.gs sur un faux Google (personnes et saisies inventées).
   Usage : node tests/auge_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const F = require('./faux_google');
let n = 0, ko = 0; const ok = (c, m) => { if (c) n++; else ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const K = 'KEVINTEST00000000001', T = 'TOMTEST0000000000001';
function base() {
  const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs']);
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [T]: {prenom: 'Tom', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Tom', role: 'salarie'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  /* le faux Drive ne connaît pas les dossiers parents d'un fichier */
  g.executer('(function () { var f0 = DriveApp.getFileById; DriveApp.getFileById = function (id) { var f = f0(id), d = "D_" + f.getBlob().dossier, fini = false; f.getParents = function () { return { hasNext: function () { return !fini; }, next: function () { fini = true; return { getId: function () { return d; } }; } }; }; return f; }; })()');
  return g;
}
const photo = {base64: Buffer.from('photo inventée').toString('base64'), type: 'image/jpeg'};
const saisie = {id: 'Atest0001', heure: '06:05', reste: 'peu', chauffe: 'oui', consigne: 'Jette tout + lame orange (ça chauffe)', _ecriture: true};
const col = (sh, e) => sh.d[0].indexOf(e), sans = v => String(v).replace(/^'/, '');

let g = base(), r = g.appel(T, 'refus.auge6h', {...saisie, _id: 'a1'});
const sh = g.feuilles.Refus, lig = () => sh.d[1], val = e => sans(lig()[col(sh, e)]);
ok(r.ok && r.auges.length === 1 && r.auges[0].reste === 'peu' && r.auges[0].estime === true && r.auges[0].photos.length === 0, 'saisie sans photo : reçue, l\'état du jour revient');
ok(val('heure') === '06:05' && val('reste_min') === '60' && val('chauffe') === 'oui' && val('source') === 'auge6h' && val('prenom') === 'Tom' && val('consigne') === saisie.consigne, 'la ligne : heure du téléphone, 60 min, chauffe, source, prénom, consigne');
r = g.appel(T, 'refus.auge6h', {...saisie, reste: 'vide', _id: 'a2'});
ok(r.ok && sh.d.length === 2 && val('reste_auge') === 'peu', 'même id une 2e fois : 1 seule ligne, rien de changé');
r = g.appel(T, 'refus.auge_photo', {id: saisie.id, cote: '1', repere: 'Couloir sud, entrée (est)', prise_a: '2026-12-26 05:58', photo, _ecriture: true, _id: 'p1'});
const nb = () => Object.keys(g.drive.fichiers).length;
ok(r.ok && r.recu === true && nb() === 1 && Object.values(g.drive.fichiers)[0].dossier === 'Arvorik – photos appli/Refus' && g.props.REFUS_DOSSIER, 'une photo : 1 fichier Drive, dans le dossier des refus');
r = g.appel(T, 'refus.auge_photo', {id: saisie.id, cote: '1', photo, _ecriture: true, _id: 'p1bis'});
ok(r.ok && r.recu && nb() === 1, 'même photo renvoyée : toujours 1 fichier');
['2', '3', '4'].forEach(c => g.appel(T, 'refus.auge_photo', {id: saisie.id, cote: c, repere: 'Repère ' + c, photo, _ecriture: true, _id: 'p' + c}));
ok(nb() === 4 && sh.d.length === 2 && new Set(['photo_fond', 'photo_entree', 'photo_3', 'photo_4'].map(val)).size === 4, '4 photos : 4 fichiers, 4 cases, 1 ligne');
ok(!g.appel(T, 'refus.auge_photo', {id: saisie.id, cote: '5', photo, _ecriture: true}).ok && !g.appel(T, 'refus.auge_photo', {id: saisie.id, cote: 'constructor', photo, _ecriture: true}).ok
  && !g.appel(T, 'refus.auge_photo', {id: saisie.id, cote: '1', _ecriture: true}).ok, 'repère inconnu ou photo vide : refusé');
ok(['reste', 'chauffe', 'id'].every(k => !g.appel(T, 'refus.auge6h', {...saisie, id: 'Atest0009', [k]: k === 'reste' ? 'toString' : ''}).ok) && sh.d.length === 2, 'réponse manquante ou inconnue : refusé, aucune ligne');

r = g.appel(T, 'refus.auge_vue', {id: saisie.id, _ecriture: true});
ok(!r.ok && /Kevin/.test(r.erreur) && val('vu_par_kevin') === '', 'un salarié ne peut pas marquer « vu »');
r = g.appel(K, 'refus.auge_vue', {id: saisie.id, _ecriture: true, _id: 'v1'});
ok(r.ok && /^\d{2}:\d{2}$/.test(r.vu_a) && val('vu_par_kevin') === r.vu_a, 'Kevin marque « vu » : l\'heure revient');
ok(!g.appel(K, 'refus.auge_vue', {id: 'Apersonne', _ecriture: true}).ok && sh.d.length === 2, '« vu » sur un numéro inconnu : refusé, aucune ligne créée');
const aT = g.appel(T, 'refus.jour').auges[0], aK = g.appel(K, 'refus.jour').auges[0];
ok(aT.vu_a && aT.photos.length === 4 && aT.photos.every(p => !p.id) && aK.photos.every(p => p.id) && aK.photos[0].repere === 'Couloir sud, entrée (est)', 'le salarié voit « vu », pas les photos ; Kevin a les 4 photos et leur repère');
ok(g.appel(K, 'refus.photo', {id: aK.photos[0].id}).base64 === photo.base64 && !g.appel(T, 'refus.photo', {id: aK.photos[0].id}).ok, 'photo lue par Kevin, refusée au salarié');

/* une estimation n'est pas un refus noté */
ok(g.appel(T, 'refus.jour').lots.VL_BREHAND.dernier === null && g.executer('mel_vlObservations_("Europe/Paris", 6).length') === 0, 'l\'auge 6 h ne coche pas le lot « Refus » et ne sert pas à mesurer l\'appétit');
let o = JSON.parse(g.executer('JSON.stringify(refus_augeObservation_("Europe/Paris"))'));
ok(o.length === 1 && o[0].resteMin === 60 && o[0].jetes === true && o[0].estime === true && o[0].heure === '06:05', 'pour le planning : 1 observation « estimée » (1 h, refus jetés)');
g.appel(T, 'refus.enregistrer', {id: 'Rtest1', lot: 'VL_BREHAND', kgRestant: 500, resteMin: 120, chauffe: 'non', paille: 'non', mangeable: 'oui', cas: 3, fin: '10:30', _ecriture: true, _id: 'e1'});
ok(g.executer('refus_augeObservation_("Europe/Paris").length') === 0 && g.appel(T, 'refus.jour').lots.VL_BREHAND.dernier.kgRestant === 500, 'un vrai refus noté le matin compte plus : l\'estimation s\'efface');
r = g.appel(T, 'refus.auge_photo', {id: 'Rtest1', cote: '1', photo, _ecriture: true});
ok(!g.appel(T, 'refus.auge6h', {...saisie, id: 'Rtest1', _ecriture: true}).ok, 'le numéro d\'un refus normal n\'est jamais réécrit');

/* auge arrivée en retard : celle de 6 h 05, gardée sans réseau, arrive après celle de 7 h */
g = base(); g.appel(K, 'refus.auge6h', {...saisie, id: 'Asept0001', heure: '07:00', reste: 'vide', chauffe: 'oui', _id: 't1'});
r = g.appel(T, 'refus.auge6h', {...saisie, id: 'Asix00001', heure: '06:05', reste: 'beaucoup', chauffe: 'non', _id: 't2'});
o = JSON.parse(g.executer('JSON.stringify(refus_augeObservation_("Europe/Paris"))'));
ok(g.feuilles.Refus.d[2][col(g.feuilles.Refus, 'id')] === 'Asix00001' && r.auges.map(a => a.heure).join() === '06:05,07:00' && o[0].heure === '07:00' && o[0].jetes === true, 'auge de 6 h 05 arrivée après celle de 7 h : celle de 7 h reste la dernière, pour Kevin et pour le planning');

/* v0.6.7+ : 4e réponse « plus » = 5 h, estimée ; ça chauffe : 0 à l'auge */
g = base(); r = g.appel(T, 'refus.auge6h', {...saisie, id: 'Aplus0001', reste: 'plus', chauffe: 'non', _id: 'q1'}); o = JSON.parse(g.executer('JSON.stringify(refus_augeObservation_("Europe/Paris"))'));
ok(r.ok && r.auges[0].resteMin === 300 && r.auges[0].estime === true && o[0].resteMin === 300 && o[0].jetes === false && o[0].estime === true && g.executer('mel_vlObservations_("Europe/Paris", 6).length') === 0, '« plus » : 5 h pour le planning, marqué « estimé », jamais pour mesurer l\'appétit');

/* la photo arrive avant la saisie */
g = base(); g.appel(T, 'refus.auge_photo', {id: 'Aavant001', cote: '3', photo, _ecriture: true, _id: 'x1'});
const inc = g.appel(K, 'refus.jour').auges[0];
r = g.appel(T, 'refus.auge6h', {...saisie, id: 'Aavant001', _id: 'x2'});
ok(inc.reste === '' && g.feuilles.Refus.d.length === 2 && r.auges[0].reste === 'peu' && r.auges[0].photos.length === 1, 'photo reçue avant la saisie : 1 seule ligne, complétée ensuite');
/* saisie gardée depuis hier */
const h = Date.now(); r = g.appel(T, 'refus.auge6h', {...saisie, id: 'Ahier0001', _cree: h - 864e5, _envoi: h, _id: 'x3'});
const dh = new Date(h - 864e5), isoH = [dh.getFullYear(), String(dh.getMonth() + 1).padStart(2, '0'), String(dh.getDate()).padStart(2, '0')].join('-');
ok(sans(g.feuilles.Refus.d[2][1]) === isoH && r.auges.length === 1, 'saisie d\'hier envoyée aujourd\'hui : rangée à hier');

/* feuille pleine : 20 colonnes sur 20 */
g = base(); const s20 = g.G.SpreadsheetApp.getActive().insertSheet('Refus'), ent20 = g.executer('REFUS_ENTETES.slice(0, 20)');
s20.appendRow(Array.from(ent20)); s20.appendRow(Array.from(ent20).map((e, i) => e === 'code_lot' ? 'VL_BREHAND' : 'v' + i)); s20.largeur(20);
const avant = JSON.stringify(s20.d.map(l => l.slice(0, 20)));
r = g.appel(T, 'refus.auge6h', {...saisie, _id: 'z1'}); g.appel(T, 'refus.auge_photo', {id: saisie.id, cote: '4', photo, _ecriture: true, _id: 'z2'});
ok(r.ok && s20.getMaxColumns() === 32 && s20.d[0].length === 32 && s20.d.length === 3 && s20.d[2][col(s20, 'photo_4')], `feuille de 20 colonnes sur 20 : agrandie (${s20.getMaxColumns()}), la saisie et la photo passent`);
ok(JSON.stringify(s20.d.slice(0, 2).map(l => l.slice(0, 20))) === avant && s20.d[1].slice(20).every(x => x === '' || x === undefined), 'aucune case d\'avant modifiée');
ok(g.journal().some(l => l[2] === 'refus.auge6h' && /peu, ça chauffe/.test(l[3])), 'le journal garde la saisie');
console.log(`auge_gs_test : ${n} OK, ${ko} échec(s)`); process.exit(ko ? 1 : 0);
