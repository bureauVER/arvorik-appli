/* APPLI-18 (H-3, tâche 26) : suivi par Horizon d'une vache soignée. node tests/h3_suivi_gs_test.js */
'use strict';
const T = require('./h3_commun');
const {ok, bloc, fin, J, E, monde, soignee, liste, pour, etat, veille, lignes, journal, QN} = T;
const vu = (g, o, num = '9801') => { liste(g, [soignee(num, o)]); return etat(g, num); };

bloc('l\'erreur du 02/01 : des courbes qui s\'améliorent ne suffisent pas', () => {
  const g = monde('2026-12-22T14:00:00');
  const etats = []; let s = {};
  [[181, 3400, 310], [165, 3000, 400], [150, 2600, 480], [134, 2300, 500], [90, 900, 500], [70, 150, 505]].forEach(([c, cel, rum], i) => {
    const h = '2026-12-' + (22 + i);
    g.heure(h + 'T14:00:00');
    liste(g, [soignee('9801', {d: {lait: 22, ingestion: 150, rumination: rum}, cond: {AVD: c}, al: {AVD: c > 80}, v6: {cellules: cel}})], [], {genere_le: h + 'T13:00:00'});
    etats.push(etat(g, '9801').etat); s = veille(g, s);
  });
  ok(() => etats.length === 6 && !etats.includes('guerie'), 'jamais « guérie » sur 6 passages (' + etats.join() + ')');
  ok(() => { const x = etat(g, '9801'); return x.manque.some(m => m === 'ingestion à 50 % de sa normale') && x.manque.some(m => m === 'lait à 55 % de sa normale') && x.geste === 'température, premiers jets, quartier'; }, 'dit ce qui manque et le geste (mammite)');
  ok(() => journal(g, '9801').every(r => r[7] !== 'guerie'), 'aucune ligne « guerie »');
});

bloc('tout est revenu', () => {
  const g = monde('2026-12-22T08:00:00');
  const x = vu(g, {});
  ok(() => x.etat === 'guerie' && !x.manque.length, 'guérie sans visite (' + x.etat + ' ; ' + x.manque.join() + ')');
  ok(() => ['lait', 'ingestion', 'rumination', 'T° du lait', 'conductivité', 'alertes'].every(k => x.revenu.includes(k)), 'les 6 choses revenues');
  ok(() => vu(g, {d: {lait: 36, ingestion: 270, rumination: 450, temp_lait_max: 39.4}, cond: {AVD: 76}}).etat === 'guerie', 'pile à 90 %, T° +0,8, conductivité sous +10 % : guérie');
});

bloc('une seule chose manque, l\'une après l\'autre', () => {
  const g = monde('2026-12-22T08:00:00');
  const cas = [
    ['lait', {d: {lait: 35.9}}, /lait à 89/], ['ingestion', {d: {ingestion: 269}}, /ingestion à 89/], ['rumination', {d: {rumination: 449}}, /rumination à 89/],
    ['T° +1', {d: {temp_lait_max: 39.6}, n: {temp_lait_max: 38.6}}, /T° du lait/], ['T° 39,5', {d: {temp_lait_max: 39.5}, n: {temp_lait_max: 39.2}}, /39,5/],
    ['conductivité haute', {cond: {ARG: 77}}, /conductivité arrière gauche haute/], ['quartier en alerte', {al: {AVD: true}}, /en alerte/],
    ['alerte du robot', {criteres: ['Aliment restant']}, /alerte : aliment restant/], ['niveau d\'attention', {niveau: 12}, /Attentions Santé/]
  ];
  cas.forEach(([nom, o, re]) => {
    const v = soignee('9801', o); liste(g, [v]); const x = etat(g, '9801');
    ok(() => x.etat !== 'guerie' && x.manque.some(m => re.test(m)), nom + ' : pas guérie (' + x.etat + ' ; ' + x.manque.join() + ')');
  });
});

bloc('mesure absente = pas revenue', () => {
  const g = monde('2026-12-22T08:00:00');
  [['lait', {d: {lait: null}}], ['ingestion', {d: {ingestion: null}}], ['rumination', {d: {rumination: null}}], ['T° du lait', {d: {temp_lait_max: null}}],
   ['normale', {n: {ingestion: null}}], ['un quartier sans mesure', {cond: {ARD: null}}]].forEach(([nom, o]) => {
    const x = vu(g, o);
    ok(() => x.etat === 'a_revoir', nom + ' absente → à revoir (' + x.etat + ')');
  });
  const v = soignee('9801'); v.v6 = {}; liste(g, [v]);
  ok(() => etat(g, '9801').etat === 'a_revoir', 'aucun quartier écrit → à revoir');
  const v2 = soignee('9801'); Object.values(v2.v6.quartiers).forEach(q => delete q.conductivite_normale); liste(g, [v2]);
  ok(() => etat(g, '9801').etat === 'a_revoir', 'mammite sans normale de quartier → à revoir');
  const v3 = soignee('9801', {traitement: {maladie: 'Boiterie', debut: '2026-12-19'}}); Object.values(v3.v6.quartiers).forEach(q => delete q.conductivite_normale); liste(g, [v3]);
  ok(() => etat(g, '9801').etat === 'guerie', 'boiterie sans normale de quartier : l\'absence d\'alerte suffit');
  const f = vu(g, {jours: 6});
  ok(() => f.etat === 'a_revoir' && f.manque.some(m => /pas de normale \(fraîche/.test(m)), 'fraîche vêlée : pas de normale, donc pas revenue');
});

bloc('48 h, liste trop vieille, export manquant, absente de la liste', () => {
  const g = monde('2026-12-20T08:00:00');
  ok(() => { const v = soignee('9801'); liste(g, [v], [], {genere_le: '2026-12-20T06:00:00'}); return etat(g, '9801').etat === 'suivie'; }, 'avant 48 h : suivie, même si tout va bien');
  g.heure('2026-12-22T08:00:00');
  liste(g, [soignee('9801')], [], {genere_le: '2026-12-21T05:00:00'});
  ok(() => { const x = etat(g, '9801'); return x.etat === 'a_revoir' && x.manque.some(m => /trop vieille/.test(m)); }, 'liste de 27 h : pas guérie');
  liste(g, [soignee('9801')], [], {exports_manquants: ['activite']});
  ok(() => etat(g, '9801').etat === 'a_revoir', 'export manquant : pas guérie');
  liste(g, [soignee('9801')], [], {exports_manquants: ['lots']});
  ok(() => etat(g, '9801').etat === 'a_revoir', 'même un export pas obligatoire manquant : pas guérie');
  liste(g, [soignee('9801', {d: {lait: 20}})]); veille(g);
  liste(g, []);
  ok(() => { const x = etat(g, '9801'); return x && x.etat === 'a_revoir' && /pas dans la liste/.test(x.manque[0]); }, 'disparue de la liste : à revoir, jamais oubliée');
  const g2 = monde('2026-12-22T08:00:00'); liste(g2, [], [soignee('9802')]);
  ok(() => etat(g2, '9802').etat === 'guerie', 'vache de la liste « suivi » : jugée pareil');
});

bloc('dégradation à 12 h', () => {
  const g = monde('2026-12-19T14:00:00');
  liste(g, [soignee('9801', {d: {lait: 34}})], [], {genere_le: '2026-12-19T13:00:00'}); let s = veille(g);
  ok(() => etat(g, '9801').etat === 'suivie' && !lignes(g, 'Messages').some(r => r.join().includes('dégrade')), 'au début du soin : suivie, pas de message');
  g.heure('2026-12-20T00:00:00');
  liste(g, [soignee('9801', {d: {lait: 24, temp_lait_max: 40.1}})], [], {genere_le: '2026-12-19T23:00:00'});
  ok(() => { const x = etat(g, '9801'); return x.etat === 'degradee' && x.manque.some(m => /40,1/.test(m)); }, '12 h après : dégradée sans attendre 48 h');
  const urgents = () => lignes(g, 'Messages').filter(r => r.join().includes('dégrade après un soin')).length;
  s = veille(g, s); const n1 = urgents(); s = veille(g, s);
  ok(() => n1 >= 1 && urgents() === n1, 'un message URGENT, une seule fois pour la même liste (' + n1 + ', ' + urgents() + ')');
});

bloc('une ligne seulement quand l\'état change', () => {
  const g = monde('2026-12-22T08:00:00');
  g.executer('ongletApi_("Sante_suivi", ["Horodatage","Heure (téléphone)","Prénom","Id passage","Animal","Événement"]).appendRow([new Date(), "", "Elise", "P1", "9801", "appel Kevin"]);');
  liste(g, [soignee('9801', {d: {lait: 30}})]);
  pour(g); ok(() => journal(g).length === 0, 'lire la liste n\'écrit rien');
  veille(g); g.heure('2026-12-22T15:00:00'); veille(g);
  ok(() => journal(g, '9801').length === 1 && journal(g)[0][7] === 'a_revoir', '2 passages le même jour = 1 ligne');
  ok(() => lignes(g, 'Sante_suivi')[0][5] === 'appel Kevin', 'les anciennes lignes de « Sante_suivi » restent');
});

bloc('guérie, puis rechute au 9e jour ; clôture à 30 jours', () => {
  const g = monde('2026-12-22T08:00:00');
  liste(g, [soignee('9801')]); let s = veille(g);
  ok(() => journal(g, '9801').map(r => r[7]).join() === 'guerie', 'guérie notée');
  g.heure('2026-12-24T08:00:00'); liste(g, [soignee('9801', {d: {rumination: 440}, traitement: null})], [], {genere_le: '2026-12-24T06:00:00'});
  ok(() => etat(g, '9801').etat === 'guerie', 'guérie : un petit manque sans dégradation ni soin ne la remonte pas');
  g.heure('2026-12-28T08:00:00'); liste(g, [soignee('9801', {d: {lait: 20}, al: {AVD: true}, traitement: null})], [], {genere_le: '2026-12-28T06:00:00'});
  ok(() => etat(g, '9801').etat === 'degradee' && etat(g, '9801').rechute, '9e jour : dégradée, rechute');
  s = veille(g, s);
  ok(() => journal(g, '9801').map(r => r[7]).join() === 'guerie,rechute,degradee', 'ligne « rechute » ajoutée (' + journal(g).map(r => r[7]) + ')');

  const g2 = monde('2026-12-22T08:00:00'); liste(g2, [soignee('9801')]); veille(g2);
  g2.heure('2026-12-28T08:00:00'); liste(g2, [soignee('9801', {traitement: {maladie: 'Mammite', debut: '2026-12-27'}})], [], {genere_le: '2026-12-28T06:00:00'});
  ok(() => etat(g2, '9801').rechute && etat(g2, '9801').etat === 'suivie', 'nouveau soin de la même maladie : rechute, suivie à nouveau');
  veille(g2);
  ok(() => journal(g2, '9801').map(r => r[7]).join() === 'guerie,rechute,suivie', 'lignes : guerie, rechute, suivie');

  const g3 = monde('2026-12-22T08:00:00'); liste(g3, [soignee('9801')]); veille(g3);
  g3.heure('2027-01-19T08:00:00'); liste(g3, [soignee('9801', {traitement: null})], [], {genere_le: '2027-01-19T06:00:00'}); veille(g3);
  ok(() => journal(g3).length === 2 && /^clos/.test(journal(g3)[1][8]) && !etat(g3, '9801'), '30 jours : clôture « guerie », plus suivie');
  const g4 = monde('2026-12-22T08:00:00'); liste(g4, [soignee('9801', {d: {lait: 20}})]); veille(g4);
  g4.heure('2027-01-25T08:00:00'); liste(g4, [soignee('9801', {d: {lait: 20}, traitement: null})], [], {genere_le: '2027-01-25T06:00:00'});
  ok(() => /a_revoir|degradee/.test(etat(g4, '9801').etat), 'pas guérie à 30 jours : elle ne disparaît pas');
});

bloc('visite notée, clôture à la main, réformée', () => {
  const g = monde('2026-12-22T08:00:00');
  liste(g, [soignee('9801', {d: {ingestion: 200}})]);
  ok(() => etat(g, '9801').etat === 'a_revoir', 'à revoir');
  g.executer('santeOnglet_("Sante_controles", SANTE_ENTETES_CONTROLES).appendRow([new Date("2026-12-22T07:00:00"), "c1", "s", "\'9801", 3, "", "", "mieux", "Elise"]);');
  ok(() => etat(g, '9801').etat === 'suivie', 'visite « mieux » notée : on attend 48 h de plus');
  g.heure('2026-12-24T09:00:00'); liste(g, [soignee('9801', {d: {ingestion: 200}})], [], {genere_le: '2026-12-24T06:00:00'});
  ok(() => etat(g, '9801').etat === 'a_revoir', '48 h après la visite : elle revient');
  ok(() => g.ecrire(E, 'sante.suivi_clore', {animal: '9801', etat: 'morte'}).ok && !etat(g, '9801'), 'clôture « morte » à la main');
  ok(() => !g.ecrire(E, 'sante.suivi_clore', {animal: '9801', etat: 'oui'}).ok, 'état inconnu refusé');
  const g2 = monde('2026-12-22T08:00:00'); liste(g2, [soignee('9801', {d: {ingestion: 200}})]);
  g2.executer('ongletApi_("Réformes", ["Animal","Date de départ","Noté le","Par","Id note","Note","Fin du délai viande","Départ bloqué","Statut"]).appendRow(["\'9801", "", new Date(), "Kevin", "n", "", "", "", "réformée"]);');
  veille(g2);
  ok(() => journal(g2).map(r => r[7]).join() === 'reformee' && !etat(g2, '9801'), 'onglet « Réformes » : clôture « reformee »');
});

bloc('veau, génisse, sans collier, vache sans soin', () => {
  const g = monde('2026-12-22T08:00:00');
  liste(g, [soignee('99101', {categorie: 'veau'}), soignee('9803', {categorie: 'génisse'}), soignee('9804', {traitement: {maladie: 'Vaccin', debut: '2026-12-19'}}), soignee('9805', {traitement: null})]);
  ok(() => etat(g, '99101').etat === 'controle_main' && etat(g, '9803').etat === 'controle_main', 'veau et génisse : contrôle à la main, jamais « guérie » par Horizon');
  ok(() => !etat(g, '9804') && !etat(g, '9805'), 'vaccin ou pas de soin : pas suivie');
});

bloc('soin de l\'appli v6 : compté depuis la 1re administration', () => {
  const g = monde('2026-12-22T08:00:00');
  g.executer('var h = []; for (var i = 0; i < 19; i++) h.push("c" + i); var sh = santeOnglet_("Sante6_soins", h);' +
    'sh.appendRow(["S1", new Date("2026-12-19T07:00:00"), "Elise", "\'9801", "vache", "M-01A", "D1", 600, "", "en cours", "", "", "", "", "", "", "{}", "{}", JSON.stringify([{fait_le: "2026-12-21T07:00:00"}])]);');
  liste(g, [soignee('9801', {traitement: null})]);
  ok(() => etat(g, '9801').etat === 'suivie' && etat(g, '9801').maladie === 'mammite', '1re administration il y a 25 h : pas encore guérie');
});

bloc('retours J+3 : pas de « guérie ? » quand Horizon répond déjà, 3 au plus', () => {
  const g = monde('2026-12-22T08:00:00');
  g.executer('var T = santeOnglet_("Sante6_traces", ["Horodatage","Id diagnostic","Prénom","Animal","Catégorie","Mode","Statut","Arbres","Dernière case","Fin","Cartes"]);' +
    '["9811","9812","9813","9814"].forEach(function (a, i) { T.appendRow([new Date("2026-12-1" + (6 + i) + "T07:00:00"), "D" + a, "Elise", "\'" + a, "vache", "A", "fini", "", "", "", ""]); });');
  g.executer('santeSoinEcrire_({id: "S1", cree_le: "2026-12-19T07:00:00", date: "2026-12-19", prenom: "Elise", animal: "9801", probleme_nom: "Mammite", produit_donne: "x", statut: "en cours", controles: []});');
  g.executer('var S = santeOnglet_("Sante6_soins", ["Id soin"]); S.appendRow(["S1", new Date("2026-12-19T07:00:00"), "Elise", "\'9801", "vache", "M-01A", "", 600, "", "en cours"]);');
  liste(g, [soignee('9801')]);
  const dus = () => { g.frais(); return J(g.G.santeRetoursCalculer_()); };
  ok(() => dus().map(x => x.animal).join() === '9811,9812,9813', '3 au plus, les plus anciennes d\'abord, pas la 9801 guérie (' + dus().map(x => x.animal) + ')');
  ok(() => g.ecrire(E, 'sante.retour_noter', {id: dus()[0].id, reponse: 'guerie'}).ok && dus().length === 2, 'une réponse compte dans les 3 du jour');
  liste(g, [soignee('9801', {d: {lait: 20}})]);
  ok(() => !dus().some(x => x.animal === '9801'), 'à revoir : pas de question non plus');
});
fin('h3_suivi_gs_test');
