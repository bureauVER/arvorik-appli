/* C2 (25/12) : 2 à 3 causes classées, un examen qui tranche (+ 1 question au plus), puis la case du paquet. Et le prélèvement
   proposé (C5). Tableaux INVENTÉS ici ; les 19 vrais tableaux si ARVORIK_V6_DIR (voir sante6_outils_m.js). */
'use strict';
const O = require('./sante6_outils_m');
const {S6, T} = O, t = O.suite('sante6_hypotheses_test'), ok = t.ok;
const M = S6.moteur, H = S6.horizon, J = x => JSON.stringify(x);
const NOW = T('2026-12-25', '07:00');

if (!S6.hypotheses) { ok(false, 'sante6/hypotheses.js absent'); t.fin(); }
else {
  const HY = S6.hypotheses;
  const faux = (id, quand, q) => ({id, quand, hypotheses: [{rang: 1, nom: 'a', signes: ['x']}, {rang: 2, nom: 'b', signes: ['y']}],
    examen: {geste: 'g', si: [{resultat: 'r1', hypothese: 1, vers: 'A-1.4/S2'}, {resultat: 'r2', hypothese: null, vers: null}]},
    question_en_plus: q ? {question: 'q ?', si: [{reponse: 'oui', hypothese: 2, vers: 'A-1.4/07'}, {reponse: 'non', hypothese: null, vers: null}]} : null});
  const C = {differentiels: {tableaux: [faux('DX-M4', {signes: ['conductivite_quartier_en_hausse']}, true), faux('DX-F7', {jours_en_lait_max: 30, signes_un_parmi: ['conductivite_haute']}),
    faux('DX-M3', {cellules_min: 1000000, sans_signe: true}), faux('DX-M5', {signes_un_parmi: ['quartier_froid']}), faux('DX-F2', {jours_en_lait_max: 30, temperature_rectale_min: 39.5})]}};
  const v = x => Object.assign({categorie: 'vache', jours_lactation: 268, cellules: 733, quartier_alerte: null}, x);
  const id = (a, at, o) => (HY.choisir(C, a, at, o) || {}).id || null;
  t.essai('choix du tableau', () => {
    ok(id(v(), {signes: [{code: 'quartier'}]}) === 'DX-M4', 'conductivité d\'un quartier, 268 j → DX-M4');
    ok(id(v({jours_lactation: 12}), {signes: [{code: 'quartier'}]}) === 'DX-F7', 'même signe chez une fraîche → DX-F7');
    ok(id(v({quartier_alerte: 'ARG'}), null) === 'DX-M4', 'alerte de quartier sans liste de signes → DX-M4');
    ok(id(v({cellules: 2631}), {signes: [{code: 'cellules_1m'}]}) === 'DX-M3', '2 631 000 cellules sans autre signe → DX-M3');
    ok(id(v(), {signes: [{code: 'quartier', neutralise: {par: 'traitement'}}]}) === null, 'signe déjà expliqué : aucun tableau');
    ok(id(v(), {signes: [{code: 'quartier'}], niveau_alerte: 'a_surveiller'}) === null, '« à surveiller » : jamais de tableau');
    ok(id(v(), {signes: [{code: 'retard_robot'}]}) === null, 'rien ne colle : rien (l\'arbre continue)');
    ok(id(v({categorie: 'veau'}), {signes: [{code: 'quartier'}]}) === null, 'veau : aucun tableau');
    ok(id(v({jours_lactation: 3}), {signes: []}, {temperature: 40}) === 'DX-F2' && id(v({jours_lactation: 3}), {signes: []}) === null, 'fièvre : seulement si la température a été prise');
  });
  t.essai('un examen, une question au plus', () => {
    const x = C.differentiels.tableaux[0];
    ok(HY.lire(x, 0).vers === 'A-1.4/S2' && !HY.lire(x, 0).appeler, 'l\'examen tranche : on va à la case');
    ok(HY.lire(x, 1).question.question === 'q ?', 'il ne tranche pas : la question');
    ok(HY.lire(x, 1, 0).vers === 'A-1.4/07', 'réponse à la question : la case');
    const r = HY.lire(x, 1, 1);
    ok(r.vers === null && !r.tranche && r.appeler && !r.question, 'toujours pas : « on ne peut pas trancher : appeler », pas d\'autre question');
    ok(HY.lire(Object.assign({}, x, {tranche: false}), 0).appeler, 'tableau qui ne tranche pas : appeler, même avec une case');
  });
  t.essai('prélèvement proposé', () => {
    const s = (cases, cartes) => ({etapes: cases.map(c => ({case: c[0], r: c[1], vers: ''})), cartes: cartes || []});
    const p = (x, a, c) => J(S6.prelevement.proposer(x, v(a), c));
    ok(p(s([['A-1.1/09', 'Non']], ['M-01A']), {quartier_alerte: 'ARG'}) === '{"motif":"clinique","quartier":"ARG"}', 'fin de mammite → motif clinique, quartier');
    ok(/cas_grave/.test(p(s([['A-1.1/07', 'Oui'], ['A-1.1/08', '']], ['M-02A']), {})), 'colibacille probable → cas grave');
    ok(/rechute/.test(p(s([['A-1.1/09', 'Oui']], ['M-03']), {})), 'rechute');
    ok(/echec/.test(p(s([['A-1.2/06', 'Non']], []), {})), 'pas guérie à 21 jours → échec');
    ok(/cellules_1m/.test(p(s([['A-4.2/01', '']], []), {cellules: 1200})), 'cellules au-dessus de 1 million → proposé même hors mamelle');
    ok(p(s([['A-4.2/01', '']], []), {}) === 'null', 'boiterie, cellules basses : rien');
    ok(p(s([['A-1.2/02', '']], ['M-01A']), {resultat_labo: 'attente'}) === 'null', 'déjà prélevée : rien');
  });

  const P = O.entier(O.brut()), R = O.complements();
  if (!P || !R) t.sauter('les 19 vrais tableaux (ARVORIK_V6_DIR absent)');
  else {
    t.essai('vrais tableaux', () => {
      const tb = R.differentiels.tableaux, mal = [];
      ok(R.paquet === P.version && tb.length === 19, '19 tableaux, faits pour ce paquet');
      ok(tb.every(x => HY.ORDRE.indexOf(x.id) >= 0 && x.hypotheses.length >= 2 && x.hypotheses.length <= 4 && x.examen.si.length), 'chacun : des causes classées, un examen');
      tb.forEach(x => HY.cibles(x).forEach(c => { if (!M._index(P).cases[c]) mal.push(x.id + ' ' + c); }));
      ok(!mal.length, 'chaque « alors » mène à une case du paquet retouché', mal.join(', '));
      /* chaque suite de réponses finit : une case, ou « appeler » */
      const bouts = [];
      tb.forEach(x => x.examen.si.forEach((e, i) => {
        const r = HY.lire(x, i);
        (r.question ? HY.reponses(r.question, i).map(q => HY.lire(x, i, q.i)) : [r]).forEach(f => { if (f.question || (!f.vers && !f.appeler)) bouts.push(x.id); });
      }));
      ok(!bouts.length, 'jamais de 2e question ni de cul-de-sac', bouts.join(' '));
      const non = tb.filter(x => x.tranche === false);
      ok(non.length === 3 && non.every(x => x.examen.si.every((e, i) => { const r = HY.lire(x, i); return (r.question ? HY.reponses(r.question, i).map(q => HY.lire(x, i, q.i)) : [r]).every(f => f.appeler && !f.tranche); })),
        non.map(x => x.id).join(', ') + ' ne tranchent pas : « appeler » quelle que soit la réponse');
    });
    t.essai('après retouche, les cibles se jouent', () => {
      const a = H.animal({numero: '9850', categorie: 'vache en lactation', lactation: 2, jours_lactation: 268, v6: {cellules: 733, tarie: false, quartiers: {ARG: {alerte: true}}, derniere_traite: T('2026-12-24', '22:21')}}, {genere: T('2026-12-25', '06:20'), maintenant: NOW});
      ok((HY.choisir(R, a, {maladie: 'mammite', quartier: 'ARG', signes: []}, {maintenant: NOW}) || {}).id === 'DX-M4', 'vache type (alerte de quartier, 268 j) → DX-M4');
      const mal = [];
      R.differentiels.tableaux.forEach(x => HY.cibles(x).forEach(c => {
        const s = M.demarrer(P, {animal: a, mode: 'A', maintenant: NOW, prerempli: 'sauter'});
        M.repondre(P, s, {r: '', t: NOW}); M.repondre(P, s, {r: 'Non', t: NOW});
        try { M.aller(P, s, c, {t: NOW}); if (!M.courant(P, s).case) mal.push(c); } catch (e) { mal.push(c + ' ' + e.message); }
      }));
      ok(!mal.length, 'aller() ouvre chaque cible des 19 tableaux (fiche T à part)', mal.slice(0, 4).join(' ; '));
    });
  }
  t.fin();
}
