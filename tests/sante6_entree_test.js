/* C1 (25/12) : urgences des veaux et des adultes séparées, « couchée ? » sautée, bouton « Elle est couchée », gangrène ;
   moteur : aller() (hypothèses), couchee(), piste. Vaches inventées (98xx). Vrai paquet : voir sante6_outils_m.js. */
'use strict';
const O = require('./sante6_outils_m');
const {S6, T} = O, t = O.suite('sante6_entree_test'), ok = t.ok;
const M = S6.moteur, H = S6.horizon;
const J = '2026-12-25', NOW = T(J, '07:00'), GENERE = T(J, '06:20');
const vache = (extra, maintenant) => H.animal(Object.assign({numero: '9850', categorie: 'vache en lactation', lactation: 2, jours_lactation: 268, criteres: [],
  v6: {cellules: 733, tarie: false, derniere_traite: T('2026-12-24', '22:21'), quartiers: {ARG: {alerte: true}}}}, extra || {}), {genere: GENERE, maintenant: maintenant || NOW});

t.essai('traite récente', () => {
  ok(vache().traite_recente === true, 'traite il y a 8 h 39 → traite_recente vrai');
  ok(vache(null, T(J, '12:39')).traite_recente === null, '14 h 18 après → inconnu (jamais « faux »)');
  ok(vache({v6: {tarie: false}}).traite_recente === null, 'heure de traite inconnue (ancienne liste) → inconnu');
  ok(vache({v6: {tarie: false, derniere_traite: T(J, '09:00')}}).traite_recente === null, 'heure dans le futur → inconnu');
  ok(H.animal({numero: '9851', categorie: 'veau', v6: {derniere_traite: T(J, '05:00')}}, {maintenant: NOW}).traite_recente === null, 'veau → jamais');
  ok(S6.C.REGLAGES['sante.v6.traite_recente_h'] === 12, 'réglage sante.v6.traite_recente_h = 12');
});

const P = O.entier(O.brut());
if (!P) t.sauter('parcours sur le vrai paquet (ARVORIK_V6_DIR absent)');
else {
  const dem = (animal, o) => M.demarrer(P, Object.assign({animal, mode: 'A', maintenant: NOW, prerempli: 'sauter'}, o || {}));
  const rep = (s, r) => M.repondre(P, s, {r, t: NOW});
  const txt = s => M.courant(P, s).case.texte;
  const passe = s => { if (s.case === 'A-0/01') rep(s, ''); return s; };

  t.essai('vache traite il y a 8 h 39', () => {
    const s = passe(dem(vache()));
    ok(s.case === 'A-0/02', '« Quel animal ? » et « couchée ? » passées seules : 1re question = urgences adultes', s.case);
    ok(!/veau|couché, ne se relève/.test(txt(s)), 'aucune ligne « veau » ni « couché » chez l\'adulte', txt(s));
    ok(M.robot(s).some(e => e.case === 'A-0/06' && e.r === 'Non') || s.etapes.some(e => e.case === 'A-0/06' && e.r === 'Non'), 'trace : A-0/06 répondue « Non » par le robot');
  });
  t.essai('même vache sans heure de traite', () => {
    const s = passe(dem(vache({v6: {tarie: false, cellules: 733}})));
    ok(s.case === 'A-0/06' && /couchée/i.test(txt(s)) && M.courant(P, s).propose === null, '« Elle est couchée ? » est posée', s.case);
  });
  t.essai('la même à midi', () => {
    const s = passe(dem(vache(null, T(J, '12:39')), {maintenant: T(J, '12:39')}));
    ok(s.case === 'A-0/06', '14 h après la traite : question posée', s.case);
  });
  t.essai('veau et génisse', () => {
    const veau = H.animal({numero: '9852', categorie: 'veau', age_j: 10}, {genere: GENERE, maintenant: NOW});
    let s = passe(dem(veau));
    ok(s.case === 'A-0/07', 'veau → urgences des veaux seulement', s.case);
    ok(/veau/.test(txt(s)) && !/matrice|ping à droite|vache/i.test(txt(s)), 'aucun signe de vache adulte', txt(s));
    ok(!s.etapes.some(e => e.case === 'A-0/02' || e.case === 'A-0/06'), 'jamais /02 ni /06');
    rep(s, 'Non'); ok(s.case === 'A-0/09', 'puis « plusieurs veaux ou génisses ? »', s.case);
    s = passe(dem(H.animal({numero: '9853', categorie: 'genisse'}, {genere: GENERE, maintenant: NOW})));
    if (s.case === 'A-0/05') rep(s, 'Génisse ou veau');
    ok(s.case === 'A-0/07', 'génisse → /07', s.case);
  });
  t.essai('vêlage et tarie', () => {
    let s = passe(dem(vache({v6: {tarie: true}, categorie: 'vache tarie'})));
    ok(s.case === 'A-0/05' && M.courant(P, s).propose && M.courant(P, s).propose.r === 'Vache', 'vache tarie : « Quel animal ? » à confirmer', s.case);
    rep(s, 'Vêlage en cours'); ok(s.case === 'A-0/08', 'vêlage → urgences du vêlage', s.case);
    rep(s, 'Non'); M.choisir(P, s, 'A-2.1', {t: NOW}); ok(s.case === 'A-2.1/01', 'puis A-2.1', s.case);
  });
  t.essai('urgences jamais préremplies', () => {
    ok(['A-0/02', 'A-0/07', 'A-0/08'].every(id => !P.preremplissage[id] || P.preremplissage[id].usage === 'jamais'), 'A-0/02, /07, /08 : le robot n\'y répond jamais');
  });
  t.essai('bouton « Elle est couchée »', () => {
    const s = passe(dem(vache())); rep(s, 'Non'); rep(s, 'Non'); M.choisir(P, s, 'A-0.1', {t: NOW});
    ok(s.case === 'A-0.1/01', 'au milieu de l\'examen d\'entrée', s.case);
    const n = M.couchee(P, s, {animal: vache(), maintenant: NOW});
    ok(n.case === 'A-0.2/01' && M.courant(P, n).case.appel, '→ A-0.2, qui commence par l\'appel', n.case);
    ok(s.statut === 'abandonne' && s.remplacee_par === n.id && s.etapes.length > 2, 'l\'ancien diagnostic est fermé, sa trace gardée');
    ok(n.etapes.some(e => e.case === 'A-0/06' && e.r === 'Oui' && e.src !== 'robot'), '« couchée = Oui » noté (pas la réponse du robot)');
  });
  t.essai('froid et violacé', () => {
    const s = passe(dem(vache())); rep(s, 'Non'); rep(s, 'Non'); M.choisir(P, s, 'A-0.1', {t: NOW});
    M.aller(P, s, 'A-1.1/02', {t: NOW}); rep(s, 'Non');
    ok(s.case === 'A-1.1/10' && /violacé/.test(txt(s)), 'A-1.1 pose la question du quartier froid et violacé', s.case);
    rep(s, 'Oui'); ok(s.case === 'A-1.10/02' && M.courant(P, s).case.appel === 'formule', '→ A-1.10 « appeler tout de suite »', s.case);
    ok(!s.cartes.some(c => /^M-02/.test(c)), 'jamais la carte colibacille', s.cartes.join(','));
    const n = M.couchee(P, null, {animal: vache(), maintenant: NOW});
    rep(n, ''); ok(n.case === 'A-0.2/02', 'vache couchée : gestes d\'attente', n.case);
    rep(n, ''); ok(n.case === 'A-0.2/07', 'vache couchée : la question « froid, violacé ? » vient avant celle du quartier', n.case);
    rep(n, 'Oui'); ok(n.case === 'A-1.10/02', '→ A-1.10/02', n.case);
    ok(!/violacé/.test(P.arbres['A-0.2'].cases['A-0.2/03'].texte), 'A-0.2/03 ne mène plus « froid et violacé » à la carte colibacille');
  });
  t.essai('aller : seulement après les urgences', () => {
    const s = passe(dem(vache()));
    let refus = ''; try { M.aller(P, s, 'A-1.1/10', {t: NOW}); } catch (e) { refus = e.message; }
    ok(/urgence/.test(refus) && s.case === 'A-0/02', 'refusé avant que l\'urgence ait eu « Non »', refus);
    rep(s, 'Non');
    refus = ''; try { M.aller(P, s, 'A-9.9/99', {t: NOW}); } catch (e) { refus = e.message; }
    ok(/absente/.test(refus), 'cible absente refusée', refus);
    const avant = s.case;
    M.aller(P, s, 'A-1.4/S2', {t: NOW, dit: 'essai'});
    const e = s.etapes.filter(x => x.src === 'hypothese')[0];
    ok(s.case === 'A-1.4/S2' && e && e.case === avant && !(s.reprises || []).length, 'une étape de trace « hypothese », aucune suite en attente');
    ok(M.recalculer(P, JSON.parse(JSON.stringify(s))).case === 'A-1.4/S2', 'reprise après sauvegarde : même case');
    M.revenir(P, s, {t: NOW}); ok(s.case === avant, 'retour arrière : case d\'avant', s.case);
  });
  t.essai('piste', () => {
    const pi = H.piste(P, vache(), {maintenant: NOW});
    ok(pi && pi.arbre === 'A-1.1', 'piste d\'une vache avec alerte de quartier = A-1.1', JSON.stringify(pi));
  });
}
t.fin();
