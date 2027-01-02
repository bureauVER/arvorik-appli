/* Planning mélangeuse (Planning.gs + accroches de Melangeuse.gs), tout le serveur sur le faux Google, horloge réglée.
   Ferme et chiffres INVENTÉS : 120 vaches, ration d'une journée de 7 200 kg, prépa d'environ 1 000 kg par semaine,
   taille visée 6 000 kg. Usage : node tests/planning_gs_test.js */
'use strict';
const assert = require('assert');
const S = require('./serveur_073_monde'), {K, L, P, X} = S;
let ok = 0; const vrai = (c, m) => { assert.ok(c, m); ok++; };
const egal = (a, b, m) => { assert.deepStrictEqual(a, b, m); ok++; };
const LUNDI = '2027-01-11';   // un lundi
const NB = {1: '1', 2: '2', 3: '1', 4: '2', 5: '1', 6: '2', 0: '1+'};
const REGLES = {'planning.nb_semaine': NB, 'planning.taille_max_kg': 6000, 'planning.vieille_ration_pct': 15, 'planning.heure_debut': '09:00', 'planning.heure_fin': '11:00'};
const H = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

/* une ferme de 120 vaches qui mangent 60 kg par jour : la ration d'une journée fait 7 200 kg */
function monde(o = {}) {
  const g = S.monde({jour: o.jour || LUNDI, version: o.version, prepa: o.prepa === true});
  const kev = {prenom: 'Kevin', role: 'kevin'}, ecr = g.executer('ecrireReglageApi_');
  ecr(kev, 'melangeuse.vl_marge_refus_pct', '3', '', 'test');
  const r = g.ms.getSheetByName('Ration_100').d, aliments = r.slice(1).filter(l => Number(l[r[0].findIndex(x => /kg brut/i.test(String(x)))]) > 0.001);
  g.ecr = (c, v) => ecr(kev, c, typeof v === 'object' ? JSON.stringify(v) : String(v), '', 'test');
  /* 60 kg par vache (la ration de la feuille inventée mise à l'échelle), 120 vaches */
  const somme = aliments.reduce((a, l) => a + Number(l[7]), 0); aliments.forEach(l => { l[7] = Number(l[7]) * 60 / somme; });
  g.ms.getSheetByName('Réglage vache').d[0][1] = 120;
  Object.keys(g.cache).forEach(k => delete g.cache[k]);
  /* la ration d'hier : ce qu'il faut pour qu'il en reste à l'auge ce matin */
  g.distribue = (jour, kg, heure = '10:00') => g.executer('mel_ajouter_')('Chargements', g.executer('MEL_ENT_CHARG'), {date: "'" + jour, type: 'fin', tournee: 'VL', id_chargement: 'H' + jour + heure.replace(':', ''), debut_distribution: "'" + heure, fin_distribution: "'" + heure, pese_net_kg: kg, animaux: 120});
  g.distribue(S.iso(S.h.T0 - 864e5), o.hier === undefined ? 7000 : o.hier);
  return g;
}
const etat = g => { const r = g.appel(K, 'planning.etat', {}); if (!r.ok) throw new Error('etat : ' + r.erreur); return r; };
const regler = (g, cles = REGLES) => g.fait(K, 'planning.regle', {id: 'regle-' + (++n), cles: Object.assign({'planning.actif': 'oui'}, cles)});
let n = 100000;
const voir = r => r.semaine.forEach(j => console.log('  ', j.jour, j.date.slice(8), j.nb + ' × ' + j.mels.join(' + '), j.heure, 'reste', j.vieilleKg, j.vieilleH + ' h', 'prépa', j.prepaKg));

/* ---------- 1. réglage absent : la réponse d'avant, champ par champ ---------- */
const AVANT = 'c18c5d7';
const nu = o => JSON.parse(JSON.stringify(o));
const scenario = (g, cas) => {
  g.fait(K, 'prepa.recette', {id: 'RECETTE001', du: '2027-01-01', ration_vl: 20, paille: 4, zeo: 1.5, code_paille: 'A901', code_zeo: 'A902'});
  g.fait(K, 'prepa.mode', {id: 'MODEDEPART1', box: '3', mode: 'vl', du: '2027-01-02'});
  g.fait(X, 'prepa.box', {box: '2', vaches: 5}); g.fait(X, 'prepa.box', {box: '3', vaches: 7});
  if (cas === 'saisies') {
    g.fait(K, 'melangeuse.vljour', {nb: 2, portee: 'toujours', sansPlan: true});
    g.fait(L, 'melangeuse.vljour', {demain: '10:30', sansPlan: true});
    S.commander(g, [S.mel('CMDAVANT0001', 1, S.LG(100, 3000, 1200, 300, 30))], S.iso(S.h.T0 + 864e5));
  }
  if (cas === 'jaune') g.ecr('melangeuse.vl_max_kg', 5000);
};
for (const cas of ['simple', 'saisies', 'jaune']) {
  const deux = [AVANT, undefined].map(version => {
    S.a(LUNDI, '06:00');
    const g = monde({version, hier: cas === 'jaune' ? 2000 : 7000});
    if (version) scenario(g, cas); else { scenario(g, cas); }
    S.a(LUNDI, '07:00'); Object.keys(g.cache).forEach(k => delete g.cache[k]);
    const out = {kevin: g.plan(K), chauffeur: g.plan(L), refus: g.appel(K, 'refus.jour', {avecVL: true}).vl, code: g.code(L)};
    delete out.kevin.personnes; delete out.chauffeur.personnes;
    return nu(out);
  });
  egal(deux[1], deux[0], '1. réglage absent (' + cas + ') : réponse identique à la 0.7.3');
}
{
  const g = monde({prepa: true}); g.ecr('planning.actif', 'non'); const avant = nu(g.plan(L));
  Object.entries(REGLES).forEach(([c, v]) => g.ecr(c, v)); Object.keys(g.cache).forEach(k => delete g.cache[k]);
  const apres = nu(g.plan(L)); delete apres.code; delete avant.code;   // le code, lui, suit tout réglage écrit (les kilos non)
  egal(apres, avant, '1. règles écrites mais planning.actif = non : les mêmes kilos, les mêmes écrans');
}
console.log('1 fait');

/* ---------- 2. la semaine type ---------- */
const MARDI = '2027-01-12';
const mels = j => j.mels.join('+');
function type(o = {}) { const g = monde(Object.assign({jour: MARDI, prepa: true, hier: 7600}, o)); return g; }
{
  const g = type(), r = regler(g); voir(r); console.log(r.dit);
  egal(r.dit, [], '2. semaine type : rien ne gêne');
  egal(r.semaine.length, 8, '2. huit jours');
  r.semaine.forEach(j => {
    const js = new Date(j.date + 'T12:00:00Z').getUTCDay(), m = j.mels.length;
    vrai(NB[js] === '1+' ? m === 1 || m === 2 : m === Number(NB[js]), '2. ' + j.jour + ' : ' + m + ' mélangeuse(s)');
    vrai(j.mels.every(x => x <= 6000), '2. ' + j.jour + ' : rien au-dessus de la taille visée ' + mels(j));
    if (m === 2) vrai(Math.abs(j.mels[0] - j.mels[1]) <= 1, '2. ' + j.jour + ' : deux moitiés ' + mels(j));
    if (j !== r.semaine[0]) vrai(j.vieilleKg <= 0.15 * r.jourKg + 5, '2. ' + j.jour + ' : vieille ration sous la règle ' + j.vieilleKg);
    vrai(H(j.heure) >= H('09:00') && H(j.heure) <= H('11:00'), '2. ' + j.jour + ' : heure dans la fenêtre ' + j.heure);
  });
  /* auge jamais vide : la vieille ration est notée juste avant chaque distribution ; on vérifie le fil de la semaine */
  const C = r.jourKg / 24;
  for (let i = 1; i < 7; i++) {
    const a = r.semaine[i - 1], b = r.semaine[i], h = 24 + (H(b.heure) - H(a.heure)) / 60;
    vrai(a.vieilleKg + a.total - C * h >= -30, '2. auge pas vide avant ' + b.jour + ' : ' + Math.round(a.vieilleKg + a.total - C * h));
  }
  const p = g.plan(L), t = S.vls(p);
  egal(t.map(x => Math.round(S.total(x) / 10)), r.semaine[0].mels.map(x => Math.round(x / 10)), '2. le chauffeur charge ce que le planning prévoit');
  vrai(!('planningDit' in p.vl) && t[0].plafond === 6000 && t[0].plafondMax === 11000, '2. plafond = taille visée, après erreur inchangé');
}
console.log('2 fait');

/* ---------- 3. chaque règle changée : le plan suivant et le code de la ration changent ---------- */
{
  const g = type(); regler(g);
  const lire = () => { g.attendre(1); const e = etat(g); return {s: JSON.stringify(e.semaine.map(j => [j.mels, j.heure])), code: g.code(L)}; };
  let avant = lire();
  [['nb_semaine', {'planning.nb_semaine': Object.assign({}, NB, {2: '1', 3: '2'})}],
   ['taille', {'planning.taille_max_kg': 7500, 'planning.vieille_ration_pct': 30}],
   ['heures', {'planning.heure_debut': '07:30', 'planning.heure_fin': '08:30'}]].forEach(([nom, cles]) => {
    g.fait(K, 'planning.regle', {id: 'chg-' + nom, cles}); const apres = lire();
    vrai(apres.s !== avant.s, '3. ' + nom + ' : le plan change'); vrai(apres.code !== avant.code, '3. ' + nom + ' : le code change');
    avant = apres;
  });
  const g2 = type(); regler(g2); const c1 = g2.code(L); g2.fait(K, 'planning.regle', {id: 'chg-pct', cles: {'planning.vieille_ration_pct': 40}}); g2.attendre(1);
  vrai(g2.code(L) !== c1, '3. vieille ration : le code change');
  const non = (cles, re) => { const r = g2.dire(K, 'planning.regle', {id: 'nonnonnon', cles}); vrai(!r.ok && re.test(r.erreur), '3. refusé : ' + JSON.stringify(cles) + ' → ' + r.erreur); };
  non({'planning.taille_max_kg': 20000}, /Taille/); non({'planning.vieille_ration_pct': 60}, /50/); non({'planning.heure_debut': '12:00'}, /avant la fin/);
  non({'planning.heure_fin': '23:00'}, /5 h et 20 h/); non({'planning.nb_semaine': {1: '3'}}, /mélangeuse/); non({'melangeuse.vl_max_kg': 1}, /inconnue/);
  /* une valeur illisible écrite à la main : la règle d'avant pour celle-là, dit à Kevin seul, jamais bloquant */
  g2.ecr('planning.taille_max_kg', 'beaucoup'); Object.keys(g2.cache).forEach(k => delete g2.cache[k]);
  const e = etat(g2); vrai(e.dit.some(x => /Taille visée : réglage absent ou illisible/.test(x)) && e.semaine.length === 8, '3. illisible : dit, le planning continue');
  vrai(S.vls(g2.plan(L))[0].plafond === 10000, '3. illisible : plafond d\'avant');
}
console.log('3 fait');

/* ---------- 4 et 5. un jour changé ; « 1+ » ---------- */
{
  const g = type(); const a = regler(g); const jeu = a.semaine[2];
  const e = g.appel(K, 'planning.essayer', {date: jeu.date, nb: '1'}); vrai(e.ok, '4. essayer : ' + e.erreur);
  egal(e.semaine[2].mels.length, 1, '4. essayer : jeudi à 1');
  egal(etat(g).semaine, a.semaine, '4. essayer n\'écrit rien');
  vrai(!g.lignes('Planning_jours').some(l => l.date), '4. aucune ligne de jour');
  const b = g.fait(K, 'planning.jour', {id: 'jour-jeudi1', date: jeu.date, nb: '1'});
  egal(b.semaine[2].mels.length, 1, '4. jeudi : 1 mélangeuse'); egal(b.semaine[2].choisi, {nb: 1, kg: null, heure: null}, '4. choisi par Kevin');
  vrai(b.semaine[1].total !== a.semaine[1].total || b.semaine[3].total !== a.semaine[3].total, '4. la veille ou le lendemain changent');
  const c = g.fait(K, 'planning.jour', {id: 'jour-jeudi2', date: jeu.date, kg: 5000, heure: '10:15'});
  egal(c.semaine[2].mels, [5000], '4. kilos choisis'); egal(c.semaine[2].heure, '10:15', '4. heure choisie');
  egal(c.semaine[2].choisi, {nb: 1, kg: 5000, heure: '10:15'}, '4. les choix s\'ajoutent');
  const d = g.fait(K, 'planning.jour', {id: 'jour-jeudi3', date: jeu.date, nb: 'auto', kg: 'auto', heure: 'auto'});
  egal(d.semaine[2].choisi, null, '4. « comme calculé »'); egal(d.semaine.map(mels), a.semaine.map(mels), '4. le plan calculé revient');
  const deux = g.fait(K, 'planning.jour', {id: 'jour-jeudi4', date: jeu.date, kg: 4000});
  egal(deux.semaine[2].mels, [4000, 4000], '4. le même poids sur chaque mélangeuse');
  const non = (d2, re) => { const r = g.dire(K, 'planning.jour', Object.assign({id: 'refusjour1'}, d2)); vrai(!r.ok && re.test(r.erreur), '4. refusé : ' + r.erreur); };
  non({date: '2027-01-25', nb: '1'}, /7 jours/); non({date: jeu.date, kg: 9000}, /taille visée/); non({date: jeu.date, nb: '3'}, /1 ou 2/); non({date: jeu.date}, /Rien à changer/);
  /* aujourd'hui déjà chargé : refus ; et le jour chargé ne bouge pas quand on change demain */
  const t = S.vls(g.plan(L))[0]; S.peser(g, 'CHARG00001', t); S.finir(g, 'CHARG00001', t);
  const apres = etat(g);
  non({date: apres.date, nb: '2'}, /déjà chargé/);
  const f = g.fait(K, 'planning.jour', {id: 'jour-demain1', date: apres.semaine[1].date, nb: '2'});
  egal(f.semaine[0].mels[0], apres.semaine[0].mels[0], '4. la mélangeuse déjà chargée ne bouge pas');
  /* 5. « 1+ » : 1, et 2 si besoin */
  const dim = x => x.semaine.find(j => j.jour === 'dim');
  const g5 = type(), un = regler(g5);
  vrai(dim(un).mels.length === 1, '5. « 1+ » : 1 quand une suffit (' + mels(dim(un)) + ')');
  const plus = g5.fait(K, 'planning.regle', {id: 'petite-taille', cles: {'planning.taille_max_kg': 4500, 'planning.nb_semaine': {0: '1+', 1: '2', 2: '2', 3: '2', 4: '2', 5: '2', 6: '2'}}});
  vrai(dim(plus).mels.length === 2 && dim(plus).mels.every(x => x <= 4500), '5. « 1+ » : 2 si une ne suffit pas (' + mels(dim(plus)) + ')');
}
console.log('4-5 faits');

/* ---------- 6. auge presque vide un jour à 1 mélangeuse ---------- */
{
  const g = monde({prepa: true, hier: 3000}); const r = regler(g); voir(r); console.log(r.dit);
  vrai(r.semaine.filter(j => j.mels.length === 2 && j.mels.every(x => x >= 5999)).length === 0, '6. pas « 2 pleines tous les jours »');
  vrai(r.semaine.every(j => j.mels.every(x => x <= 6000)), '6. jamais plus lourd que la taille visée');
  egal([r.semaine[2].mels.length, r.semaine[4].mels.length], [1, 1], '6. les autres jours à 1 le restent');
  egal(r.semaine[0].mels.length, 2, '6. le jour qui bloque : une mélangeuse de plus');
  vrai(/^Lundi : avec 1 seule mélangeuse, l'auge serait vide vers \d+ h( \d\d)? mardi\.$/.test(r.dit[0]), '6. la règle qui gêne : ' + r.dit[0]);
  vrai(r.dit.includes('Ça tient si tu mets 2 mélangeuses lundi.'), '6. le conseil calculé');
  const pk = g.plan(K), pl = g.plan(L);
  vrai(pk.vl.planningDit.length, '6. Kevin a le texte dans vl.planningDit');
  vrai(!/mélangeuses au lieu de|Ça tient si|Même avec 2|réglage absent/.test(JSON.stringify(pl)), '6. le chauffeur ne reçoit aucun texte de planning');
  const rf = g.appel(P, 'refus.jour', {avecVL: true}); vrai(rf.ok && !('planningDit' in rf.vl), '6. ni par l\'écran des refus');
  /* trop à l'auge ce matin : la règle de vieille ration ne peut pas tenir demain ; c'est dit en kg et en heures */
  const v = monde({jour: MARDI, prepa: true, hier: 15000}); const rv = regler(v); console.log(rv.dit);
  vrai(rv.dit.some(x => /Ça tient si tu acceptes [\d ]+ kg, soit \d+ h( \d\d)? de vieille ration \S+ \(ta règle : [\d ]+ kg, soit 3 h 35\)\./.test(x)), '6. vieille ration : la règle qui gêne, en kg et en heures');
  vrai(rv.semaine.every(j => j.mels.every(x => x <= 6000)), '6. jamais plus lourd');
}
console.log('6 fait');

/* ---------- 7. la commande et « Avant la mélangeuse » passent devant ---------- */
{
  const g = type(); const a = regler(g); const demain = a.semaine[1].date;
  g.fait(K, 'planning.jour', {id: 'jour-avant-cmd', date: demain, nb: '1', kg: 5000});
  const c = S.commander(g, [S.mel('CMDPLAN00001', 1, S.LG(100, 2400, 900, 250, 30))], demain); vrai(c.ok, '7. commande : ' + c.erreur);
  const b = etat(g); egal(b.semaine[1].mels, [3680], '7. la commande passe devant le planning'); vrai(b.semaine[1].commande, '7. signalée');
  const r = g.dire(K, 'planning.jour', {id: 'jour-apres-cmd', date: demain, nb: '2'}); vrai(!r.ok && /déjà une commande : change-la dans Préparer/.test(r.erreur), '7. ' + r.erreur);
  const g2 = type(); const d = regler(g2); const auj = d.date;
  g2.fait(K, 'planning.jour', {id: 'auj-planning', date: auj, nb: '1', heure: '10:30'});
  g2.fait(K, 'melangeuse.vljour', {nb: 2, mel1: '09:15', sansPlan: true});
  const e = etat(g2); egal([e.semaine[0].mels.length, e.semaine[0].heure], [2, '09:15'], '7. aujourd\'hui, « Avant la mélangeuse » passe devant');
  vrai(e.dit.some(x => /Avant la mélangeuse.*passe devant/.test(x)), '7. et c\'est dit à Kevin');
}
console.log('7 fait');

/* ---------- 8. « tous les jours » d'avant et d'après l'allumage ---------- */
{
  const g = type();
  g.fait(K, 'melangeuse.vljour', {nb: 2, portee: 'toujours', sansPlan: true});
  S.h.T0 += 3600e3;
  const a = regler(g);
  vrai(a.semaine.some(j => j.mels.length === 1), '8. « tous les jours » d\'avant : ignoré');
  S.h.T0 += 3600e3; g.attendre(1);
  g.fait(K, 'melangeuse.vljour', {nb: 2, portee: 'toujours', sansPlan: true}); g.attendre(1);
  const b = etat(g);
  vrai(b.semaine.every(j => j.mels.length === 2), '8. donné après : il vaut (' + b.semaine.map(mels).join(' | ') + ')');
  const c = g.fait(K, 'planning.jour', {id: 'date-precise1', date: b.semaine[3].date, nb: '1'});
  egal(c.semaine[3].mels.length, 1, '8. un jour précis passe devant « tous les jours »');
}
console.log('8 fait');

/* ---------- 9. annuler ---------- */
{
  const g = type(); const off = etat(g); vrai(off.regles.actif === false && off.annulable === null && off.regles.enService.tailleMax === 10000, '9. éteint : valeurs en service proposées');
  const non = g.dire(K, 'planning.jour', {id: 'jour-eteint1', date: off.date, nb: '1'}); vrai(!non.ok && /pas allumé/.test(non.erreur), '9. éteint : pas de jour');
  const pre = g.appel(K, 'planning.essayer', {cles: Object.assign({'planning.actif': 'oui'}, REGLES)}); vrai(pre.ok && pre.regles.actif && etat(g).regles.actif === false, '9. essayer l\'allumage sans rien écrire');
  const a = regler(g); vrai(a.regles.actif && /^2027-01-12 06:0\d$/.test(a.regles.depuis), '9. allumé, date gardée : ' + a.regles.depuis);
  const b = g.fait(K, 'planning.regle', {id: 'taille-7000', cles: {'planning.taille_max_kg': 7000}});
  egal(b.annulable, {id: 'taille-7000', quoi: 'les règles'}, '9. annulable');
  const b2 = g.fait(K, 'planning.regle', {id: 'taille-7000', cles: {'planning.taille_max_kg': 3000}}); egal(b2.regles.tailleMax, 7000, '9. même numéro d\'envoi : compté une fois');
  const c = g.fait(K, 'planning.jour', {id: 'jour-a-annuler', date: a.semaine[2].date, nb: '1'});
  const vieux = g.dire(K, 'planning.annuler', {id: 'taille-7000'}); vrai(!vieux.ok && /plus récent/.test(vieux.erreur), '9. on annule le dernier d\'abord');
  const d = g.fait(K, 'planning.annuler', {id: 'jour-a-annuler'}); egal(d.semaine[2].choisi, null, '9. jour annulé'); egal(d.semaine.map(mels), b.semaine.map(mels), '9. plan revenu');
  egal(g.fait(K, 'planning.annuler', {id: 'jour-a-annuler'}).semaine.map(mels), d.semaine.map(mels), '9. annulé deux fois : rien de plus');
  const e = g.fait(K, 'planning.annuler', {id: 'taille-7000'}); egal(e.regles.tailleMax, 6000, '9. règle remise'); egal(e.semaine.map(mels), a.semaine.map(mels), '9. plan d\'avant');
  /* deux choix sur le même jour : annuler le dernier remet le précédent */
  g.fait(K, 'planning.jour', {id: 'choix-un-0001', date: a.semaine[2].date, nb: '1'}); g.fait(K, 'planning.jour', {id: 'choix-deux-001', date: a.semaine[2].date, heure: '10:00'});
  egal(g.fait(K, 'planning.annuler', {id: 'choix-deux-001'}).semaine[2].choisi, {nb: 1, kg: null, heure: null}, '9. le choix d\'avant revient');
  vrai(g.lignes('Planning_jours').length >= 6, '9. rien n\'est effacé');
  const f = g.fait(K, 'planning.annuler', {id: 'choix-un-0001'}); const h = g.fait(K, 'planning.annuler', {id: f.annulable.id});
  egal(h.regles.actif, false, '9. annuler l\'allumage éteint le planning'); egal(h.semaine.map(mels), off.semaine.map(mels), '9. le plan d\'avant revient au kilo près');
}
console.log('9 fait');

/* ---------- 10. Kevin seul ---------- */
{
  const g = type(); regler(g);
  for (const cle of [X, P, L]) for (const a of ['etat', 'regle', 'jour', 'essayer', 'annuler']) {
    const r = g.appel(cle, 'planning.' + a, {_ecriture: true, _id: 'x' + cle + a, id: 'abcdefgh', cles: {'planning.actif': 'non'}, date: MARDI, nb: '1'});
    vrai(!r.ok && /accès|Réservé à Kevin/.test(r.erreur), '10. refusé ' + a + ' : ' + r.erreur);
  }
  /* même case cochée par erreur : chaque action revérifie */
  g.executer('ecrireDroitApi_')('Xavier', 'planning', true);
  const r = g.appel(X, 'planning.etat', {}); vrai(!r.ok && /Réservé à Kevin/.test(r.erreur), '10. Xavier, même coché : ' + r.erreur);
  egal(nu(g.executer('mod_planning_roles_')()), ['kevin'], '10. rôles');
}
console.log('10 fait');

/* ---------- 11. temps ---------- */
{
  const chrono = (g, quoi) => { Object.keys(g.cache).forEach(k => delete g.cache[k]); const f = g.executer('mel_lireFeuille_')(); g.G.Date.now = () => Date.now();
    const t = Date.now(); const vl = g.executer('mel_vlCalcul_')(f, 'Europe/Paris', {}).vl; const ms = Date.now() - t; g.G.Date.now = () => S.h.T0; console.log('   ' + quoi + ' : ' + ms + ' ms'); vrai(ms < 2000, '11. ' + quoi + ' sous 2 s : ' + ms + ' ms'); return vl; };
  const g1 = type(); regler(g1); chrono(g1, 'semaine type');
  const g2 = monde({prepa: true, hier: 3000}); regler(g2); chrono(g2, 'auge presque vide');
  const g3 = monde({prepa: true, hier: 500}); regler(g3, Object.assign({}, REGLES, {'planning.taille_max_kg': 3000}));
  const vl = chrono(g3, 'sans solution (taille 3 000)'); vrai(vl.semaine.every(j => j.mels.every(x => x <= 3000)), '11. sans solution : jamais plus lourd');
  vrai(vl.planningDit.some(x => /rien d'autre ne suffit/.test(x)) && !vl.avertissements.some(x => /Même avec 2/.test(x)), '11. dit à Kevin seul');
  const t = Date.now(); const e = etat(g3); console.log('   planning.etat sans solution : ' + (Date.now() - t) + ' ms', e.dit);
  vrai(e.dit.includes('Aucune règle seule ne suffit.') || e.dit.some(x => /Il manque|Ça tient si/.test(x)), '11. quelle règle gêne');
}
console.log('11 fait');

/* ---------- 12. un téléphone resté en 0.7.3 ---------- */
{
  const g = type(); regler(g);
  const a = g.fait(L, 'melangeuse.vljour', {augeVide: '08:00'}); vrai(a.vl && !a.vl.erreur && S.vls(a).length, '12. melangeuse.vljour');
  const b = g.fait(L, 'refus.ajuster', {ajustH: 1}); vrai(b.vl && !b.vl.erreur && !('planningDit' in b.vl), '12. refus.ajuster');
  const c = g.fait(K, 'melangeuse.commander_jour', {date: a.date, mels: [S.mel('CMD073000001', 1, S.LG(100, 2000, 800, 200, 30))]}); vrai(c.ok, '12. commander_jour');
  egal(Math.round(S.total(S.vls(g.plan(L))[0])), 3130, '12. la commande est chargée telle quelle');
  const t = S.vls(g.plan(L))[0]; S.peser(g, 'CHARG07300', t); S.finir(g, 'CHARG07300', t); vrai(g.lignes('Chargements').some(x => x.id_chargement === 'CHARG07300#fin' && x.type === 'fin'), '12. la mélangeuse s\'enregistre');
}
console.log(`planning_gs_test : ${ok} vérifications OK`);
