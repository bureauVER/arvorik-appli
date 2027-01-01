/* SD-1 : jamais la veine pour un salarié, quel que soit le paquet (« voies du salarié » absente, vide, ou contenant la veine).
   Filtre du paquet, calcul et serveur (validation ET « C'est fait »). L'écran : tests/sante1_v6_playwright.py veine.
   node tests/sante1_v6_veine_test.js */
'use strict';
const {suite, paquet, ligne, serveur, copie} = require('./sante1_v6_outils');
const T = suite('sante1_v6_veine_test'), ok = T.ok;
const L = 'X-05#4', IV = v => v === 'IV', serv = serveur(paquet()), S6 = serv.S6;
const cas = {
  'liste absente': l => { delete l.voies_salarie; },
  'liste vide': l => { l.voies_salarie = []; },
  'liste avec la veine': l => { l.voies_salarie = l.voies.slice(); },
  'liste = la veine seule': l => { l.voies_salarie = ['IV']; },
  'veine seule': l => { l.voie = 'IV'; delete l.voies; delete l.voies_salarie; delete l.voie_texte; },
  'veine d\'office parmi plusieurs': l => { l.voie = 'IV'; delete l.voies_salarie; },
  'voies en texte seulement': l => { delete l.voies; delete l.voies_salarie; }
};
const RESTE = {'liste absente': 1, 'liste avec la veine': 1, 'veine d\'office parmi plusieurs': 1, 'voies en texte seulement': 1};   // une autre voie reste permise
Object.keys(cas).forEach(nom => {
  const p = paquet(x => cas[nom](ligne(x, L))), f = S6.paquet.filtrer(p, 'salarie', {}), l = ligne(f, L), reste = !!RESTE[nom];
  if (reste) ok(l.voies && l.voies.length && !l.voies.some(IV) && !IV(l.voie) && !(l.voies_salarie || []).some(IV) && l.dose_fixe !== null, `filtre, ${nom} : la veine est retirée, les autres voies et la dose restent (${l.voies})`);
  else ok(l.masquee === 'reserve' && !l.dose_fixe, `filtre, ${nom} : geste réservé, sans dose`);
  ok(require('util').isDeepStrictEqual(copie(ligne(S6.paquet.preparer(S6.paquet.filtrer(p, 'direction', {}), {}), L)), copie(ligne(S6.paquet.preparer(p, {}), L))), `filtre, ${nom} : rien ne change pour Kevin et Xavier`);
  /* calcul sur le paquet SANS filtre (vieux paquet gardé dans le téléphone) */
  const s = serveur(p), fi = s.fiche('M', '9901', 'X-05', {paquet: copie(p)}), lp = fi.prescription.lignes.find(x => x.ligne === L);
  ok(reste ? lp.etat === 'ok' && !IV(lp.voie) && !lp.voies_permises.some(IV) : lp.etat === 'reserve' && lp.dose_ml === null, `calcul, ${nom} : ${reste ? 'ouverte sans la veine' : 'réservée, sans dose'}`);
  /* serveur : un vieux téléphone envoie la ligne ouverte, voie en veine touchée */
  const vieux = s.fiche('M', '9901', 'X-05', {options: {lignes: [L]}, modifier: x => { const y = x.lignes.find(z => z.ligne === L); y.etat = 'ok'; y.reserve = false; y.voie_choisie = 'IV'; }});
  const r = s.ecrire('M', 'sante.v6_valider', vieux);
  ok(!r.ok && /en veine par un salarié/.test(r.erreur) && /Kevin ou Xavier/.test(r.erreur), `serveur, ${nom} : « Je valide » refusé quand la voie touchée est la veine`);
  const k = s.fiche('K', '9902', 'X-05', {options: {lignes: [L]}, modifier: x => { x.lignes.find(z => z.ligne === L).voie_choisie = 'IV'; }}), rk = s.ecrire('K', 'sante.v6_valider', k);
  ok(rk.ok, `serveur, ${nom} : Kevin valide la même chose${rk.ok ? '' : ' : ' + rk.erreur}`);
  const a = s.noter('M', k.id, L, 1, {});
  ok(reste ? a.ok && !IV(a.voie) : !a.ok && /en veine/.test(a.erreur), `serveur, ${nom} : « C'est fait » du salarié ${reste ? 'noté, jamais en veine' : 'refusé'}`);
});
T.fin();
