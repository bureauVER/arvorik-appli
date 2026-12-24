/* Tests du module santé (node, sans navigateur).
   node tests/sante_test.js                       → moteur sur l'extrait démo + cohérence des catégories d'images
   node tests/sante_test.js <base_sante_v2.json>  → en plus : la vraie base (gardée hors du dépôt) et le Choix_traitements
        [<Choix_traitements.csv>]                    (le chemin est donné à la main, rien n'est copié dans le dépôt). */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
global.self = global; global.window = global;
require(path.join(__dirname, '..', 'modules', 'sante.js'));
const M = self.ARVORIK.modules.sante, T = M._moteur;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

/* 1. contrat du module */
['titre', 'icone', 'groupe', 'roles', 'tuile', 'rendre', 'demo', 'alertes'].forEach(k => ok(M[k] !== undefined, 'contrat : ' + k));
['base', 'choix', 'animal', 'passage', 'photo', 'suivi', 'jour', 'soin', 'a_revoir', 'controle', 'decision', 'alertes', 'photos_animal', 'proposer', 'propositions', 'proposition_decider', 'horizon', 'efficacite', 'rapport'].forEach(a => ok(typeof M.demo['sante.' + a] === 'function' && typeof M.demo[a] === 'function', 'demo : ' + a));

/* 2. aucun prix dans le code public */
const src = fs.readFileSync(path.join(__dirname, '..', 'modules', 'sante.js'), 'utf8');
const sansRegex = src.replace(/const PRIX = .*\n/, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\bPRIX\b/g, '');   // les commentaires peuvent citer la règle
ok(!/€|\bprix\b|montant|\bco[uû]t\b|\bcher\b|chère|tarif|factur/i.test(sansRegex.replace(/raison_sans_montant/g, '')), 'aucun mot de prix dans sante.js');
ok(!/\b0[67](\s?\d\d){4}\b/.test(src), 'aucun numéro de téléphone dans sante.js');

/* 2 bis. le téléphone n'appelle plus sante.choix et ne lit plus l'ancien choix gardé (parcours complet : tests/sans_choix_playwright.py) */
{
  const racine = path.join(__dirname, '..'), lire = f => fs.readFileSync(path.join(racine, f), 'utf8');
  const fichiers = ['app.js', 'integres.js', ...fs.readdirSync(path.join(racine, 'modules')).filter(f => /\.js$/.test(f)).map(f => 'modules/' + f)];
  fichiers.forEach(f => ok(!/\b(?:api|transport|lire)\(\s*['"`](?:sante\.)?choix['"`]/.test(lire(f)), f + ' : aucun appel sante.choix'));
  const app = lire('app.js'), gardees = (/const LECTURES_GARDEES = new Set\(\[([\s\S]*?)\]\);/.exec(app) || [])[1] || '';
  ok(gardees.includes("'sante.base'") && !gardees.includes('sante.choix'), 'app.js : sante.choix ni gardé ni préchargé');
  ok(app.includes("store.del('arvorik_sante_choix')") && !src.includes('arvorik_sante_choix'), 'ancien choix effacé à l\'ouverture, plus lu par sante.js');
  ok(!src.includes('pas encore de choix validé') && !src.includes('Choix validé par le vétérinaire ('), 'sante.js : n\'annonce plus un choix du vétérinaire (ni son absence)');
}

/* 3. moteur sur l'extrait démo */
const base = T.preparer(M.demo['sante.base']().base);
ok(Object.keys(base._signes).length === 6, '6 signes dans la démo (3 v0.4 + 3 v0.5 pour voir rouge, jaune et un veau)');
for (const s of base.signes) {
  const der = s.chemins[s.chemins.length - 1];
  ok(der && (!der.si || !der.si.length), s.id + ' finit par « sinon »');
  s.questions.forEach(q => ok(q.texte && q.type, s.id + ' ' + q.cle + ' a un texte'));
}
const SG04 = base._signes.SG04, SG08 = base._signes.SG08, SG15 = base._signes.SG15;
ok(T.evaluer(SG04, {TEMP: 41.2}).niveau === 'rouge', '41,2 °C → rouge');
ok(T.evaluer(SG04, {TEMP: 38.6}).id === 'SG04-C13', '38,6 °C → température normale');
ok(T.evaluer(SG04, {TEMP: 39.8, SG04_AUTRE: 'lait anormal ou quartier dur'}).renvoi === 'SG08', 'fièvre + mamelle → fiche mammite');
ok(T.evaluer(SG08, {SG08_MASTI: 'positif (2 barrettes roses)', SG08_GRADE: 'lait modifié seulement (grumeaux, aqueux)'}).id === 'SG08-C9', 'mammite grade 1 test + → C9');
ok(T.evaluer(SG15, {BHB: 1.6, APPETIT: 'moins'}).id === 'SG15-C5', 'BHB 1,6 → C5');
ok(T.evaluer(SG15, {BHB: 2.4}).niveau === 'orange', 'BHB 2,4 → orange');
ok(T.cond({q: 'Q', op: 'entre', val: [5, 21]}, {Q: 21}) && !T.cond({q: 'Q', op: 'entre', val: [5, 21]}, {Q: 22}), 'entre inclus');
ok(T.cond({q: 'Q', op: '=', val: 'a'}, {Q: ['b', 'a']}), 'choix multiple');
ok(!T.cond({q: 'Q', op: '<', val: 3}, {}), 'sans réponse : faux');

/* 4. traitements : choix validé véto, sinon « retenu » de la fiche, dose de la fiche ou de l'étiquette */
const choix = M.demo['sante.choix']().lignes;
let r = T.produitsEtape(base, 'TS01', 1, choix);
ok(r.source.type === 'choix' && r.lignes[0].nom === 'Produit C (démo)' && /démonstration/.test(r.lignes[0].dose), 'TS01 étape 1 : produit retenu, dose de la fiche');
ok(r.lignes[1].nom === 'Produit B (démo)' && /Proposition 2/.test(r.lignes[1].role), 'TS01 étape 1 : produit de secours');
ok(!r.lignes.some(l => /Produit Z/.test(l.nom)) && r.attente.length === 1, 'produit non validé : pas affiché, en attente');
r = T.produitsEtape(base, 'TS01', 3, choix);
ok(r.lignes.map(l => l.nom).join('|') === 'Produit F (démo)|Produit G (démo)|Produit E (démo)', 'TS01 étape 3 : retenu, secours, et « pour toutes »');
r = T.produitsEtape(base, 'TS01', 2, []);
ok(r.source.type === 'fiche' && r.lignes[0].nom === 'Produit B (démo)', 'sans Choix_traitements : retenu de la fiche');
r = T.produitsEtape(base, 'TS01', 4, choix);
ok(r.source.type === 'sans_produit' && !r.lignes.length, 'TS01 étape 4 : pas de médicament');
r = T.produitsEtape(base, 'TS01', 1, [{protocole: 'TS01', etape: '1. x', produit_retenu: 'Produit Inconnu', valide_veto: 'oui', date: '2026-12-07'}]);
ok(r.lignes[0].dose === null, 'produit hors fiche : pas de dose inventée (étiquette)');
base.protocoles_valides.forEach(p => p.etapes.forEach((e, i) => {
  const x = T.produitsEtape(base, p.id, i + 1, choix);
  x.lignes.forEach(l => ok(l.dose === null || [...(e.options || []), ...(e.tous || [])].some(o => o.dose === l.dose), p.id + ' : dose copiée de la fiche'));
}));

/* 5. catégories d'images : même contenu que docs/images_categories.json, réponses existantes dans la démo */
const J = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'images_categories.json'), 'utf8'));
ok(JSON.stringify(J.groupes) === JSON.stringify(T.IMAGES.groupes), 'groupes identiques (JSON = module)');
ok(JSON.stringify(J.categories.map(c => [c.id, c.groupe, c.titre, c.remplit])) === JSON.stringify(T.IMAGES.categories.map(c => [c.id, c.groupe, c.titre, c.remplit])), 'catégories identiques (JSON = module)');
ok(new Set(J.categories.map(c => c.id)).size === J.categories.length, 'identifiants uniques');
J.categories.forEach(c => ok(/^[a-z0-9_]+$/.test(c.id) && J.groupes[c.groupe], c.id + ' : identifiant simple, groupe connu'));
Object.values(T.ETAPES).forEach(e => ok(!e.groupe || J.groupes[e.groupe], 'groupe d\'étape connu : ' + e.groupe));

function verifierOptions(b, nom) {
  const opts = {};
  b.signes.forEach(s => s.questions.forEach(q => { if (q.options) opts[q.cle] = new Set(q.options); }));
  T.IMAGES.categories.forEach(c => Object.entries(c.remplit).forEach(([k, v]) => {
    if (opts[k]) ok(opts[k].has(v), `${nom} : ${c.id} remplit ${k} = « ${v} » (option existante)`);
  }));
  return opts;
}
verifierOptions(base, 'démo');

/* 6. la vraie base, si on la donne (jamais copiée dans le dépôt) */
if (process.argv[2]) {
  const vraie = T.preparer(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
  const opts = verifierOptions(vraie, 'base v2');
  T.IMAGES.categories.forEach(c => Object.keys(c.remplit).forEach(k => ok(opts[k], `base v2 : la question ${k} existe (${c.id})`)));
  Object.keys(T.ETAPES).forEach(k => ok(k === 'PHOTO' || opts[k] || vraie.signes.some(s => s.questions.some(q => q.cle === k)), 'base v2 : étape photo ' + k + ' existe'));
  vraie.signes.forEach(s => { const d = s.chemins[s.chemins.length - 1]; ok(!d.si || !d.si.length, s.id + ' finit par « sinon »'); });
  vraie.boutons.forEach(b => ok(T.signesDuBouton(vraie, b, '').length, 'bouton ' + b.id + ' a des signes'));
  let lignesChoix = [];
  if (process.argv[3]) {
    const csv = fs.readFileSync(process.argv[3], 'utf8').replace(/^﻿/, '');
    const lire = t => { const l = [], c = []; let f = '', q = false;
      for (let i = 0; i < t.length; i++) { const ch = t[i];
        if (q) { if (ch === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; }
        else if (ch === '"') q = true; else if (ch === ',') { c.push(f); f = ''; } else if (ch === '\n') { c.push(f); l.push(c.splice(0)); f = ''; } else if (ch !== '\r') f += ch; }
      if (f || c.length) { c.push(f); l.push(c); } return l; };
    const t = lire(csv), h = t[0];
    lignesChoix = t.slice(1).filter(x => x.length > 1).map(x => Object.fromEntries(h.map((k, i) => [k, x[i] || ''])));
    ok(h.join(',') === 'protocole,etape,produit_retenu,produit_secours,raison_sans_montant,valide_veto,date', 'colonnes de Choix_traitements');
  }
  let sansDose = [];
  vraie.protocoles_valides.forEach(p => p.etapes.forEach((e, i) => {
    const x = T.produitsEtape(vraie, p.id, i + 1, lignesChoix);
    x.lignes.forEach(l => { if (!l.dose) sansDose.push(p.id + ' ' + (i + 1) + ' ' + l.nom); });
    if (lignesChoix.length && x.source.type === 'choix') ok(/^oui$/i.test(T.choixValide(lignesChoix, p.id, i + 1).valide_veto), p.id + ' ' + (i + 1) + ' : produit tiré d\'une ligne validée par le véto');
  }));
  console.log('Produits affichés sans dose dans la fiche (→ « dose de l\'étiquette ») :', sansDose.length ? sansDose.join(' ; ') : 'aucun');
}
/* 7. v0.4 : les choix de la ferme viennent de la base (bloc « reglages »), pas du code */
const code = src.replace(/\/\* DEMO_BASE:DEBUT \*\/[\s\S]*?\/\* DEMO_BASE:FIN \*\//, '').replace(/reglages: \{[\s\S]*?\n  \},/, '');
const enDur = ['Alexis', 'Clinique vétérinaire', 'Xavier', 'message_orange', '1.2', '2.0'];
enDur.forEach(m => ok(!code.includes(m), 'pas de valeur en dur dans sante.js : ' + m));
function verifierV3(b, nom) {
  const R = (ch, ctxR) => T.deBase(b, ch);
  ok(JSON.stringify(R('messages.auto_niveaux')) === '["rouge"]', nom + ' : message automatique seulement pour le rouge (SA1)');
  ok(R('acces.exclus').includes('Alexis'), nom + ' : Alexis sans santé (SA3)');
  ok(R('appel.ordre')[0] === 'Kevin' && R('appel.ordre')[1] === 'Xavier' && /Clinique/.test(R('appel.ordre')[2]) && R('appel.delai_clinique_min') === 10, nom + ' : ordre d\'appel (QK08)');
  const E = T.etapesDe(b);
  ok(E.DEBOUT.toujours && E.DEBOUT.obligatoire === 'presque' && /enti/.test(E.DEBOUT.titre), nom + ' : photo vache entière presque obligatoire (SA4)');
  ok(E.TEMP && E.TEMP.lire, nom + ' : étapes du module gardées');
  const sg15 = b._signes.SG15, bhb = sg15.questions.find(q => q.cle === 'BHB');
  ok(!T.questionVisible(bhb, {APPETIT: 'normal'}) && T.questionVisible(bhb, {APPETIT: 'moins'}) && T.questionVisible(bhb, {APPETIT: 'rien'}), nom + ' : BHB seulement si elle mange mal (QK05)');
  ok(T.evaluer(sg15, {APPETIT: 'moins', BHB: 2.0}).niveau === 'orange' && T.evaluer(sg15, {APPETIT: 'moins', BHB: 1.2}).niveau === 'jaune', nom + ' : seuils BHB 1,2 / 2,0 (QK04)');
  const masti = b._signes.SG08.questions.find(q => q.cle === 'SG08_MASTI');
  const ctxK = (r) => ({reglage: (k, d) => (k in r ? r[k] : d)});
  ok(!T.questionActive(ctxK({}), b, masti) && T.questionActive(ctxK({'sante.mastigram.disponible': true}), b, masti), nom + ' : Mastigram+ caché tant qu\'il n\'est pas là (QK10), réactivable par Kevin');
  ok(T.evaluer(b._signes.SG08, {SG08_GRADE: 'lait modifié seulement (grumeaux, aqueux)', SG08_MASTI: masti.valeur_si_inactif, SG08_PRUDENCE: 'non', SG08_GANGRENE: 'non', SG08_DEJA: 'non', APPETIT: 'normal', TEMP: 38.6}).traitement.mode === 'sans_test', nom + ' : mammite sans test → conduite sans test');
  const ss03 = b.soins_simples.SS03;
  ok(!T.autorise(ctxK({}), b, ss03, {prenom: 'Matteo', role: 'salarie'}).ok && T.autorise(ctxK({}), b, ss03, {prenom: 'Kevin', role: 'kevin'}).ok, nom + ' : drench réservé, liste vide = Kevin seul (QK02)');
  ok(T.autorise(ctxK({'sante.drench.autorises': ['Matteo']}), b, ss03, {prenom: 'Matteo', role: 'salarie'}).ok, nom + ' : Kevin ajoute un prénom formé');
  b.signes.forEach(s => s.chemins.forEach(c => (c.variantes || []).forEach(v => ok(v.active !== true && /attente/.test(v.statut), nom + ' : variante ' + v.id + ' pas en service'))));
}
verifierV3(base, 'démo');
const imgs = [{id: 'a', source: 'Le bovin malade (éditions…), p. 12'}, {id: 'b', source: 'Photo de la ferme'}, {id: 'c', source: 'x', bloque: 'oui'}];
ok(T.imagesPermises({reglage: (k, d) => d}, imgs).map(x => x.id).join() === 'b', 'Bovin malade : bloquées sans le réglage');
ok(T.imagesPermises({reglage: (k, d) => k === 'images.bovin_malade_autorise' ? 'oui' : d}, imgs).length === 3, 'Bovin malade : servies avec images.bovin_malade_autorise = oui (I1)');
if (process.argv[2] && /v3/.test(process.argv[2])) {
  const v3 = T.preparer(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
  verifierV3(v3, 'base v3');
  const dr = v3.reglages.drench;   // valeurs lues dans la base (jamais copiées dans le dépôt)
  ok(v3.soins_simples.SS03.produit.includes(dr.produit) && v3.soins_simples.SS03.dose.includes(dr.eau_litres + ' L') && !code.includes(dr.produit), 'base v3 : produit et eau du drench (QK01), pas dans le code');
  [v3.soins_simples.SS04.produit.split(' ')[0], v3.stock_ferme[1].nom.split(' ')[0]].forEach(m => ok(!code.includes(m), 'base v3 : « ' + m + ' » pas dans le code'));
  ok(/multipares/.test(v3.soins_simples.SS05.pour), 'base v3 : calcium au vêlage pour toutes les multipares (QK07)');
  const e6 = v3._fiches.TS06.etapes[0];
  ok(e6.retires.length === 1 && !e6.options.some(o => o.p === e6.retires[0].p) && /confirmer avec le v/.test(e6.retires[0].statut), 'base v3 : oblets retirés de TS06, à confirmer avec le véto (QK13)');
  ok(v3._signes.SG07.chemins.filter(c => c.variantes).length === 2 && /appeler avant de traiter/.test(v3._signes.SG07.chemins[2].consigne.join(' ')), 'base v3 : fiche couchée après vêlage inchangée, variante QK06 en attente');
  ok(v3.stock_ferme.length === 3 && v3.stock_ferme.find(x => x.antibiotique).dilution === null, 'base v3 : 3 produits en stock, antibiotique sans dose (QK14)');
  ok(v3._signes.SG19.chemins.every(c => c.consigne.some(x => /Xavier appelle le vétérinaire/.test(x))), 'base v3 : avortement, Xavier appelle le véto (QK15)');
}

/* 8. v0.5 : gravité, jours de contrôle, suivi en démo, alertes */
(async () => {
  const ctxR = (r, u) => ({reglage: (k, d) => (k in (r || {}) ? r[k] : d), utilisateur: u || {prenom: 'Matteo', role: 'salarie'}, demo: true, api: (a, d) => Promise.resolve(M.demo[a](d || {}))});
  const G0 = T.graviteDe(base, ctxR({}));
  const vache = T.problemesTries(base, 'vache', G0).map(p => p.id), veau = T.problemesTries(base, 'veau', G0).map(p => p.id);
  ok(vache.join() === 'SG07,SG04,SG08,SG15,SG05' && veau.join() === 'SV01', 'vache : rouge (couchée après vêlage), orange (température, mammite, cétose), jaune (boite) ; veau : diarrhée');
  ok(!G0._valide && G0.SG07.source === 'proposition' && G0.SG07.couleur === 'rouge', 'ordre proposé par Claude : pas validé (« à valider par le vétérinaire »)');
  ok(Object.values(T.GRAVITE_PROPOSEE).every(g => ['rouge', 'orange', 'jaune'].includes(g.couleur) && [g.u, g.c, g.m].every(x => x >= 0 && x <= 3)), 'table de gravité : 3 couleurs, notes 0 à 3');
  ok(Object.values(T.GRAVITE_PROPOSEE).every(g => (g.couleur === 'rouge') === (g.u === 3)), 'rouge = urgence 3 (appeler tout de suite)');
  const G1 = T.graviteDe(base, ctxR({'sante.gravite': '{"SG05":"rouge"}'}));
  ok(G1.SG05.couleur === 'rouge' && G1.SG05.source === 'reglage' && T.problemesTries(base, 'vache', G1)[1].id === 'SG05', 'réglage de Kevin (JSON) passe avant');
  const bV = Object.assign({}, base, {gravite: {valide_par: 'le vétérinaire', date: '2026-12-20', problemes: {SG04: {u: 3, c: 3, m: 3, couleur: 'rouge'}}}});
  const G2 = T.graviteDe(bV, ctxR({}));
  ok(G2._valide && G2.SG04.source === 'base' && G2.SG04.couleur === 'rouge' && G2.SG08.source === 'proposition', 'table validée dans la base : utilisée, le reste reste la proposition');
  ok(T.problemesTries(base, '', G0).length === 6, 'sans catégorie : tous les problèmes');
  const J = (t, d) => JSON.stringify(T.joursDuTexte(t, d));
  ok(J('Dans 2 jours') === '[2]' && J('Dans 3 à 4 jours') === '[3]' && J('BHB dans 2 à 3 jours') === '[2]' && J('Demain matin, au passage santé.') === '[1]', 'jours : « dans 2 jours », « 3 à 4 jours », « demain »');
  ok(J('Dans 12 h, puis à chaque traite') === '[1]' && J('Dans 2 h : revoir l\'animal') === '[1]' && J('Bilan de la semaine') === '[7]', 'heures → J1, semaine → J7');
  ok(J('Matin et soir pendant 3 jours') === '[1,2,3]' && J('Chaque matin pendant 10 jours') === '[1,2,3,4,5,6,7,8,9,10]', '« pendant N jours » : chaque jour');
  ok(J('À chaque traite ; bilan 21 jours après la fin du traitement', 3) === '[1,24]', 'bilan 21 jours après la fin (+ durée du traitement réglée)');
  ok(J("Rester près de l'animal jusqu'à l'arrivée de Kevin. Rappeler toutes les 10 minutes.") === '[]', 'texte sans jour : rien (jours par défaut)');
  let js = T.joursSuivi({suivi_jours: [3, 1, 3]}, {recontrole: 'Demain'}, 'jaune', {});
  ok(JSON.stringify(js) === '{"jours":[1,3],"source":"fiche"}', 'jours de la fiche validée d\'abord');
  js = T.joursSuivi(null, {recontrole: 'Dans 3 jours'}, 'orange', {});
  ok(js.source === 'texte' && js.jours.join() === '3', 'puis le recontrôle du chemin');
  js = T.joursSuivi(null, {}, 'rouge', {texteNiveau: "Rester près de l'animal", defaut: [1, 3]});
  ok(js.source === 'defaut' && js.jours.join() === '1,3', 'sinon jours par défaut (réglage)');
  ok(T.joursSuivi(null, {}, 'vert', {defaut: [1]}).jours.length === 0, 'vert sans recontrôle : pas de contrôle');
  ok(T.estValideur(ctxR({}), {prenom: 'Xavier', role: 'salarie'}) && !T.estValideur(ctxR({}), {prenom: 'Elise', role: 'salarie'}) && T.estValideur(ctxR({}), {prenom: 'Kevin', role: 'kevin'}), 'valideur par défaut (réglage déclaré) et Kevin');
  ok(T.estValideur(ctxR({'sante.valideurs': 'Elise ; Xavier'}), {prenom: 'Élise', role: 'salarie'}), 'Kevin change les valideurs (sans accent)');
  /* suivi en démo */
  const cX = ctxR({}, {prenom: 'Xavier', role: 'salarie'}), cE = ctxR({}, {prenom: 'Elise', role: 'salarie'});
  let al = await M.alertes(cX);
  ok(al[0].niveau === 'rouge' && al.some(a => a.niveau === 'rouge' && /PIRE/.test(a.titre) && a.messageEnvoye) && al.every(a => a.id && a.module === 'sante' && a.titre && /^sante\?/.test(a.lien)), 'alertes de Xavier : PIRE en tête, forme commune');
  ok(al.some(a => /pas trouvé dans Horizon/.test(a.titre) && a.niveau === 'rouge') && al.some(a => /photo/.test(a.titre)), 'alertes de Xavier : Horizon (rouge), photos à valider');
  const li = M.demo['sante.a_revoir']().liste;
  ok(li.length && li.every(x => x.animal && x.type && x.motif && x.niveau && 'quand' in x && 'fiche' in x) && li[0].niveau === 'rouge', 'a_revoir.liste : forme de sante_aRevoir_ (assistant)');
  al = await M.alertes(cE);
  ok(!al.some(a => /PIRE|Horizon|photo/.test(a.titre)) && al.some(a => /à revoir/.test(a.titre)), 'alertes d\'Elise : seulement les vaches à revoir');
  let rv = M.demo['sante.a_revoir']();
  const d0 = rv.dus.find(x => x.soin.id === 'DEMO2');
  ok(d0 && d0.j === 1 && d0.retard === 0 && rv.dus[0].retard >= rv.dus[rv.dus.length - 1].retard, 'à revoir : contrôle du jour, le plus en retard d\'abord');
  let rc = M.demo['sante.controle']({soin: 'DEMO2', j: 1, etat: 'pire'});
  ok(rc.statut === 'pire' && rc.message.join() === 'Xavier', 'contrôle PIRE : message au valideur');
  rc = M.demo['sante.controle']({soin: 'DEMO1', j: 3, etat: 'mieux'});
  ok(rc.statut === 'guéri' && !rc.message.length, 'mieux au dernier contrôle : guéri');
  ok(!M.demo['sante.a_revoir']().dus.some(x => x.soin.id === 'DEMO1'), 'contrôle fait : plus à revoir');
  let refus = 0;
  const so = M.demo['sante.soin']({id: 'N1', date: '2026-12-06', animal: '3550', produit_donne: 'Produit C (démo)', controles: [{j: 1, date: '2026-12-07'}]});
  ok(so.saisi_horizon === 'non' && M.demo['sante.soin']({id: 'N1', saisi_horizon: true}).saisi_horizon === 'oui', 'soin puis « c\'est saisi dans Horizon »');
  refus = 0; try { M.demo['sante.efficacite']({}); } catch (e) { refus++; }
  ok(refus === 1, 'efficacité : pas pour Elise (dernier contexte de démo)');
  await M.alertes(cX);
  ok(/Rapport santé pour le vétérinaire/.test(M.demo['sante.rapport']({mois: '2026-11'}).csv), 'rapport démo : CSV');
  refus = 0; try { M.demo['sante.efficacite']({}); } catch (e) { refus++; }
  ok(refus === 0, 'efficacité : Xavier la voit');
  /* v0.6.0 : passage de main vers la santé v6 (seulement si ARVORIK.sante6.ouvertPour(ctx) est vrai ; sinon v0.5 inchangée) */
  {
    const appels = []; let ouvert = true;
    self.ARVORIK.sante6 = {ouvertPour: () => ouvert, tuile: () => { appels.push('tuile'); return {titre: 'v6'}; }, alertes: async () => { appels.push('alertes'); return [{id: 'v6'}]; }, rendre: () => { appels.push('rendre'); }};
    const cK = Object.assign({}, cX, {utilisateur: {prenom: 'Kevin', role: 'kevin'}});
    ok(M.tuile(cK).titre === 'v6' && (await M.alertes(cK))[0].id === 'v6', 'v6 ouverte : tuile et alertes passent la main');
    M.rendre({innerHTML: ''}, Object.assign({}, cK, {params: {}})); ok(appels.includes('rendre'), 'v6 ouverte : rendre passe la main');
    ouvert = false; appels.length = 0;
    ok(M.tuile(cK).titre !== 'v6', 'v6 fermée : tuile v0.5');
    await M.alertes(cK);
    ok(!appels.length, 'v6 fermée : sante6 jamais appelée (v0.5 inchangée)');
    delete self.ARVORIK.sante6;
    ok(M.tuile(cK).titre !== 'v6', 'sans sante6 chargée : v0.5');
  }
  console.log('OK : ' + n + ' vérifications.');
})().catch(e => { console.error(e); process.exit(1); });
