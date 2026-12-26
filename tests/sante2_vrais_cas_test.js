/* Santé 2 : les vrais cas de la ferme et le rejeu des 61 épisodes de décembre. Les données sont HORS du dépôt :
   ARVORIK_CAS_DIR=<dossier des cas vérifiés> node tests/sante2_vrais_cas_test.js
   (cas_reels_verifie.json, cas_decembre_verifie.json, episodes_decembre_v4.json ; listes et notes réelles dans ../sources).
   Sans la variable, ou sans un fichier : « SAUTÉE », jamais « OK ». */
'use strict';
const fs = require('fs'), path = require('path');
const C = require('./sante2_commun');
const {ok, bloc, fin, J, monde, vache, K} = C;
const DIR = process.env.ARVORIK_CAS_DIR || '';
const lire = f => { const p = path.join(DIR, f); if (!DIR || !fs.existsSync(p)) { console.log('SAUTÉE : ' + f + (DIR ? ' absent' : ' (ARVORIK_CAS_DIR absent)')); return null; } return JSON.parse(fs.readFileSync(p, 'utf8')); };
const reels = lire('cas_reels_verifie.json'), dec = lire('cas_decembre_verifie.json'), episodes = lire('episodes_decembre_v4.json');
const listeReelle = h => lire('../sources/listes_sante/liste_' + h + '.json');
const cas = (l, debut) => l.find(c => c.id.startsWith(debut));

/* un monde servi avec la vraie forme de la liste du PC (passe par santeApi_) */
function servir(vaches, genere, maintenant, o = {}) {
  const g = monde(maintenant || genere.slice(0, 19));
  g.liste(vaches, Object.assign({genere_le: genere}, o));
  return g;
}
const servirListe = (L, maintenant) => { const g = monde(maintenant || String(L.genere_le).slice(0, 19)); g.liste(L.vaches, L); return g; };
const vrai = x => x !== null && x !== undefined;
/* adaptateur : un cas en pourcentages → vache de la liste (normale = 100) */
function depuisPct(n, o) {
  const d = {}, no = {};
  [['lait', o.lait], ['rumination', o.rum], ['ingestion', o.ing]].forEach(([k, v]) => { d[k] = vrai(v) ? v : null; no[k] = vrai(v) ? 100 : null; });
  d.temp_lait_max = vrai(o.t) ? o.t : null; no.temp_lait_max = vrai(o.t) && vrai(o.ecart) ? Math.round((o.t - o.ecart) * 100) / 100 : null;
  const v = vache(n, {jours: o.jours, niveau: o.niveau, criteres: o.criteres, v6: o.v6, traitement: o.traitement, reproduction: o.reproduction, series: o.series});
  v.mesures = Object.assign({dernieres_24h: d}, o.series || {}); v.normale = no;
  return v;
}

if (reels) {
  const c1 = cas(reels, 'cas1-6465-2212').entree, n1 = c1.vache;
  bloc('cas 1 : note puis retard qui diminue, « à pousser »', () => {
    const v = h => vache(n1, {jours: c1.jours_lactation, v6: {heures_sans_robot: h, apprend_robot: true, groupe_robot: c1.groupe_horizon, origine: 'plessala'},
      d: {rumination: c1.rumination_24h, ingestion: c1.ingestion_24h, temp_lait_max: c1.temp_lait, lait: c1.lait_24h}, n: {rumination: c1.rumination_normale, ingestion: c1.ingestion_normale, lait: null, temp_lait_max: null}});
    const g = servir([v(20)], '2026-12-21T05:03:00'); g.note(n1, {qui: 'Kevin', role: 'kevin', texte: c1.note_kevin.texte_propre});
    g.liste([v(c1.heures_sans_traite)], {genere_le: '2026-12-22T06:20:00'}); g.heure('2026-12-22T06:21:00');
    const a = g.a(n1);
    ok(!a || a.etat !== 'aggrave', 'ne s\'aggrave pas (retard 20 h à la note, 14,3 h ensuite)');
    const g2 = servir([v(c1.heures_sans_traite)], '2026-12-22T06:20:00', '2026-12-22T06:21:00');
    ok(() => g2.a(n1).bloc === 'a_pousser' && !g2.a(n1).diagnostic_obligatoire && /^À pousser · pas traite depuis 14 h/.test(g2.a(n1).ligne), 'sans note : « à pousser », aucune question');
  });
  bloc('cas 1, deux jours plus tôt', () => {
    const c = cas(reels, 'cas1-6465-2012').entree;
    const g = servir([vache(n1, {jours: 1, niveau: c.attention_horizon, v6: {heures_sans_robot: c.heures_sans_traite, apprend_robot: true, groupe_robot: c.groupe_horizon},
      d: {rumination: c.rumination_24h, ingestion: c.ingestion_24h, temp_lait_max: c.temp_lait}, n: {rumination: c.rumination_normale, ingestion: c.ingestion_normale, temp_lait_max: null}})], '2026-12-20T05:40:00');
    ok(() => g.a(n1).niveau_alerte === 'a_surveiller' && !!g.a(n1).a_pousser && g.a(n1).nb_signes === 0 && !g.a(n1).diagnostic_obligatoire, 'à surveiller, « à pousser », 0 signe');
  });
  bloc('cas2a : seule une vache apprend', () => {
    const c = cas(reels, 'cas2a').entree, fins = c.fin_apprentissage;
    const vs = c.vaches.map(n => vache(n, {v6: {heures_sans_robot: 14, apprend_robot: fins[n] === null, apprentissage_fini_le: fins[n], origine: 'plessala'}}));
    const g = servir(vs, '2026-12-22T05:40:00');
    const l = g.pour().vaches.map(v => [String(v.numero), v.attention]);
    ok(l.filter(x => x[1].a_pousser).map(x => x[0]).join() === n1, 'une seule apprend le robot');
    ok(l.filter(x => !x[1].a_pousser).length === 13 && l.filter(x => !x[1].a_pousser).every(x => x[1].nb_signes === 1 && x[1].bloc === 'a_surveiller'), 'les 13 autres : le retard redevient 1 signe, à surveiller, sans question');
  });
  const L1 = listeReelle('20261221_0503'), L2 = listeReelle('20261222_0620');
  const notes = lire('../sources/A5b/sheet_Sante_attention.json');
  if (L1 && L2 && notes) bloc('cas2b : la note de groupe, sur les listes réelles (sans champ neuf)', () => {
    const r = notes.values.find(x => x[2] === n1 && x[4] === 'note');
    const g = servirListe(L1, '2026-12-21T06:44:00');
    const rep = {statut: 'compris', note_id: r[10], categorie: r[8], texte_propre: r[7], actions: []};
    g.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: n1, texte: r[6]}, rep);
    ok(() => rep.regle_proposee.motifs.join() === 'retard_robot' && rep.regle_proposee.critere === 'apprentissage' && rep.regle_proposee.animaux.indexOf(n1) >= 0, 'la vraie note de Kevin propose la règle');
    ok(() => g.ecrire(K, 'sante.regle_decider', {id: rep.regle_proposee.id, decision: 'valider'}).ok, 'validée en 1 clic');
    g.liste(L2.vaches, L2); g.heure('2026-12-22T06:21:00');
    ok(() => { const a = g.a(n1); return !a || (a.etat !== 'aggrave' && a.bloc === 'a_pousser' && !a.diagnostic_obligatoire); }, 'le lendemain : pas de retour en alerte');
    const L3 = J(L2), v = L3.vaches.find(x => String(x.numero) === n1);
    v.mesures.dernieres_24h.temp_lait_max = 40.2;
    g.liste(L3.vaches, L3);
    ok(() => g.a(n1).bloc === 'a_examiner' && g.a(n1).diagnostic_obligatoire, 'un vrai signe (T° du lait 40,2) passe quand même');
  });
  if (L2 && episodes) bloc('compatibilité : liste réelle du 22/12 sans champ neuf', () => {
    const g = servirListe(L2, '2026-12-22T06:30:00');
    const n = id => cas(reels, id).entree.vache;
    ok(() => g.pour().vaches.length === L2.vaches.length && g.pour().vaches.every(v => v.attention && v.attention.bloc), 'aucune erreur, un bloc par vache');
    ok(() => g.a(n1).nb_signes === 1 && g.a(n1).niveau_alerte === 'a_surveiller', 'cas 1 : 1 signe, à surveiller');
    const a = () => g.a(n('cas3a'));
    ok(() => a().niveau_alerte === 'a_examiner' && a().quartier === 'ARG' && !a().a_pousser, 'cas 3 : à examiner, arrière gauche (liste réelle)');
    ok(() => g.pour().vaches.find(v => String(v.numero) === episodes.reperes.alerte_robot).attention.niveau_alerte === 'a_examiner', 'liste réelle : l\'alerte du robot + retard = à examiner');
  });
  bloc('cas 3 (en chiffres)', () => {
    const c = cas(reels, 'cas3a').entree;
    const g = servir([vache(c.vache, {jours: c.jours_lactation, criteres: ['Chute de lait', 'Indication Cellules'], v6: {cellules: c.cellules_derniere, heures_sans_robot: c.heures_depuis_traite},
      d: {lait: c.lait_24h, ingestion: c.ingestion_24h, rumination: c.rumination_24h, temp_lait_max: c.temp_lait}, n: {lait: c.lait_reference, ingestion: c.ingestion_normale, rumination: c.rumination_normale, temp_lait_max: c.temp_lait_normale},
      q: {AVG: {conductivite: 63}, AVD: {conductivite: 64}, ARG: {conductivite: 73}, ARD: {conductivite: 64}}})], '2026-12-22T06:20:00');
    ok(() => g.a(c.vache).bloc === 'a_examiner' && g.a(c.vache).nb_graves >= 1, 'reste « à examiner » (T° du lait +1,1 °C)');
  });
  bloc('cas 4a', () => {
    const c = cas(reels, 'cas4a').entree;
    const g = servir([vache(c.vache, {jours: c.jours_lactation, niveau: c.attention_horizon, d: {lait: c.lait_24h, ingestion: c.ingestion_24h, rumination: c.rumination_24h, temp_lait_max: c.temp_lait},
      n: {lait: c.lait_moy4j, ingestion: c.ingestion_moy4j, rumination: c.rumination_moy4j, temp_lait_max: null}})], '2026-11-13T09:58:00');
    ok(() => g.a(c.vache).bloc === 'a_examiner', 'lait 74 %, ingestion 57 % : à examiner');
  });
  bloc('« À REVOIR » du 16/11 (cas 4b)', () => {
    const c = cas(reels, 'cas4b').entree;
    const g = servir(c.vaches.map(v => ({numero: v.numero, jours_lactation: 150, mesures: v.mesures})), '2026-11-16T08:28:00');
    const R = g.G.santeSignesReglages_();
    const revoir = () => g.pour().vaches.filter(v => g.G.santeSignesBaisses_(v, null, R, '2026-11-16T08:28:00').length >= 2).map(v => v.numero);
    ok(() => c.vaches.length === 11 && revoir().length === 0, 'règle « 2 signes −20 % » : 0 vache sur 11');
  });
  bloc('cas 5 : primipare qui apprend le robot, avec mamelle', () => {
    const c = cas(reels, 'cas5a').entree;
    const g = servir([vache(c.vache, {jours: c.jours_lactation, v6: {apprend_robot: true, heures_sans_robot: c.heures_sans_traite, cellules: c.cellules_derniere},
      pourquoi: ['Pas venue au robot depuis 13 h'], criteres: ['Indication Cellules'], d: {temp_lait_max: c.temp_lait}, n: {temp_lait_max: null}})], '2026-12-08T05:50:00');
    const a = () => g.a(c.vache);
    ok(() => a().niveau_alerte === 'a_examiner' && !!a().a_pousser, '08/12 : à examiner (mamelle) et « à pousser aussi »');
    ok(() => a().signes.find(s => s.code === 'retard_robot').neutralise.par === 'apprentissage' && a().signes.some(s => s.code === 'cellules_1m' && !s.neutralise), '… ce sont les cellules qui alertent, pas le retard');
    const d = cas(reels, 'cas5b').entree;
    const g2 = servir([vache(d.vache, {jours: d.jours_lactation, v6: {apprend_robot: true, heures_sans_robot: d.heures_sans_traite, cellules: d.cellules},
      d: {rumination: d.rumination_24h, ingestion: d.ingestion_24h, temp_lait_max: d.temp_lait}, n: {rumination: d.rumination_mediane_J14_J7, ingestion: d.ingestion_mediane_J14_J7, temp_lait_max: null}})], '2026-12-22T06:20:00');
    ok(() => g2.a(d.vache).bloc === 'a_pousser' && g2.a(d.vache).nb_signes === 0, '22/12 : « à pousser », 0 signe');
  });
  bloc('liste de 30 h et de 78 h (cas 6a, 6b)', () => {
    if (!L2) return;
    for (const id of ['cas6a', 'cas6b']) {
      const c = cas(reels, id).entree, g = servirListe(L2, c.maintenant + ':00');
      ok(() => g.pour().perime.oui && Math.abs(g.pour().perime.age_h - c.age_liste_h) <= 0.1, id + ' : périmée (' + c.age_liste_h + ' h)');
      ok(() => g.pour().vaches.every(v => !v.attention.diagnostic_obligatoire && !v.attention.temperatures_obligatoires && v.attention.retard_h === null), id + ' : aucune question, heures cachées');
      const avant = g.feuilles.Messages ? g.feuilles.Messages.d.length : 0; g.G.santeAttentionPrevenir_({});
      ok((g.feuilles.Messages ? g.feuilles.Messages.d.length : 0) === avant, id + ' : aucun message');
    }
  });
  /* la vache morte : listes réelles. Note le 12/12, liste du 13/12 */
  const A = listeReelle('20261212_0958'), B = listeReelle('20261213_1005');
  if (A && B && episodes) bloc('vache morte le 14/12 : ni la note ni le soin ne cachent l\'aggravation ; lait « inconnu »', () => {
    const n = episodes.reperes.morte, va = B.vaches.concat(B.suivi || []).find(v => String(v.numero) === n);
    const avant = J(va); avant.mesures.dernieres_24h = {rumination: 500, ingestion: 90, lait: 55, temp_lait_max: 38.3}; avant.criteres = []; avant.niveau_attention = 20; delete avant.traitement; delete avant.pourquoi;
    const g = servir([avant], '2026-12-12T09:39:00');
    g.note(n, {texte: 'vue'});
    g.liste([va], {genere_le: B.genere_le}); g.heure(String(B.genere_le).slice(0, 19));
    ok(() => g.a(n).bloc === 'a_examiner' && g.a(n).etat === 'aggrave', 'revient « à examiner » le 13/12 malgré la note et le soin du 12/12');
    const vh = J(va); vh.v6 = Object.assign({}, vh.v6, {heures_sans_robot: 31.7}); g.liste([vh], {genere_le: B.genere_le});
    ok(() => g.a(n).signes.every(s => !/^lait/.test(s.code)), 'avec 31,7 h sans traite : le lait affiché (57 kg) n\'est pas cru');
    /* la vraie alerte que la règle de départ ratait */
    const nc = episodes.reperes.conductivite;
    const g2 = servirListe(A, String(A.genere_le).slice(0, 19));
    ok(() => g2.a(nc).bloc === 'a_examiner' && g2.a(nc).signes.some(s => s.code === 'mammite_conductivite'), 'liste du 12/12 : à examiner (« Mammite » + « Conductivité »)');
  });
}

/* les vraies listes et la vraie note du contrôle qualité (E1, E3, E5, E11) : les données telles qu'elles sont, sans rien ajouter */
const cq = lire('cas_cq.json');
if (cq) {
  const notes = lire('../sources/A5b/sheet_Sante_attention.json');
  const L = cq.e1.listes.map(listeReelle), n = cq.e1.vache;
  if (L.every(Boolean) && notes) bloc('CQ E1 : la vraie note, les vraies listes du 21 et du 22/12, règle NON validée', () => {
    const r = notes.values.find(x => x[2] === n && x[4] === 'note');
    const g = servirListe(L[0], '2026-12-21T06:44:00');
    ok(!L[0].vaches.some(v => String(v.numero) === n), 'CQ E1 : elle n\'est pas dans la liste du jour de la note (retard inconnu)');
    g.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: n, motif: 'note', texte: r[6], source: 'vocal'}, {statut: 'compris', note_id: r[10], categorie: r[8], texte_propre: r[7], actions: []});
    L.slice(1).forEach(x => {
      g.liste(x.vaches, x); g.heure(String(x.genere_le).slice(0, 19));
      ok(() => { const a = g.a(n); return !a || (a.etat !== 'aggrave' && !a.diagnostic_obligatoire && !a.temperatures_obligatoires); }, 'CQ E1 : liste du ' + String(x.genere_le).slice(0, 16) + ' : pas de « s\'aggrave », aucune question');
    });
  });
  const L3 = listeReelle(cq.e3.liste);
  if (L3) bloc('CQ E3 : soin fini depuis 13 jours, vraie liste', () => {
    const g = servirListe(L3), a = () => g.a(cq.e3.vache);
    ok(() => a().bloc === 'a_examiner' && a().nb_signes >= 2, 'CQ E3 : à examiner (lait, quartier, cellules)');
    ok(() => a().ligne.indexOf('soin fini le ' + cq.e3.fin_soin + ' (rechute possible)') >= 0, 'CQ E3 : la carte dit la fin du soin');
  });
  const L5 = listeReelle(cq.e5.liste);
  if (L5) bloc('CQ E5 : vache sans normale, vraie liste', () => {
    const g = servirListe(L5), a = () => g.a(cq.e5.vache);
    ok(() => !L5.vaches.find(v => String(v.numero) === cq.e5.vache).normale, 'CQ E5 : la liste n\'a pas de normale pour elle');
    ok(() => a().bloc === 'a_examiner' && a().signes.some(s => s.code === 'lait') && a().signes.some(s => s.code === 'ingestion'), 'CQ E5 : lait et ingestion contre les 4 jours : à examiner');
  });
  const F0 = cq.f1 && listeReelle(cq.f1.liste_note), F1 = cq.f1 && listeReelle(cq.f1.liste);
  if (F0 && F1 && notes) bloc('CQ F1 : la vraie note replacée la veille, la vraie liste avec « Temps d\'absence »', () => {
    const n = cq.f1.vache, r = notes.values.find(x => x[2] === n && x[4] === 'note');
    const g = servirListe(F0);
    g.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: n, motif: 'note', texte: r[6], source: 'vocal'}, {statut: 'compris', note_id: r[10], categorie: r[8], texte_propre: r[7], actions: []});
    g.liste(F1.vaches, F1); g.heure(String(F1.genere_le).slice(0, 19));
    ok(() => (F1.vaches.find(v => String(v.numero) === n).criteres || []).some(x => /Temps d.absence/.test(x)), 'CQ F1 : la vraie liste porte le critère « Temps d\'absence »');
    ok(() => { const a = g.a(n); return !a || (a.etat !== 'aggrave' && !a.diagnostic_obligatoire && !a.temperatures_obligatoires); }, 'CQ F1 : pas de « s\'aggrave », aucune question');
  });
  const Ll = cq.lait && listeReelle(cq.lait.liste);
  if (Ll) bloc('CQ 9478 : deux chiffres de lait sur la vraie liste', () => {
    const g = servirListe(Ll), a = () => g.a(cq.lait.vache);
    ok(() => a().bloc === 'a_examiner' && a().signes.some(s => s.code === 'lait') && a().signes.some(s => s.code === 'quartier'), 'CQ 9478 : lait et quartier : à examiner');
  });
  const L2 = cq.f2 && listeReelle(cq.f2.liste);
  if (L2) bloc('CQ F2 : mammites en soin qui vont mieux, vraie liste', () => {
    const g = servirListe(L2);
    cq.f2.vaches.forEach(n => ok(() => { const a = g.a(n); return a.bloc === 'a_examiner' && !a.diagnostic_obligatoire; }, 'CQ F2 : ' + n + ' : à examiner, sans diagnostic obligatoire'));
  });
  if (cq.g1 && notes) bloc('CQ G1 : 6465, vraie note, vraie liste du 22/12 avec le lait mis bas, règle NON validée', () => {
    const n = cq.g1.vache, r = notes.values.find(x => x[2] === n && x[4] === 'note');
    for (const base of cq.g1.listes_note) {
      const L0 = listeReelle(base), L1 = listeReelle(cq.g1.liste);
      if (!L0 || !L1) continue;
      const g = servirListe(L0);
      g.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: n, motif: 'note', texte: r[6], source: 'vocal'}, {statut: 'compris', note_id: r[10], categorie: r[8], texte_propre: r[7], actions: []});
      const L = JSON.parse(JSON.stringify(L1)), v = L.vaches.find(x => String(x.numero) === n);
      g.liste(L.vaches, L); g.heure(String(L.genere_le).slice(0, 19));
      ok(() => { const a = g.a(n); return !a || (a.etat !== 'aggrave' && !a.diagnostic_obligatoire); }, 'CQ G1 : note du ' + base + ', vraie liste telle quelle : aucune question');
      v.mesures.dernieres_24h.lait = cq.g1.lait; if (v.valeurs) v.valeurs.S057 = cq.g1.lait;
      g.liste(L.vaches, L);
      ok(() => { const a = g.a(n); return !!a && a.bloc === 'a_examiner' && a.diagnostic_obligatoire && a.signes.some(s => s.code === 'lait_50'); }, 'CQ G1 : note du ' + base + ', lait effondré : à examiner');
    }
  });
  cq.e11.forEach(c => {
    const x = listeReelle(c.liste);
    if (x) bloc('CQ E11 : alerte cellules, chiffre dans valeurs.S007', () => {
      const g = servirListe(x), a = () => g.a(c.vache);
      ok(() => a().niveau_alerte === 'a_examiner' && a().signes.some(s => s.code === 'cellules_1m') && a().ligne.indexOf(c.cellules) === 0, 'CQ E11 : ' + c.liste + ' : à prélever, ' + c.cellules + ' cellules');
    });
  });
}

if (dec) bloc('les 8 cas de décembre', () => {
  const un = (id, o, maintenant) => {
    const e = cas(dec, id).entree, n = e.animal, heure = e.date_rapport.replace(' ', 'T') + ':00';
    const tr = (e.soins_avant || [])[0];
    const v = depuisPct(n, Object.assign({jours: e.jours_lait, niveau: e.niveau_horizon, criteres: e.motifs_horizon.map(m => m.motif), lait: e.lait_pct, rum: e.rumination_pct, ing: e.ingestion_pct,
      t: e.T_lait_max, ecart: e.T_lait_ecart, v6: {heures_sans_robot: e.heures_sans_traite, cellules: Number((e.motifs_horizon.find(m => m.motif === 'Indication Cellules') || {}).valeur) || null, cellules_max_48h: e.cellules_milliers_max48h},
      traitement: tr ? {maladie: tr.maladie, debut: tr.date} : null}, o || {}));
    const g = servir([v], heure, heure);
    return g.a(n);
  };
  ok(() => un('DEC-01').bloc === 'a_prelever', 'DEC-01 : à prélever');
  const series = {jours: ['2026-12-07', '2026-12-08', '2026-12-09'], rumination: [100, 100, 100], ingestion: [100, 100, 100]};
  const e2 = cas(dec, 'DEC-02').entree, f2 = {jours: e2.jours_lait, rum: 100 + e2.variation_vs_4j_pct.rumination, ing: 100 + e2.variation_vs_4j_pct.ingestion, lait: null, series};
  ok(() => { const a = un('DEC-02', f2); return a.bloc === 'a_examiner' && /^À revoir/.test(a.ligne); }, 'DEC-02 : en soin, encore listée, 2 baisses de 21 % → à revoir (règle du 16/11)');
  ok(() => un('DEC-02', Object.assign({}, f2, {series: null})).bloc === 'en_traitement', 'DEC-02 sans les séries : « en traitement »');
  ok(() => { const a = un('DEC-02', Object.assign({}, f2, {traitement: null, series: null})); return a.bloc === 'a_examiner' && a.nb_signes === 2; }, 'DEC-02 sans le soin : à examiner (2 signes)');
  ok(() => { const a = un('DEC-03'); return a.bloc === 'a_examiner' && a.nb_graves === 2; }, 'DEC-03 : à examiner, 2 graves');
  ok(() => { const a = un('DEC-04'); return a.niveau_alerte === 'a_surveiller' && !a.diagnostic_obligatoire; }, 'DEC-04 : à surveiller, aucune question');
  ok(() => un('DEC-05').bloc === 'a_prelever', 'DEC-05 : 970 mais 2 016 en 48 h → à prélever');
  ok(() => un('DEC-05', {v6: {cellules: 970}}).niveau_alerte === 'a_surveiller', 'DEC-05 sans le maximum des 48 h : à surveiller');
  ok(() => un('DEC-06').bloc === 'en_traitement', 'DEC-06 : en traitement');
  ok(() => { const a = un('DEC-07', {reproduction: 'Ne pas inséminer'}); return a.bloc === 'a_examiner' && /réforme déjà décidée/.test(a.ligne); }, 'DEC-07 : à examiner, « réforme déjà décidée »');
  ok(() => { const a = un('DEC-08'); return a.niveau_alerte === 'a_surveiller' && a.nb_signes === 0; }, 'DEC-08 : à surveiller, 0 signe');
});

if (episodes) bloc('rejeu des 61 épisodes de décembre', () => {
  const EP = episodes.episodes;
  const jouer = (avecSoins) => EP.map(e => {
    const lignes = e.lignes.map(l => {
      const q = {}; l.criteres.forEach(c => { const m = /^Mammite (AvG|AvD|ArG|ArD)/.exec(c); if (m) q[m[1].toUpperCase()] = {alerte: true}; });
      const v = {numero: e.animal, jours_lactation: l.jours, niveau_attention: l.niveau || 0, criteres: l.criteres,
        mesures: Object.assign({dernieres_24h: l.d}, l.series), normale: l.normale,
        v6: {quartiers: q, heures_sans_robot: l.heures_sans_robot, cellules: l.cellules, cellules_max_48h: l.cellules_max_48h, ingestion_pct_fraiches: l.ingestion_pct_fraiches, apprend_robot: l.apprend_robot, groupe_robot: l.groupe}};
      if (avecSoins && l.traitement) v.traitement = l.traitement;
      const h = l.quand + ':00', g = servir([v], h, h);
      return g.a(String(e.animal));
    });
    return {e, a: lignes.find(a => a && a.niveau_alerte === 'a_examiner') || lignes[0], examiner: lignes.some(a => a && a.niveau_alerte === 'a_examiner'), lignes};
  });
  const bilan = (nom, r) => {
    const c = (cl, ex) => r.filter(x => x.e.classe === cl && x.examiner === ex);
    const noms = l => l.map(x => x.e.animal + '(' + x.e.lignes[0].quand.slice(8, 10) + '/' + x.e.lignes[0].quand.slice(5, 7) + ',' + x.lignes[0].bloc + ')').join(' ');
    console.log('  ' + nom + ' : à examiner ' + r.filter(x => x.examiner).length + ' / à surveiller ' + r.filter(x => !x.examiner).length +
      ' | vraies ' + c('VRAIE', true).length + '/' + (c('VRAIE', true).length + c('VRAIE', false).length) + ' ratées : ' + (noms(c('VRAIE', false)) || 'aucune') +
      ' | fausses évitées ' + c('FAUSSE', false).length + '/' + (c('FAUSSE', true).length + c('FAUSSE', false).length) + ' gardées : ' + noms(c('FAUSSE', true)) +
      ' | inconnues à examiner ' + c('INCONNU', true).length + '/10');
    return {ratees: c('VRAIE', false), fausses: c('FAUSSE', false).length};
  };
  ok(EP.length === 61 && EP.filter(e => e.classe === 'VRAIE').length === 23 && EP.filter(e => e.classe === 'FAUSSE').length === 28, '61 épisodes, 23 vraies, 28 fausses (classement V4)');
  let s, t;
  ok(() => { s = bilan('signes seuls (sans le bloc « en traitement »)', jouer(false)); return s.ratees.length === 0; }, 'signes seuls : 0 vraie alerte classée « à surveiller »');
  ok(() => { t = bilan('comme dans l\'appli (avec les soins)', jouer(true)); return t.ratees.every(x => x.lignes.some(a => a.bloc === 'en_traitement')); }, 'avec les soins : les seules vraies « à surveiller » sont des vaches déjà « en traitement »');
  ok(() => s.fausses >= 17 && t.fausses >= 17, 'au moins 17 fausses évitées sur 28');
});
fin('sante2_vrais_cas_test');
