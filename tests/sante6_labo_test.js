/* C4 (25/12) : le test à la ferme est retiré ; c'est le résultat du laboratoire qui compte. Et la règle de fer : aucun
   traitement, aucune dose, aucun produit, aucune durée changé (comparaison avec le paquet d'avant, ARVORIK_V6_ORIGINE). */
'use strict';
const O = require('./sante6_outils_m');
const {S6, T, fs, path, R} = O, t = O.suite('sante6_labo_test'), ok = t.ok, M = S6.moteur, H = S6.horizon;
const NOW = T('2026-12-25', '07:00');
const P0 = O.brut(), O0 = O.origine(), P = O.entier(P0);
const J = x => JSON.stringify(x);

if (!P) t.sauter('vrai paquet (ARVORIK_V6_DIR absent)');
else {
  t.essai('plus de test', () => {
    const n = (J(P0).match(/mastigram/gi) || []).length;
    ok(n === 0, 'aucune occurrence du test retiré dans le paquet', n + ' occurrence(s)');
  });
  t.essai('contrôles du paquet', () => {
    ok(M.verifier(P).length === 0, 'moteur.verifier : 0 erreur (cibles, impasses, cases atteignables, boucles sans issue)', M.verifier(P).slice(0, 3));
    ok(Buffer.byteLength(J(P0)) < 600000, 'taille ' + Buffer.byteLength(J(P0)) + ' octets (< 600 000)');
  });
  const vache = cel => H.animal({numero: '9860', categorie: 'vache en lactation', lactation: 3, jours_lactation: 150, v6: {cellules: cel, tarie: false}}, {genere: T('2026-12-25', '06:20'), maintenant: NOW});
  const vers = (animal, id) => {
    const s = M.demarrer(P, {animal, mode: 'A', maintenant: NOW, prerempli: 'confirmer'});
    for (let i = 0; i < 8 && s.case !== 'A-0/02'; i++) M.repondre(P, s, {r: s.case === 'A-0/05' ? 'Vache' : s.case === 'A-0/06' ? 'Non' : '', t: NOW});
    M.repondre(P, s, {r: 'Non', t: NOW});
    if (id) M.aller(P, s, id, {t: NOW});
    return s;
  };
  t.essai('cellules en milliers', () => {
    const p = cel => (M.courant(P, vers(vache(cel), 'A-1.3/03'), {animal: vache(cel), maintenant: NOW}).propose || {});
    ok(p(2631).r === 'Oui' && /2631 000|2 631 000/.test(p(2631).dit), '2 631 000 cellules : « plus de 1 million ? » → Oui proposé', J(p(2631)));
    ok(p(733).r === 'Non', '733 000 cellules → Non proposé', J(p(733)));
  });
  t.essai('résultat du laboratoire', () => {
    const attendu = [['Staphylocoque doré ou Str. agalactiae', 'A-1.6a/04'], ["Str. uberis ou autre germe de l'environnement", 'A-1.7/01'], ['Autre germe Gram +', 'A-1.2/S2'],
      ['Pas de pousse', 'A-1.2/04'], ['Colibacille ou autre Gram −', 'A-1.2/08'], ['Contaminé', 'A-1.2/09']];
    attendu.forEach(x => {
      const s = vers(vache(100), 'A-1.2/01'); M.repondre(P, s, {r: 'Oui', t: NOW}); M.repondre(P, s, {r: x[0], t: NOW});
      ok(s.case === x[1], 'laboratoire « ' + x[0] + ' » → ' + x[1], s.case);
    });
    const s = vers(vache(100), 'A-1.2/01'); M.repondre(P, s, {r: 'Non', t: NOW});
    ok(s.case === 'A-1.2/02' && /2 pots stériles/.test(M.courant(P, s).case.texte), 'pas de résultat : d\'abord les 2 pots', s.case);
    M.repondre(P, s, {r: '', t: NOW});
    ok(s.case === 'A-1.2/S1' && s.cartes.indexOf('M-01A') >= 0, 'puis la carte M-01A (celle que les salariés avaient déjà)', s.cartes.join(','));
    const c = vers(vache(2631), 'A-1.3/06'); M.repondre(P, c, {r: '', t: NOW});
    ok(c.case === 'A-1.3/08' && !c.cartes.length, 'cellules : on attend le laboratoire, aucune carte avant', c.case + ' ' + c.cartes);
    M.repondre(P, c, {r: 'Germe trouvé', t: NOW});
    ok(c.case === 'A-1.3/S2' && c.cartes.indexOf('M-04') >= 0 && M.faits(P, c)['animal.resultat_labo'] === 'germe', 'germe trouvé → M-04, résultat retenu pour la carte', c.case);
  });
  /* tous les chemins, joués par le moteur, depuis les 3 entrées de mammite */
  t.essai('parcours exhaustif', () => {
    const bouts = {}, impasses = [], echecs = [];
    let n = 0;
    ['A-1.2/01', 'A-1.3/01', 'A-1.7/01'].forEach(depart => {
      const voir = (s, vus) => {
        if (++n > 60000) throw new Error('trop de chemins');
        const k = M.courant(P, s), c = k.case, opts = (k.options || []).filter(o => o.action !== 'ouvrir');
        if (!opts.length) {
          const f = M.fin(P, s), sorte = c.t === 'urgence' || c.appel ? 'appel' : (f && f.cartes.length) || s.cartes.length && c.t === 'protocole' ? 'carte' : c.t === 'fin' ? 'conclusion' : f && f.arbres.length ? 'fiche troupeau' : null;
          if (!sorte) impasses.push(c.id); else bouts[c.id] = sorte;
          return;
        }
        opts.forEach(o => {
          if (vus.has(o.cas)) return;                             // retour sur une case déjà vue : vérifié par les boucles ci-dessous
          const x = JSON.parse(JSON.stringify(s));
          try { if (o.genre === 'reponse') M.repondre(P, x, {r: o.r, v: (c.mesures || []).length ? {temperature_rectale: 38.8, temperature_vaginale: 38.9} : undefined, t: NOW});
          else M.choisir(P, x, o.vers, {t: NOW}); } catch (e) { echecs.push(c.id + ' → ' + o.vers + ' : ' + e.message); return; }
          voir(x, new Set(vus).add(o.cas));
        });
      };
      voir(vers(vache(100), depart), new Set([depart]));
    });
    ok(!impasses.length && !echecs.length, n + ' pas sur tous les chemins de A-1.2, A-1.3, A-1.7 : chacun finit sur une fiche, un appel ou une conclusion', impasses.concat(echecs).slice(0, 5).join(' ; '));
    console.log('      bouts : ' + Object.keys(bouts).sort().map(k => k + '=' + bouts[k]).join(' '));
  });
  /* boucles : groupes de cases qui se renvoient l'une à l'autre */
  const boucles = Q => {
    const ix = M._index(Q), nxt = id => { const c = ix.cases[id], out = [];
      (c.sorties || []).map(s => s.vers).concat(c.arbres || [], c.cases_cibles || []).forEach(v => { const w = Q.arbres[v] ? Q.arbres[v].depart : v;
        if (ix.cases[w] && !(c.t === 'renvoi' && w === 'A-1.1/01')) out.push(w); }); return out; };     // « reprendre l'examen de la mamelle » : retour voulu, mis à part
    let i = 0; const num = {}, low = {}, pile = [], dans = {}, comps = [];
    const f = v => { num[v] = low[v] = ++i; pile.push(v); dans[v] = 1;
      nxt(v).forEach(w => { if (!num[w]) { f(w); low[v] = Math.min(low[v], low[w]); } else if (dans[w]) low[v] = Math.min(low[v], num[w]); });
      if (low[v] === num[v]) { const c = []; let w; do { w = pile.pop(); dans[w] = 0; c.push(w); } while (w !== v); if (c.length > 1) comps.push(c); } };
    Object.keys(ix.cases).forEach(v => { if (!num[v]) f(v); });
    return comps;
  };
  if (!O0) t.sauter('comparaison avec le paquet d\'avant (ARVORIK_V6_ORIGINE absent)');
  else {
    const Q = O.entier(O0), RT = require(path.join(R, 'outils', 'sante6_retouches.js'));
    t.essai('boucles', () => {
      const vieux = M._index(Q).cases, avant = boucles(Q), neuves = boucles(P).filter(c => !avant.some(a => c.filter(x => vieux[x]).every(x => a.indexOf(x) >= 0)));
      ok(!neuves.length, 'hors renvoi « reprendre l\'examen de la mamelle » (retour voulu), aucune boucle nouvelle', neuves.map(c => c.filter(x => !avant.some(a => a.indexOf(x) >= 0)).join(" ") + " | " + c.length + " cases").join(" ; "));
    });
    t.essai('retouche rejouable', () => ok(J(RT.retoucher(O0).paquet) === J(P0), 'outils/sante6_retouches.js sur le paquet d\'origine redonne exactement le paquet retouché'));
    t.essai('cases', () => {
      const ids = p => [].concat(...Object.values(p.arbres).map(a => Object.keys(a.cases))), a = ids(O0), b = ids(P0);
      ok(a.length === 864 && a.every(x => b.indexOf(x) >= 0), 'les ' + a.length + ' cases d\'origine sont toutes là (863 du PDF + 1 ajoutée avant)');
      console.log('      ajoutées : ' + b.filter(x => a.indexOf(x) < 0).join(' '));
    });
    t.essai('règle de fer', () => {
      const RETOUCHEES = ['M-01A', 'M-01B', 'M-01C', 'M-04'];
      const autres = Object.keys(O0.cartes).filter(k => RETOUCHEES.indexOf(k) < 0);
      ok(J(Object.keys(O0.cartes)) === J(Object.keys(P0.cartes)) && autres.every(k => J(O0.cartes[k]) === J(P0.cartes[k])), autres.length + ' cartes identiques octet pour octet');
      const lignes = p => [].concat(...Object.values(p.cartes).map(c => c.lignes || []));
      const a = lignes(O0), b = lignes(P0);
      ok(a.length === b.length && a.every((l, i) => l.id === b[i].id), a.length + ' lignes, mêmes identifiants, même ordre');
      /* tout ce qui dit QUOI, COMBIEN, COMMENT, COMBIEN DE TEMPS et les délais */
      const DOSE = ['produit', 'choix', 'categorie', 'voie', 'mode', 'dose_fixe', 'dose', 'ml_par_kg', 'mg_par_kg', 'dose_max_ml', 'max_par_point_ml', 'unite', 'nb', 'nb_max', 'intervalle_h', 'duree_j', 'duree_j_max', 'debut_h', 'delai', 'qui', 'qui_texte', 'variantes', 'exemple', 'a_completer', 'verifie_pdf', 'page_pdf', 'poids_notice_min_kg'];
      const touche = [];
      a.forEach((l, i) => { new Set(Object.keys(l).concat(Object.keys(b[i]))).forEach(k => { if (J(l[k]) !== J(b[i][k])) touche.push(l.id + '.' + k); }); });
      ok(!touche.some(x => DOSE.indexOf(x.split('.')[1]) >= 0), 'aucun champ de traitement, de dose, de voie, de durée ni de délai changé', touche.filter(x => DOSE.indexOf(x.split('.')[1]) >= 0).join(' '));
      ok(touche.every(x => /^M-01[ABC]#1\.condition$|^M-04#[1-4]\./.test(x)), 'différences de lignes : M-01A/B/C (condition écrite) et M-04 seulement', touche.join(' '));
      console.log('      champs différents : ' + touche.join(' '));
      const pr = Object.keys(O0.produits).filter(k => J(O0.produits[k]) !== J(P0.produits[k]));
      ok(J(pr) === '["P-022"]', 'produits : seul l\'article du test (P-022, pas un médicament) change', pr.join(' '));
      ok(J(O0.regles) === J(P0.regles), 'les 42 règles de sécurité (S-02, S-04…) identiques');
      /* chaque morceau « nom de médicament … dose » du texte de M-04 est resté tel quel */
      const m0 = O0.cartes['M-04'].texte, m1 = P0.cartes['M-04'].texte;
      const dose = s => (s.match(/Germe trouvé : .*?\)\.|Positif : .*?\)\./) || [''])[0].replace(/^(Germe trouvé|Positif) : /, '');
      ok(dose(m0.dose_et_consigne) !== '' && dose(m0.dose_et_consigne) === dose(m1.dose_et_consigne) && ['rythme_duree', 'delai_lait', 'delai_viande', 'interdits'].every(k => m0[k] === m1[k]), 'M-04 : phrase des doses, rythme, délais et interdits inchangés');
    });
    t.essai('salarié : mêmes cartes qu\'avant', () => {
      /* cartes atteignables depuis la mamelle : avant (le salarié répondait « test impossible ») et après */
      const atteint = (p, coupe) => { const ix = M._index(p), vus = new Set(), cartes = new Set(), pile = ['A-1.1/01'];
        while (pile.length) { const id = pile.pop(); if (vus.has(id)) continue; vus.add(id); const c = ix.cases[id]; (c.cartes || []).forEach(k => cartes.add(k));
          (c.sorties || []).filter(s => !coupe(id, s.r)).map(s => s.vers).concat(c.arbres || [], c.cases_cibles || []).forEach(v => { const w = p.arbres[v] ? p.arbres[v].depart : v; if (ix.cases[w] && /^A-1\./.test(w)) pile.push(w); }); }
        return [...cartes].sort(); };
      const avant = atteint(Q, (id, r) => id === 'A-1.2/01' && r === 'Oui'), apres = atteint(P, () => false);
      ok(avant.every(k => apres.indexOf(k) >= 0), 'les cartes d\'avant restent atteignables : ' + avant.join(' '), apres.join(' '));
      console.log('      en plus (après résultat du laboratoire) : ' + apres.filter(k => avant.indexOf(k) < 0).join(' '));
    });
  }
  t.essai('M-04 : qui voit quoi', () => {
    const PP = S6.paquet.preparer(JSON.parse(J(P0)), {});
    const lignes = (direction, labo) => S6.doses.prescrire(PP, 'M-04', {animal: {numero: '9861', categorie: 'vache', gestante: false, poids_kg: 700}, etat: {}, en_cours: [], maintenant: NOW,
      utilisateur: {prenom: direction ? 'Xavier' : 'Matteo', direction, forme: {injection: true, intramammaire: true, voie_orale: true}}, reglages: {}, reponses_securite: labo ? {'animal.resultat_labo': labo} : {}}, {debut: NOW, quartiers: ['AVG']})
      .lignes.filter(l => l.etat !== 'hors_condition').map(l => l.ligne.split('#')[1]).join('');
    ok(lignes(false, 'germe') === '4', 'salarié, germe trouvé : « appeler », aucune dose', lignes(false, 'germe'));
    ok(lignes(true, 'germe') === '23', 'Kevin ou Xavier, germe trouvé : les 2 lignes de traitement', lignes(true, 'germe'));
    ok(lignes(true, 'pas_de_pousse') === '1' && !/[23]/.test(lignes(false, 'pas_de_pousse')), 'pas de pousse : aucun antibiotique', lignes(true, 'pas_de_pousse') + '/' + lignes(false, 'pas_de_pousse'));
  });
}
t.fin();
