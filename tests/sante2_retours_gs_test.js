/* Santé 2, C6 : retour à J+3 (serveur). node tests/sante2_retours_gs_test.js */
'use strict';
const {ok, bloc, fin, J, monde, vache, E} = require('./sante2_commun');
function preparer() {
  const g = monde('2026-12-22T08:00:00');
  g.executer(`
    var S6 = santeOnglet_("Sante6_soins", ["Id soin","Créé le","Prénom","Animal","Catégorie","Carte","Id diagnostic","Poids kg","Source du poids","Statut"]);
    S6.appendRow(["S1", new Date("2026-12-22T07:00:00"), "Elise", "'9801", "vache", "M-01A", "D1", 600, "", "en cours"]);
    S6.appendRow(["S9", new Date("2026-12-22T07:00:00"), "Elise", "'9809", "vache", "M-01A", "", 600, "", "arrêté"]);
    var T = santeOnglet_("Sante6_traces", ["Horodatage","Id diagnostic","Prénom","Animal","Catégorie","Mode","Statut","Arbres","Dernière case","Fin","Cartes"]);
    T.appendRow([new Date("2026-12-22T06:50:00"), "D1", "Elise", "'9801", "vache", "A", "fini", "", "", "", "M-01A"]);
    T.appendRow([new Date("2026-12-22T06:55:00"), "D2", "Elise", "'9802", "vache", "A", "en_cours", "", "", "", ""]);
    T.appendRow([new Date("2026-12-22T07:00:00"), "D2", "Elise", "'9802", "vache", "A", "fini", "", "", "", ""]);
    T.appendRow([new Date("2026-12-22T07:00:00"), "D3", "Elise", "'9803", "vache", "A", "en_cours", "", "", "", ""]);
    santeSoinEcrire_({id: "S1", cree_le: "2026-12-22T07:00:00", date: "2026-12-22", prenom: "Elise", animal: "9801", probleme_nom: "Mammite", statut: "en cours",
      controles: [{j: 3, date: "2026-12-25"}, {j: 7, date: "2026-12-29"}]});
  `);
  g.liste([vache('9801')]);
  return g;
}
const dus = g => { delete g.cache.sante_retours_dus; const r = g.appel(E, 'sante.retours', {}); if (!r.ok) throw new Error(r.erreur); return r.dus; };

bloc('quand', () => {
  const g = preparer();
  const au = d => { g.heure(d + 'T08:00:00'); return dus(g); };
  ok(() => au('2026-12-24').length === 0, 'J+2 : rien');
  ok(() => au('2026-12-25').map(x => x.id).join() === 'r_soin_S1,r_diagnostic_D2', 'J+3 : le soin (pas son diagnostic en double) et le diagnostic fini sans soin ; ni l\'arrêté ni le diagnostic en route');
  ok(() => { const x = au('2026-12-25')[0]; return x.animal === '9801' && x.source === 'soin' && x.id_source === 'S1' && x.titre === '9801 · Mammite, soignée le 22/12' && x.depuis === '2026-12-22'; }, 'titre : « 9801 · Mammite, soignée le 22/12 »');
  ok(() => au('2026-12-29').length === 2, 'J+7 : encore');
  ok(() => au('2026-12-30').length === 0, 'J+8 : plus');
  g.heure('2026-12-25T08:00:00');
  ok(() => g.pour().retours.dus.length === 2, 'aussi dans « sante.retours » de « jour »');
});

bloc('réponse et contrôle J3', () => {
  const g = preparer(); g.heure('2026-12-25T08:00:00');
  const noter = d => g.ecrire(E, 'sante.retour_noter', d);
  ok(() => noter({id: 'r_soin_S1', reponse: 'guerie'}).enregistre, 'un clic « guérie »');
  ok(() => noter({id: 'r_soin_S1', reponse: 'pas_guerie'}).deja && g.feuilles.Sante_retours.d.length === 2, 'une seule fois par soin');
  ok(() => { const c = g.feuilles.Sante_controles.d.slice(1); return c.length === 1 && c[0][4] === 3 && c[0][7] === 'mieux'; }, 'le contrôle J3 dû est fermé (« mieux »)');
  ok(() => dus(g).map(x => x.id).join() === 'r_diagnostic_D2', 'la question ne revient pas');
  ok(() => noter({id: 'r_diagnostic_D2', reponse: 'autre', texte: 'partie en boiterie'}).enregistre && g.feuilles.Sante_retours.d[2][8] === "'partie en boiterie", '« autre chose » avec un texte');
  ok(() => { const x = noter({id: 'r_soin_ZZ', reponse: 'guerie'}); return !x.ok; }, 'question inconnue : refus');
  ok(() => !noter({id: 'r_soin_S1', reponse: 'oui'}).ok, 'réponse hors liste : refus');
  const g2 = preparer(); g2.heure('2026-12-25T08:00:00');
  ok(() => g2.ecrire(E, 'sante.retour_noter', {id: 'r_soin_S1', reponse: 'pas_guerie'}).ok && g2.feuilles.Sante_controles.d[1][7] === 'pareil', '« pas guérie » → contrôle « pareil »');
  const g3 = preparer(); g3.heure('2026-12-25T08:00:00');
  ok(() => g3.ecrire(E, 'sante.retour_noter', {id: 'r_soin_S1', reponse: 'autre'}).ok && !g3.feuilles.Sante_controles, '« autre » ne ferme pas le contrôle');
});
fin('sante2_retours_gs_test');
