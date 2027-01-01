/* Refus – l'heure du geste sur le serveur (lot 2) : VRAIS Api.gs, Refus.gs, Melangeuse.gs et Auge.gs sur un faux Google, horloge fixée.
   Personnes et saisies inventées. Usage : node tests/refus_heure_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), F = require('./faux_google');
let n = 0, ko = 0; const ok = (c, m) => { if (c) n++; else ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const T = 'TOMTEST0000000000001', AUJ = '2027-01-01', HIER = '2026-12-31';
const a = (h, j) => Date.parse((j || AUJ) + 'T' + h + ':00');
function base(recuA) {
  const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs', 'apps-script/Auge.gs']);
  const V = vm.runInContext('Date', g.G), dec = a(recuA || '09:00') - Date.now();
  const D = function (...x) { return x.length ? new V(...x) : new V(Date.now() + dec); };
  D.prototype = V.prototype; D.now = () => Date.now() + dec; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  g.props.API_CLES = JSON.stringify({[T]: {prenom: 'Tom', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Tom', role: 'salarie'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  return g;
}
const saisie = plus => Object.assign({id: 'Qessai000001-r', lot: 'VL_BREHAND', kgRestant: 750, consoKgH: 500, resteMin: 90, fin: '07:40', chauffe: 'non', paille: 'non', mangeable: 'oui', cas: 2,
  consigne: 'Consigne inventée', heure: '06:10', _ecriture: true, _id: 'Qessai000001-r'}, plus);
const lignes = g => { const d = (g.feuilles.Refus || {d: [[]]}).d; return d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, String(l[i] === undefined ? '' : l[i]).replace(/^'/, '')]))); };
const obs = g => JSON.parse(g.executer('JSON.stringify(mel_vlObservations_("Europe/Paris", 6))'));
const envoi = (g, plus) => { const r = g.appel(T, 'refus.enregistrer', saisie(plus)); if (!r.ok) console.log('      ', r.erreur); return r; };

/* refus de 6 h 10 reçu à 9 h */
let g = base(), r = envoi(g, {_cree: a('06:10'), _envoi: a('09:00')}), l = lignes(g)[0] || {};
ok(r.ok && l.date === AUJ && l.heure === '06:10', `refus de 6 h 10 reçu à 9 h : noté ${l.date} ${l.heure}`);
ok(r.lots.VL_BREHAND.dernier.heure === '06:10', 'l\'écran relit 6 h 10');
let o = obs(g)[0] || {};
ok(o.heure === '06:10' && o.t === a('06:10') && o.resteMin === 90, `le planning compte depuis 6 h 10 (${o.heure}, ${o.resteMin} min)`);
/* l'heure écrite par la personne, avant le geste */
g = base(); envoi(g, {heure: '05:45', _cree: a('06:10'), _envoi: a('09:00')}); l = lignes(g)[0] || {};
ok(l.date === AUJ && l.heure === '05:45' && (obs(g)[0] || {}).heure === '05:45', `heure changée à 5 h 45 : c'est elle (${l.heure})`);
g = base(); envoi(g, {heure: '08:00', _cree: a('06:10'), _envoi: a('09:00')}); l = lignes(g)[0] || {};
ok(l.heure === '06:10', `heure écrite APRÈS le geste : ignorée, on garde le geste (${l.heure})`);
g = base(); envoi(g, {heure: '99:99', _cree: a('06:10'), _envoi: a('09:00')}); l = lignes(g)[0] || {};
ok(l.heure === '06:10', `heure illisible : l'heure du geste (${l.heure})`);
/* horloge du téléphone décalée de 20 minutes : c'est le temps passé dans la file qui compte */
g = base(); envoi(g, {heure: '06:10', _cree: a('06:30'), _envoi: a('09:20')}); l = lignes(g)[0] || {};
ok(l.date === AUJ && l.heure === '06:10', `téléphone en avance de 20 min : 6 h 10 reste 6 h 10 (${l.heure})`);
/* envoi de la veille */
g = base(); r = envoi(g, {heure: '18:20', _cree: a('18:20', HIER), _envoi: a('09:00')}); l = lignes(g)[0] || {};
ok(r.ok && l.date === HIER && l.heure === '18:20', `saisie d'hier 18 h 20 reçue ce matin : datée d'hier (${l.date} ${l.heure})`);
ok(r.lots.VL_BREHAND.dernier === null, 'elle ne compte pas comme le refus d\'aujourd\'hui');
/* téléphone 0.7.0 : en ligne, le même instant */
g = base(); envoi(g, {heure: '09:00', _cree: a('09:00'), _envoi: a('09:00')}); l = lignes(g)[0] || {};
ok(l.date === AUJ && l.heure === '09:00' && (obs(g)[0] || {}).t === a('09:00'), `téléphone 0.7.0 en ligne : noté à l'heure d'envoi, comme avant (${l.heure})`);
g = base(); const s = saisie(); delete s.heure; r = g.appel(T, 'refus.enregistrer', s); l = lignes(g)[0] || {};
ok(r.ok && l.date === AUJ && l.heure === '09:00', `sans heure ni heure du geste (très vieux téléphone) : l'heure de réception (${l.heure})`);
g = base(); envoi(g, {heure: '06:10', _cree: a('06:10'), _envoi: a('06:10')}); const attendu = ['date', 'heure', 'code_lot', 'kg_restant', 'reste_min', 'heure_fin', 'chauffe', 'consigne', 'prenom'];
ok(attendu.map(k => lignes(g)[0][k]).join('|') === [AUJ, '06:10', 'VL_BREHAND', '750', '90', '07:40', 'non', 'Consigne inventée', 'Tom'].join('|'), 'les mêmes colonnes qu\'avant, aux mêmes noms');
/* même _id deux fois */
g = base(); envoi(g, {_cree: a('06:10'), _envoi: a('09:00')}); r = envoi(g, {_cree: a('06:10'), _envoi: a('09:05'), kgRestant: 1});
ok(r.ok && lignes(g).length === 1 && lignes(g)[0].kg_restant === '750', `le même envoi deux fois : une ligne (${lignes(g).length})`);
/* les évènements de l'auge suivent aussi le geste */
g = base(); r = g.appel(T, 'auge.evenement', {id: 'Qessai000001-rn', type: 'reste', couloir: 'nord', valeur: 2, unite: 'heure', kgConfirme: 500, heure: '06:10', _cree: a('06:10'), _envoi: a('09:00'), _ecriture: true, _id: 'Qessai000001-rn'});
const e = (r.evenements || [])[0] || {};
ok(r.ok && String(e.date).slice(0, 10) === AUJ && e.heure === '06:10', `« reste » de l'auge reçu à 9 h : ${e.date} ${e.heure}`);
/* l'auge 6 h d'un téléphone 0.7.0 ne change pas */
g = base(); r = g.appel(T, 'refus.auge6h', {id: 'Qessai000001-a', heure: '06:05', reste: 'peu', chauffe: 'non', consigne: '', _cree: a('06:05'), _envoi: a('09:00'), _ecriture: true, _id: 'Qessai000001-a'});
ok(r.ok && r.auges[0].heure === '06:05', 'auge 6 h reçue à 9 h : 6 h 05');
console.log(`refus_heure_gs_test : ${n} OK, ${ko} échec(s)`); process.exit(ko ? 1 : 0);
