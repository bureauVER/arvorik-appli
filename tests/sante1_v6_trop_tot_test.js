/* SD-14 : « Fait » touché deux fois ne note pas la prise suivante. Règle commune (S6.doses.tropTot) et serveur.
   L'écran : tests/sante1_v6_playwright.py trop_tot.   node tests/sante1_v6_trop_tot_test.js */
'use strict';
const {suite, paquet, ligne, serveur, iso} = require('./sante1_v6_outils');
const T = suite('sante1_v6_trop_tot_test'), ok = T.ok, H = 3600000, L = 'X-01#1';
const s = serveur(paquet()), D = s.S6.doses, tot = D.tropTot || (() => null);
const lignesRegistre = x => x.g.feuilles.Sante6_registre ? x.g.feuilles.Sante6_registre.d.length - 1 : 0;

/* ---------- 1. la règle, à heures fixes (h : heures depuis le jour 0 à minuit) ---------- */
const a = h => iso(new Date(2026, 0, 5, 0, h * 60)), base = ligne(paquet(), L), pas = base.intervalle_h;
const plan = (debut, ecart) => ({ligne: L, administrations: [0, 1, 2].map(i => ({n: i + 1, prevu: a(debut + i * ecart)}))});
const fait = (n, h) => ({ligne: L, n, fait_le: a(h)});
const p1 = plan(8, pas), p2 = plan(7, pas / 2);
ok((tot(p1, 2, [fait(1, 8)], a(8.01)) || {}).motif === 'jour', 'une prise par jour, 2e toucher tout de suite : refusé (autre jour)');
ok((tot(p1, 2, [], a(8.01)) || {}).motif === 'jour', '… même si le téléphone ne connaît pas la 1re prise');
ok((tot(p1, 2, [fait(1, 8)], a(23)) || {}).motif === 'jour', '… et encore le soir même');
ok(tot(p1, 2, [fait(1, 8)], a(24 + 6)) === null, 'le lendemain, 2 h en avance : noté sans question');
ok(tot(p1, 2, [fait(1, 18)], a(24 + 6)) === null, '1re prise faite le soir, la suivante à la traite du matin : noté sans question');
ok(tot(p1, 2, [fait(1, 8)], a(24 + 20)) === null, 'le lendemain, en retard : noté sans question');
ok(tot(p1, 1, [], a(8)) === null, '1re prise : jamais arrêtée');
ok((tot(p2, 2, [fait(1, 7)], a(7.01)) || {}).motif === 'double', 'deux prises le même jour, 2e toucher tout de suite : refusé (la prise d\'avant vient d\'être notée)');
ok(tot(p2, 2, [fait(1, 7)], a(17)) === null, 'deux prises le même jour, le soir un peu en avance : noté sans question');
ok((tot(p1, 3, [fait(1, 8), fait(2, 48 + 7.99)], a(48 + 8)) || {}).motif === 'double', 'prise en retard notée, puis celle du jour touchée aussitôt (moins de 2 minutes) : refusé');
ok(tot(p1, 3, [fait(1, 8), fait(2, 48 + 7.9)], a(48 + 8)) === null, 'prise oubliée rattrapée, celle du jour due 6 minutes après : notée (contrôle qualité, R2)');
ok(/^Trop tôt : cette prise est prévue mar\. 06\/01 à 8 h\.$/.test((tot(p1, 2, [fait(1, 8)], a(8.01)) || {}).texte), 'le texte dit quand : « ' + (tot(p1, 2, [fait(1, 8)], a(8.01)) || {}).texte + ' »');
const sansHeure = {ligne: L, administrations: [{n: 1, prevu: a(8)}, {n: 2, prevu: null}]};
ok((tot(sansHeure, 2, [fait(1, 8)], a(8.01)) || {}).motif === 'double' && tot(sansHeure, 2, [fait(1, 8)], a(9)) === null, 'heure pas écrite sur la carte : seul le double toucher est arrêté');

/* ---------- 2. le serveur ---------- */
const f = s.fiche('M', '9901', 'X-01');
ok(s.ecrire('M', 'sante.v6_valider', f).ok && s.noter('M', f.id, L, 1).ok, 'salarié : soin validé, 1re prise notée');
const n0 = lignesRegistre(s);
let r = s.noter('M', f.id, L, 2);
ok(!r.ok && /Trop tôt : cette prise est prévue .+ Rien n'est noté\./.test(r.erreur) && lignesRegistre(s) === n0, 'salarié, 2e toucher : refusé, rien au registre (' + (r.erreur || 'NOTÉ') + ')');
const fk = s.fiche('K', '9902', 'X-01');
s.ecrire('K', 'sante.v6_valider', fk); s.noter('K', fk.id, L, 1);
r = s.noter('K', fk.id, L, 2, {prevu: fk.prescription.lignes[0].administrations[1].prevu});
ok(!r.ok && /Trop tôt/.test(r.erreur), 'Kevin, 2e toucher à l\'écran : refusé aussi');
/* le lendemain : cas normal */
const hier = new Date(Date.now() - pas * H), enLigne = {_cree: Date.now(), _envoi: Date.now()}, f2 = s.fiche('M', '9903', 'X-01', {quand: hier});
s.ecrire('M', 'sante.v6_valider', f2);
ok(s.noter('M', f2.id, L, 1, Object.assign({fait_le: iso(hier)}, enLigne)).ok, 'soin commencé hier : 1re prise notée');
r = s.noter('M', f2.id, L, 2);
ok(r.ok && !r.alerte, 'la prise du jour : notée, sans alerte' + (r.ok ? '' : ' : ' + r.erreur));
r = s.noter('M', f2.id, L, 3);
ok(!r.ok && /Trop tôt/.test(r.erreur), 'puis 2e toucher : celle de demain refusée');
/* un vieux téléphone hors réseau : rien n'est perdu, la direction est prévenue (comme les autres refus) */
const f3 = s.fiche('M', '9904', 'X-01'); s.ecrire('M', 'sante.v6_valider', f3); s.noter('M', f3.id, L, 1);
r = s.noter('M', f3.id, L, 2, {hors_reseau: true});
ok(r.ok && r.alerte && /TROP TÔT/.test(JSON.stringify(s.g.feuilles.Alertes.d)), 'arrivée par la file d\'une ancienne version : gardée, avec une alerte rouge « TROP TÔT »');
/* une ligne qui commence un autre jour */
const q = paquet(p => { ligne(p, 'X-01#2').debut_h = ligne(p, L).intervalle_h; }), s4 = serveur(q), f4 = s4.fiche('M', '9905', 'X-01');
s4.ecrire('M', 'sante.v6_valider', f4);
ok(s4.noter('M', f4.id, L, 1).ok && !s4.noter('M', f4.id, 'X-01#2', 1).ok, 'ligne qui commence demain : sa 1re prise n\'est pas notée aujourd\'hui');
T.fin();
