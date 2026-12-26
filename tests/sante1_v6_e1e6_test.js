/* 4e passe santé 1 (3e contrôle qualité : E1, E2, E5, E6). Règle : une carte ou une ligne n'est complète que si c'est écrit et vérifiable ; une
   voie n'est ouverte à un salarié que si TOUT ce que dit la ligne est dans la liste fermée. Nombres et phrases inventés, aucun produit.
   node tests/sante1_v6_e1e6_test.js */
'use strict';
const {suite, paquet, ligne, serveur, copie} = require('./sante1_v6_outils');
const T = suite('sante1_v6_e1e6_test'), ok = T.ok, SECRET = /TEMOIN|7777/, dit = o => SECRET.test(JSON.stringify(o));
const S6 = serveur(paquet()).S6, C = S6.C, A = 'X-01#1', L = 'X-01#2';
const filtree = p => S6.paquet.filtrer(p, 'salarie', {}).cartes['X-01'];

/* ---------- E1 : statut absent, nul, vide ---------- */
[['absent'], ['nul', null], ['vide', ''], ['espace', ' '], ['zéro', 0], ['faux', false], ['« Complet »', 'Complet']].forEach(([nom, v]) => {
  const p = paquet(x => { const c = x.cartes['X-01']; if (nom === 'absent') delete c.statut; else c.statut = v; c.lignes.forEach(l => { l.mode = 'fixe'; l.dose_fixe = 7777; l.ml_par_kg = null; l.exemple = null; l.condition = {texte: '', si: []}; l.texte_source = 'TEMOIN'; }); });
  const s = serveur(p), f = s.fiche('M', '9901', 'X-01', {paquet: copie(p)}), n = 'E1, statut ' + nom;
  ok(!dit(s.lire('M', 'sante.v6_paquet').paquet.cartes['X-01']) && !dit(f.prescription), `${n} : aucune dose servie ni calculée`);
  f.prescription.lignes.forEach(l => { l.etat = 'ok'; });
  ok(!s.ecrire('M', 'sante.v6_valider', f).ok, `${n} : « Je valide » du salarié refusé`);
});
ok(filtree(paquet()).lignes.some(l => l.dose_fixe || l.ml_par_kg), 'E1 : statut « complet » : la carte reste ouverte');

/* ---------- E6 : ligne à moitié remplie, PAS marquée ---------- */
const TROUS = {
  'dose vide': l => { l.dose_fixe = null; l.ml_par_kg = null; }, 'dose zéro': l => { l.dose_fixe = 0; }, 'dose en texte': l => { l.dose_fixe = '5'; }, 'dose écrite « à compléter »': l => { l.dose_texte = '[À COMPLÉTER]'; },
  'texte seul « a completer »': l => { l.mode = 'texte'; l.dose_fixe = null; l.dose_texte = 'a completer'; }, 'texte seul vide': l => { l.mode = 'texte'; l.dose_fixe = null; l.dose_texte = l.texte_source = ''; },
  'mode inconnu': l => { l.mode = 'zzz'; }, 'mode absent': l => { delete l.mode; }, 'unité vide': l => { l.unite = ''; }, 'rythme « à compléter »': l => { l.rythme_texte = '[À COMPLÉTER]'; },
  'texte de la carte « à compléter »': l => { l.texte_source = 'voie [À COMPLÉTER]'; },
  'délais absents': l => { delete l.delai; }, 'délai lait absent': l => { delete l.delai.lait; }, 'délai viande à compléter': l => { l.delai.viande = {h: 0, type: 'a_completer', texte: ''}; }, 'délai écrit « à compléter »': l => { l.delai.lait.texte = '[à compléter]'; },
  'délai sans heures': l => { l.delai.lait = {h: null, type: 'notice', texte: 'x'}; }, 'type de délai inconnu': l => { l.delai.lait.type = 'zzz'; },
  'voie vide': l => { l.voie = ''; }, 'voie absente': l => { delete l.voie; }, 'voie « à compléter »': l => { l.voie = '[À COMPLÉTER]'; }, 'quantité sans voie (« autre »)': l => { l.voie = 'autre'; },
  'produit absent': l => { delete l.produit; }, 'nom vide': l => { l.produit_nom = ' '; }, 'nom « à compléter »': l => { l.produit_nom = 'X (modèle [À COMPLÉTER])'; }
};
const base = l => { ['voies', 'voies_salarie', 'voie_texte'].forEach(k => delete l[k]); l.voie = 'IM'; l.mode = 'fixe'; l.dose_fixe = 7777; l.ml_par_kg = null; l.exemple = null; l.condition = {texte: '', si: []}; };
const ouvertes = [], acceptees = [];
Object.keys(TROUS).forEach(nom => {
  const p = paquet(x => { const l = ligne(x, L); base(l); TROUS[nom](l); }), l = filtree(p).lignes.find(y => y.id === L);
  if (l.masquee !== 'non_verifiee' || l.dose_fixe) ouvertes.push(nom);
  const s = serveur(p), f = s.fiche('M', '9901', 'X-01', {paquet: copie(p), options: {lignes: [L]}}), lp = f.prescription.lignes.find(y => y.ligne === L);
  if (lp.etat !== 'a_completer') ouvertes.push('calcul ' + nom);
  lp.etat = 'ok'; if (s.ecrire('M', 'sante.v6_valider', f).ok) acceptees.push(nom);
});
ok(!ouvertes.length, `E6 : ${Object.keys(TROUS).length} lignes à moitié remplies, pas marquées : 0 ouverte ${ouvertes.join(' | ')}`);
ok(!acceptees.length, `E6 : 0 acceptée par le serveur ${acceptees.join(' | ')}`);
const pb = paquet(x => base(ligne(x, L)));
ok(filtree(pb).lignes.find(l => l.id === L).dose_fixe === 7777, 'E6 : la même ligne, remplie, reste ouverte avec sa dose');
const pd = paquet(x => { const l = ligne(x, L); base(l); l.texte_source = 'voie [À COMPLÉTER]'; l.decision_kevin = 'voie choisie le 20/12'; });
ok(!filtree(pd).lignes.find(l => l.id === L).masquee, 'E6 : trou du texte de la carte comblé par une décision de Kevin écrite sur la ligne : ouverte');
ok(JSON.stringify(S6.paquet.filtrer(pd, 'direction', {})) === JSON.stringify(S6.paquet.filtrer(copie(pd), 'direction', {})) && S6.paquet.filtrer(paquet(x => { base(ligne(x, L)); ligne(x, L).produit_nom = ''; }), 'direction', {}).cartes['X-01'].lignes.find(l => l.id === L).dose_fixe === 7777, 'E6 : Kevin et Xavier lisent toujours la ligne');

/* ---------- E5 : code IM, et le texte dit autre chose ---------- */
const DITES = ['IVlente', 'IVstricte', '2IV', '1V', 'lV', '|V', 'VI', 'E.V.', 'intravaineuse', 'intravenneuse', 'dans la vène', 'dans le sang', 'voie vasculaire', 'intra-artérielle', 'coccygienne', 'saphène', 'perfs', 'perffusion', 'G.A.G.', 'KT', 'tubulure',
  'intravenoso', 'endovenosa', 'in die Vene', 'Infusion', 'fleboclisi', 'gwazhienn', 'внутривенно', 'dożylnie', 'goteo', 'IMIV', 'IMouIV', 'zzz', 'SC', 'sous la peau', 'par la bouche', 'IM ou SC', 'IM ou zzz', 'IM, puis on verra'];
const imAvec = v => paquet(x => { const l = ligne(x, L); base(l); l.voie_texte = v; });
const ouv = DITES.filter(v => filtree(imAvec(v)).lignes.find(l => l.id === L).masquee !== 'reserve');
ok(!ouv.length, `E5 : code IM et ${DITES.length} textes qui disent une autre voie ou une voie inconnue : 0 ouverte ${ouv.join(' | ')}`);
const srv = DITES.filter((v, i) => i % 6 === 0).filter(v => { const p = imAvec(v), s = serveur(p), f = s.fiche('M', '9901', 'X-01', {paquet: copie(p), options: {lignes: [L]}}), lp = f.prescription.lignes.find(y => y.ligne === L); const mal = lp.etat !== 'reserve'; lp.etat = 'ok'; lp.reserve = false; return mal || s.ecrire('M', 'sante.v6_valider', f).ok; });
ok(!srv.length, `E5 : calcul et serveur ferment aussi ${srv.join(' | ')}`);
const PERMIS = ['IM', 'I.M.', 'dans le muscle', 'intramusculaire', 'IM (jamais en veine)', ''];
ok(PERMIS.every(v => !filtree(imAvec(v)).lignes.find(l => l.id === L).masquee), 'E5 : le texte qui redit la voie du code laisse la ligne ouverte');
const deux = filtree(paquet(x => { const l = ligne(x, L); base(l); l.voie = 'autre'; l.voies = ['IV', 'IM']; l.voies_salarie = ['IM']; l.voie_texte = 'IV (très lente) ou IM'; })).lignes.find(l => l.id === L);
ok(!deux.masquee && deux.voie === 'IM' && deux.voies.join() === 'IM', 'E5 : « IV ou IM » écrit dans les codes ET le texte : IM seul reste au salarié');

/* ---------- E2 : interdire ou réserver la veine n'est pas la proposer (décision de la direction, 26/12) ---------- */
const INTERDITS = ['1 injection en IM, seulement si Kevin ou Xavier ne sont pas là (en veine : Kevin ou Xavier)', 'en IM par le salarié, jamais en veine'];
const pe = paquet(x => { const l = ligne(x, L); base(l); l.rythme_texte = INTERDITS[0]; l.condition = {texte: INTERDITS[1], si: []}; }), le = filtree(pe).lignes.find(l => l.id === L);
ok(le.rythme_texte === INTERDITS[0] && le.condition.texte === INTERDITS[1], 'E2 : les 2 phrases qui réservent ou interdisent la veine restent');
const fe = serveur(pe).fiche('M', '9901', 'X-01', {options: {lignes: [L]}}).prescription.lignes.find(l => l.ligne === L);
ok(!le.masquee && le.voie === 'IM' && fe.etat === 'ok' && fe.voies_permises.join() === 'IM', 'E2 : la ligne reste ouverte, en IM seulement ; la veine n\'est pas proposée');
ok(['en veine lente, 5 minutes', 'J1 : IV ; J2 : IM', 'jamais sous la peau ; à la jugulaire'].every(t => ['dose_texte', 'rythme_texte', 'detail'].every(k => filtree(paquet(x => { const l = ligne(x, L); base(l); l[k] = t; })).lignes.find(l => l.id === L).masquee === 'reserve')), 'E2 : une phrase qui PROPOSE la veine ferme la ligne');
T.fin();
