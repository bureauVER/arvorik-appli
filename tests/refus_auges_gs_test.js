/* Refus auge par auge et godet (RefusAuges.gs) : VRAIS .gs sur le faux Google.
   Personnes, 120 vaches, ration de 40 kg bruts, box et kilos INVENTÉS. L'horloge est réglée par le test.
   1 h de ration des vaches = 200 kg (100 kg par couloir). Usage : node tests/refus_auges_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const F = require('./faux_google');
const path = require('path');
let n = 0, ko = 0;
const ok = (c, m, recu) => { if (c) { n++; console.log('OK    ' + m); } else { ko++; console.log('ECHEC ' + m + (recu === undefined ? '' : '  [reçu : ' + JSON.stringify(recu) + ']')); } };
const partie = (nom, fn) => { console.log('--- ' + nom); try { fn(); } catch (e) { ok(false, nom + ' : le test s\'arrête ici : ' + String(e && e.stack || e).slice(0, 600)); } };
const sans = v => String(v === undefined || v === null ? '' : v).replace(/^'/, '').replace(/\u2060/g, '');
const pres = (v, a, t = 0.06) => sans(v) !== '' && Math.abs(Number(sans(v).replace(',', '.')) - a) <= t;

const K = 'KEVINTEST00000000001', T = 'TOMTEST0000000000001', L = 'LEATEST0000000000001';
const GENS = [[K, 'Kevin', 'kevin'], [T, 'Tom', 'salarie'], [L, 'Lea', 'chauffeur']];
const JOUR = '2027-03-08';   // un lundi
const ligne = o => { const r = new Array(11).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; };

function base(o = {}) {
  const g = F.creer({ colonnes: 26 });
  g.charger(['Api', 'Moteur', 'Aliments', 'RationRef', 'Refus', 'RefusAuges', 'Melangeuse', 'Auge', 'Historique', 'Bilan'].map(x => 'apps-script/' + x + '.gs'));
  g.executer('var __Vraie = Date, __ici = 0; Date = class extends __Vraie { constructor(...a) { if (a.length) super(...a); else super(__ici); } static now() { return __ici; } };');
  g.heure = (h, jour = JOUR) => g.executer('__ici = new __Vraie("' + jour + 'T' + h + ':00").getTime()');
  g.heure(o.heure || '06:00');
  g.executer('(function () { var f0 = DriveApp.getFileById; DriveApp.getFileById = function (id) { var f = f0(id), d = "D_" + f.getBlob().dossier, fini = false; f.getParents = function () { return { hasNext: function () { return !fini; }, next: function () { fini = true; return { getId: function () { return d; } }; } }; }; return f; }; })()');
  g.executer('function effectifs_lot_(c) { return c === "BOX2" ? { effectif: 6 } : c === "BOX3" ? { effectif: 4 } : null; }');
  g.props.API_CLES = JSON.stringify(Object.fromEntries(GENS.map(([c, prenom, role]) => [c, { prenom, role, actif: true }])));
  g.personnes(GENS.map(([, prenom, role]) => ({ prenom, role })));
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  /* ancienne feuille inventée : 5 + 20 + 15 = 40 kg bruts par vache, 120 vaches */
  const R = [['A601', 'Foin inventé', 80, 4], ['A604', 'Herbe inventée', 25, 5], ['A606', 'Maïs inventé', 40, 6]];
  const feuille = require(path.join(F.RACINE, 'tests', 'alim_feuille_fictive'))();
  feuille.Ration_100 = [['Ration de base'], ['Aliment']].concat(R.map(a => ligne({ 0: a[1], 1: a[2] / 100, 6: a[3], 7: a[3] * 100 / a[2], 10: a[0] })), [['TOTAL']]);
  feuille['Réglage vache'][0][1] = 120; feuille.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 0]];
  const ss = g.G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
  Object.keys(feuille).forEach(nom => { const sh = ss.insertSheet(nom); feuille[nom].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
  let k = 0;
  g.lire = (cle, action, d = {}) => g.appel(cle, action, d);
  g.ecrire = (cle, action, d = {}) => g.appel(cle, action, { _ecriture: true, _id: d._id || action + '-' + (++k), ...d });
  g.rangs = nom => { const sh = g.feuilles[nom]; if (!sh) return []; return sh.d.slice(1).map(l => Object.fromEntries(sh.d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]]))); };
  g.refus = lot => g.rangs('Refus').filter(x => x.code_lot === lot);
  g.ev = (type, actifs = true) => g.rangs('Auge_evenements').filter(x => (!type || x.type === type) && (!actifs || !x.annule_le));
  g.somme = () => g.ev('jete').reduce((s, x) => s + Number(x.kg_confirme || x.kg_convertis || 0), 0);
  g.bilan = () => { const r = g.lire(K, 'bilan.semaine', { lundi: JOUR }); return r.jete_kg !== undefined ? r.jete_kg : (r.semaine || {}).jete_kg; };
  g.messages = () => g.rangs('Messages').concat(g.rangs('Messages appli'));
  return g;
}
let num = 0;
const saisie = (auge, plus = {}) => ({ id: 'Pessai' + String(++num).padStart(4, '0') + auge.slice(0, 3), auge, heures: 1, chauffe: 'non', jeteKg: 0, consigne: 'Consigne inventée', cas: 2, ...plus });
const passage = (g, cle, s) => g.ecrire(cle, 'refus.passage', { ...s, _id: s.id });
const est = (s, kg) => ({ ...s, kgEstime: kg, kgConfirme: kg });

partie('les 7 auges : ce qui est écrit', () => {
  const g = base();
  let r = passage(g, T, est(saisie('vaches_nord', { heures: 1.5 }), 150));
  ok(r.ok, 'vaches nord acceptées', r.erreur);
  ok(g.refus('VL_BREHAND').length === 0, 'un seul côté : pas encore de ligne VL_BREHAND');
  const ev = g.ev('reste');
  ok(ev.length === 1 && ev[0].couloir === 'nord' && pres(ev[0].valeur, 1.5) && pres(ev[0].kg_confirme, 150) && sans(ev[0].unite) === 'heure', 'un « reste » nord : 1,5 h, 150 kg confirmés', ev);
  ok((r.passages || []).length === 1 && r.consoAuge && pres(r.consoAuge.vaches_nord, 100), 'refus.jour rend le passage et 100 kg/h par couloir', r.consoAuge);
  r = passage(g, L, est(saisie('vaches_sud', { heures: 1 }), 100));
  const vl = g.refus('VL_BREHAND');
  ok(vl.length === 1 && pres(vl[0].kg_restant, 250) && pres(vl[0].reste_min, 75) && sans(vl[0].chauffe) === 'non' && sans(vl[0].heure_fin) === '07:15', 'nord puis sud : UNE ligne VL (250 kg, 75 min, jusqu\'à 07:15)', vl[0]);

  r = passage(g, T, est(saisie('box2', { heures: 2 }), 40));
  ok(r.ok && g.refus('PREPA').length === 1 && pres(g.refus('PREPA')[0].kg_restant, 40) && pres(g.refus('PREPA')[0].reste_min, 120), 'un seul box : ses kilos seuls, ses heures', g.refus('PREPA'));
  passage(g, T, est(saisie('box3', { heures: 1 }), 15));
  const pr = g.refus('PREPA');
  ok(pr.length === 2 && pres(pr[1].kg_restant, 55), 'deux box : la dernière ligne PREPA fait la somme (55 kg)', pr.map(x => x.kg_restant));
  passage(g, T, est(saisie('hangar', { heures: 3 }), 90));
  passage(g, T, est(saisie('maguelo', { heures: 4 }), 60));
  passage(g, T, est(saisie('plemy', { heures: 5 }), 70));
  ok(g.refus('GEN_HANGAR').length === 1 && g.refus('TAR_MAGUELO').length === 1 && g.refus('GEN_PLEMY').length === 1 && pres(g.refus('GEN_PLEMY')[0].reste_min, 300), 'hangar, maguelo, plémy : une ligne chacun');
  const go = passage(g, T, saisie('godet', { nbGodets: 2, kgConfirme: 130, provenance: 'sud', heures: undefined }));
  const je = g.ev('jete');
  ok(go.ok && je.length === 1 && sans(je[0].unite) === 'kg' && pres(je[0].valeur, 130) && je[0].couloir === 'sud', 'godet : un « jete » de 130 kg au sud', go.erreur || je);
  ok(g.rangs('Refus_auges').length === 8 && g.rangs('Refus_auges').every(x => x.kg_ia === ''), 'Refus_auges : une ligne par saisie, kg_ia vide', g.rangs('Refus_auges').length);
  ok(g.feuilles['Refus_auges'].d[0].length === 28 && g.feuilles['Refus_auges'].getMaxColumns() >= 28, 'onglet neuf : 28 colonnes, feuille agrandie');
});

partie('sud puis nord, par deux personnes, à des heures différentes', () => {
  const g = base();
  g.heure('06:00'); passage(g, L, est(saisie('vaches_sud', { heures: 2 }), 200));
  g.heure('07:00'); passage(g, T, est(saisie('vaches_nord', { heures: 1 }), 100));
  const vl = g.refus('VL_BREHAND');
  ok(vl.length === 1 && sans(vl[0].heure) === '07:00' && pres(vl[0].kg_restant, 200) && pres(vl[0].reste_min, 60), 'le côté de 6 h est ramené à 7 h (100 kg mangés : 100 + 100, 60 min)', vl[0]);
});

partie('renvoi du même numéro (3 fois), et coupure au milieu', () => {
  const g = base(), a = est(saisie('vaches_nord', { heures: 2, chauffe: 'partie', jeteKg: 50 }), 200), b = est(saisie('vaches_sud', { heures: 1 }), 100);
  passage(g, T, a); passage(g, T, b);
  const avant = [g.rangs('Refus').length, g.rangs('Auge_evenements').length, g.rangs('Refus_auges').length];
  for (let i = 0; i < 3; i++) { g.appel(T, 'refus.passage', { ...a, _ecriture: true, _id: 'autre' + i }); g.appel(T, 'refus.passage', { ...b, _ecriture: true, _id: 'autre-b' + i }); }
  ok(JSON.stringify(avant) === JSON.stringify([g.rangs('Refus').length, g.rangs('Auge_evenements').length, g.rangs('Refus_auges').length]), 'rien de doublé après 3 renvois', avant);
  ok(pres(g.somme(), 50) && g.refus('VL_BREHAND').length === 1, 'jeté une seule fois (50 kg), une ligne VL');
  ok(pres(g.refus('VL_BREHAND')[0].kg_restant, 250) && sans(g.refus('VL_BREHAND')[0].chauffe) === 'non', 'partie jetée : 150 + 100 kg encore bons, pas marqué « chauffe »', g.refus('VL_BREHAND')[0]);
  /* arrêt au milieu : les lignes dérivées disparaissent, le renvoi les remet */
  g.feuilles.Refus.d.pop();
  const d = g.feuilles.Auge_evenements.d;
  for (let i = d.length - 1; i > 0; i--) if (String(d[i][0]).includes(b.id)) d.splice(i, 1);
  g.appel(T, 'refus.passage', { ...b, _ecriture: true, _id: 'reprise' });
  ok(g.refus('VL_BREHAND').length === 1 && g.ev('reste').length === 2, 'le renvoi complète ce qui manquait', [g.refus('VL_BREHAND').length, g.ev('reste').length]);
});

partie('photo avant la saisie ; « vu » ; droits sur les photos', () => {
  const g = base(), s = est(saisie('hangar', { heures: 2 }), 60), photo = { base64: Buffer.from('photo inventée').toString('base64'), type: 'image/jpeg' };
  const ph = { id: s.id, moment: 'avant', cote: 1, prise_a: JOUR + ' 05:59', galerie: false, photo };
  let r = g.ecrire(T, 'refus.passage_photo', ph);
  ok(r.ok && r.recu && g.refus('GEN_HANGAR').length === 0, 'la photo arrive la première : gardée, rien d\'autre écrit', r.erreur);
  g.ecrire(T, 'refus.passage_photo', ph);
  ok(Object.keys(g.drive.fichiers).length === 1, 'même photo renvoyée : rien de plus dans le Drive');
  passage(g, T, { ...s, raisons: { apres1: 'Trop sombre', apres2: 'Trop sombre' } });
  ok(g.rangs('Refus_auges').length === 1 && g.refus('GEN_HANGAR').length === 1, 'la saisie complète la ligne de la photo');
  const vu = g.lire(K, 'refus.jour').passages[0];
  ok(vu.photos.length === 1 && vu.photos[0].id && vu.raisons.apres1 === 'Trop sombre', 'Kevin : numéro de la photo et raison', vu);
  ok(!g.lire(T, 'refus.jour').passages[0].photos[0].id, 'un salarié ne reçoit pas le numéro des photos');
  ok(g.ecrire(K, 'refus.photo', { id: vu.photos[0].id }).base64, 'refus.photo rend cette photo');
  r = g.ecrire(K, 'refus.auge_vue', { id: s.id });
  ok(r.ok && r.vu_a === '06:00' && g.lire(K, 'refus.jour').passages[0].vu_a === '06:00', '« Vu » par Kevin', r);
});

partie('nord refait à 10 h, puis corrigé', () => {
  const g = base();
  const a = est(saisie('vaches_nord', { heures: 2 }), 200), b = est(saisie('vaches_sud', { heures: 2 }), 200);
  passage(g, T, a); passage(g, T, b);
  g.heure('10:00');
  const c = est(saisie('vaches_nord', { heures: 4 }), 400);
  passage(g, T, c);
  const vl = g.refus('VL_BREHAND');
  ok(vl.length === 2 && sans(vl[1].heure) === '10:00' && pres(vl[1].kg_restant, 400), 'nouvelle ligne VL à 10 h (sud ramené : 200 − 400 < 0, donc 0, + 400)', vl.map(x => [x.heure, x.kg_restant]));
  ok(g.rangs('Refus_auges').length === 3, 'l\'ancienne saisie reste dans la base');
  g.appel(T, 'refus.passage', { ...a, _ecriture: true, _id: 'vieux' });
  ok(g.refus('VL_BREHAND').length === 2, 'un vieux renvoi ne ré-écrit pas une ligne avec les anciennes valeurs');
  const d = est(saisie('vaches_nord', { heures: 3, corrige: c.id }), 300);
  ok(passage(g, T, d).ok, 'Tom corrige sa saisie du jour');
  const ra = g.rangs('Refus_auges').find(x => x.id === c.id);
  ok(ra.annule_le && sans(ra.annule_par) === 'Tom', 'l\'ancienne est marquée annulée, pas effacée', ra);
  ok(g.ev('reste').filter(x => String(x.id).startsWith(c.id)).length === 0 && g.ev('reste', false).filter(x => String(x.id).startsWith(c.id)).length === 1, 'son « reste » est annulé, pas effacé');
  ok(pres(g.refus('VL_BREHAND').slice(-1)[0].kg_restant, 300), 'la dernière ligne VL suit la correction', g.refus('VL_BREHAND').slice(-1)[0]);
  const r = passage(g, L, est(saisie('vaches_nord', { heures: 1, corrige: d.id }), 100));
  ok(!r.ok && /Demande à Kevin/.test(r.erreur), 'un autre salarié ne corrige pas la saisie de Tom', r);
  ok(passage(g, K, est(saisie('vaches_nord', { heures: 1, corrige: d.id }), 100)).ok, 'Kevin corrige tout');
});

partie('godet : même tas, pas le même tas, dans les deux ordres ; une seule fois dans le bilan', () => {
  let g = base();
  const a = est(saisie('vaches_nord', { heures: 2, chauffe: 'partie', jeteKg: 70 }), 200);
  passage(g, T, a);
  ok(pres(g.somme(), 70) && pres(g.bilan(), 70), 'jeté au passage : 70 kg (bilan aussi)', [g.somme(), g.bilan()]);
  const god = saisie('godet', { nbGodets: 1, kgConfirme: 90, provenance: 'nord', memeTas: true, lie_a: a.id });
  g.heure('07:00'); passage(g, T, god);
  ok(pres(g.somme(), 90) && pres(g.bilan(), 90) && g.ev('jete').length === 1, 'même tas : le godet remplace (90 kg, une seule fois)', [g.somme(), g.bilan()]);
  g.appel(T, 'refus.passage', { ...a, _ecriture: true, _id: 'encore' });
  ok(pres(g.somme(), 90), 'renvoi du passage : le jeté annulé ne revient pas', g.somme());
  const god2 = saisie('godet', { nbGodets: 1, kgConfirme: 90, provenance: 'nord', corrige: god.id });
  passage(g, T, god2);
  ok(pres(g.somme(), 160) && pres(g.bilan(), 160), 'godet corrigé « pas le même tas » : le jeté du passage revient (70 + 90)', [g.somme(), g.bilan()]);

  g = base();
  passage(g, T, a);
  passage(g, T, saisie('godet', { nbGodets: 1, kgConfirme: 90, provenance: 'nord' }));
  ok(pres(g.somme(), 160) && pres(g.bilan(), 160), 'pas le même tas : les deux comptent', [g.somme(), g.bilan()]);

  g = base();   // hors réseau, deux téléphones : le godet arrive avant le passage
  passage(g, T, god); passage(g, T, a);
  ok(pres(g.somme(), 90) && pres(g.bilan(), 90), 'godet arrivé avant le passage : toujours 90 kg une seule fois', [g.somme(), g.bilan()]);
  const a2 = est(saisie('vaches_nord', { heures: 1, chauffe: 'partie', jeteKg: 70, corrige: a.id }), 100);
  passage(g, T, a2);
  ok(pres(g.somme(), 90), 'le passage corrigé ne recompte pas le tas déjà dans le godet', g.somme());

  g = base();   // l'autre sens : le godet d'abord, le passage dit « c'est le même tas »
  const g0 = saisie('godet', { nbGodets: 1, kgConfirme: 90, provenance: 'nord' });
  passage(g, T, g0);
  passage(g, T, { ...a, memeTas: true, lie_a: g0.id });
  ok(pres(g.somme(), 90), 'godet puis passage « même tas » : une seule fois', g.somme());
});

partie('tout jeté', () => {
  const g = base();
  passage(g, T, est(saisie('vaches_nord', { heures: 1, chauffe: 'tout' }), 100));
  passage(g, T, est(saisie('vaches_sud', { heures: 2, chauffe: 'tout' }), 200));
  const x = g.refus('VL_BREHAND')[0];
  ok(sans(x.chauffe) === 'oui' && pres(x.reste_min, 90) && pres(x.kg_restant, 300) && pres(g.somme(), 300), 'tout jeté des deux côtés : « chauffe » oui, 300 kg jetés une fois', x);
  ok(g.ev('reste').every(e => pres(e.valeur, 0)), 'reste 0 sur les deux couloirs');
  const g2 = base();
  passage(g2, T, est(saisie('vaches_nord', { heures: 1, chauffe: 'tout' }), 100));
  passage(g2, T, est(saisie('vaches_sud', { heures: 2 }), 200));
  ok(sans(g2.refus('VL_BREHAND')[0].chauffe) === 'non' && pres(g2.refus('VL_BREHAND')[0].kg_restant, 200), 'un seul côté jeté : « chauffe » non, reste le sud', g2.refus('VL_BREHAND')[0]);
});

partie('les heures donnent la même ration par l\'ancien et le nouveau chemin', () => {
  const plan = g => { const p = g.lire(K, 'melangeuse.plan'); const v = p.vl || {}; return { erreur: v.erreur, total: v.total, stock: v.stock && v.stock.kg, mels: (v.melangeuses || []).map(m => m.total), reste: v.refus && v.refus.resteMin, C: v.C }; };
  const vieux = base();
  vieux.ecrire(T, 'refus.enregistrer', { id: 'R-ancien-1', lot: 'VL_BREHAND', kgRestant: 250, resteMin: 75, consoKgH: 200, chauffe: 'non', paille: 'non', mangeable: 'oui', cas: 2, fin: '07:15', consigne: 'x' });
  const neuf = base();
  passage(neuf, T, est(saisie('vaches_nord', { heures: 1.5 }), 150)); passage(neuf, T, est(saisie('vaches_sud', { heures: 1 }), 100));
  const a = plan(vieux), b = plan(neuf);
  ok(!a.erreur && a.total > 0 && a.reste === 75, 'le plan de l\'ancien chemin se calcule', a);
  ok(JSON.stringify(a) === JSON.stringify(b), 'nord 1 h 30 + sud 1 h : mêmes kilos, même stock, mêmes mélangeuses', [a, b]);
});

partie('lundi : nettoyage après nord et sud ; et ancien téléphone le même jour', () => {
  const g = base();
  passage(g, T, est(saisie('vaches_nord', { heures: 1, chauffe: 'partie', jeteKg: 40 }), 100));
  passage(g, T, est(saisie('vaches_sud', { heures: 1 }), 100));
  g.heure('07:30');
  g.ecrire(T, 'auge.nettoyage', { id: 'Nlundi000001', heure: '07:30', jete: { nord: { valeur: 0, unite: 'kg' }, sud: { valeur: 0, unite: 'kg' } }, resteH: { nord: 0.5, sud: 1 } });
  ok(g.refus('VL_BREHAND').length === 1, 'pas de deuxième ligne VL_BREHAND pour le nettoyage');
  ok(pres(g.somme(), 40), 'le jeté reste compté une fois', g.somme());
  /* l'ancien écran (0.7.3) d'un autre téléphone */
  const r = g.ecrire(L, 'refus.enregistrer', { id: 'R-ancien-2', lot: 'PREPA', kgRestant: 30, resteMin: 60, chauffe: 'non', cas: 2, consigne: 'x' });
  ok(r.ok && r.lots.PREPA.dernier.kgRestant === 30, 'refus.enregistrer marche toujours', r.erreur);
  ok(g.ecrire(L, 'refus.auge6h', { id: 'Aauge000001', reste: 'peu', chauffe: 'non' }).ok, 'refus.auge6h marche toujours');
  ok(g.ecrire(L, 'auge.evenement', { id: 'Jancien00001', type: 'jete', couloir: 'sud', valeur: 25, unite: 'kg', motif: 'chauffe' }).ok, 'auge.evenement marche toujours');
  const j = g.lire(K, 'refus.jour');
  ok(j.jetes.length === 2 && j.lots.VL_BREHAND.dernier, 'le nouvel écran voit le jeté de l\'ancien', j.jetes);
  const gg = base();
  gg.ecrire(L, 'auge.evenement', { id: 'Jancien00002', type: 'reste', couloir: 'sud', valeur: 2, unite: 'heure', motif: 'autre', kgConfirme: 180 });
  passage(gg, T, est(saisie('vaches_nord', { heures: 1 }), 100));
  ok(gg.refus('VL_BREHAND').length === 1 && pres(gg.refus('VL_BREHAND')[0].kg_restant, 280), 'nord au nouvel écran, sud déjà noté à l\'ancien : une ligne VL', gg.refus('VL_BREHAND'));
});

partie('pas assez : Kevin une fois, jamais le chauffeur', () => {
  const g = base();
  passage(g, T, est(saisie('vaches_nord', { heures: 0.5 }), 50));
  passage(g, T, est(saisie('vaches_sud', { heures: 0.5 }), 50));
  const alertes = () => g.rangs(g.executer('API_ALERTES')), msg = () => g.rangs(g.executer('API_MESSAGES'));
  const a = alertes().filter(x => String(x.Id || x.id || Object.values(x)[0]).startsWith('rauge_vaches'));
  ok(a.length === 1, 'une alerte pour les vaches', alertes());
  g.heure('06:30');
  passage(g, T, est(saisie('vaches_nord', { heures: 0 }), 0));
  ok(alertes().length === 1, 'une seule fois par jour', alertes().length);
  const m = msg().map(x => Object.values(x).join(' | '));
  ok(m.length === 1 && /kevin/i.test(m[0]), 'un seul message, pour Kevin', m);
  ok(m.every(x => !/chauffeur/i.test(x) && !x.includes('| Lea |')), 'rien au chauffeur', m);
  ok(/Vaches : il reste de la ration jusqu'à .*mélangeuse est prévue.*Tu décides\./.test(m[0] || ''), 'le texte', m[0]);
  const h = base();
  h.executer('function lots_etat_() { return { tient: { fin: "2027-03-09T08:00" } }; }');
  passage(h, T, est(saisie('hangar', { heures: 3 }), 90));
  const mh = h.rangs(h.executer('API_MESSAGES')).map(x => Object.values(x).join(' | '));
  ok(mh.length === 1 && /Génisses hangar : .*demain à 8 h 00/.test(mh[0]), 'autre lot : la prochaine distribution connue', mh);
});

partie('avec Conso.gs (faux) : le même chiffre partout', () => {
  const g = base();
  g.executer('function conso_vl_() { return { kgH: 300, kgVacheJour: 60, vaches: 120, jours: 5, source: "mesure", texte: "mesuré sur 5 jours" }; } function conso_controle_() { return { kg: 10, fin: "11:00", ecartMin: 200 }; }');
  const r = g.lire(K, 'refus.jour');
  ok(pres(r.consoAuge.vaches_sud, 150) && pres(r.consoH.VL_BREHAND, 300) && r.conso.jours === 5 && r.controleVL.fin === '11:00', 'jour : conso et contre-calcul', [r.consoAuge, r.consoH, r.controleVL]);
  ok(pres(g.lire(K, 'auge.etat').tauxHeure.kg, 300), 'augev_taux_ prend la même');
  ok(g.executer('augev_taux_("2027-03-08", 60).kg') === 150, 'avec des vaches données : kg par vache et par jour × vaches ÷ 24');
  ok(g.lire(T, 'refus.jour').controleVL === undefined, 'contre-calcul : Kevin seul');
  passage(g, T, est(saisie('vaches_nord', { heures: 1 }), 150));
  passage(g, T, est(saisie('vaches_sud', { heures: 1 }), 150));
  const m = g.rangs(g.executer('API_MESSAGES')).map(x => Object.values(x).join(' | '));
  ok(m.some(x => /Les kilos distribués disent plutôt 11 h 00/.test(x)), 'Kevin prévenu du contre-calcul', m);
  ok(g.lire(K, 'melangeuse.plan').ok, 'la mélangeuse répond');
});

partie('jour passé, refus de saisies fausses', () => {
  const g = base();
  const r = passage(g, T, est(saisie('vaches_nord', { date: '2027-03-05', heure: '06:00' }), 100));
  ok(!r.ok && g.rangs('Refus_auges').length === 0, 'jour passé : refusé à un salarié, rien d\'écrit', r);
  ok(passage(g, K, est(saisie('vaches_nord', { date: '2027-03-05', heure: '06:00' }), 100)).ok && g.refus('VL_BREHAND').length === 0 && sans(g.ev('reste')[0].date) === '2027-03-05', 'Kevin : un jour passé, seules les lignes de l\'auge');
  ok(!passage(g, T, saisie('godet', { nbGodets: 1, provenance: 'nord' })).ok, 'godet sans kilos : refusé');
  ok(!passage(g, T, saisie('vaches_nord', { chauffe: 'partie' })).ok, '« une partie » sans kilos jetés : refusé');
  ok(!g.appel(T, 'refus.passage', { ...saisie('box2'), _id: 'x' }).ok, 'sans « écriture » : refusé');
});

partie('correction : les photos restent', () => {
  const g = base(), a = est(saisie('plemy', { heures: 2 }), 50), photo = { base64: 'cGhvdG8=', type: 'image/jpeg' };
  passage(g, T, a); g.ecrire(T, 'refus.passage_photo', { id: a.id, moment: 'avant', cote: 2, photo });
  const b = est(saisie('plemy', { heures: 3, corrige: a.id }), 75);
  passage(g, T, b);
  const p = g.lire(K, 'refus.jour').passages;
  ok(p.length === 1 && p[0].id === b.id && p[0].photos.length === 1 && p[0].photos[0].cote === '2', 'la nouvelle saisie garde la photo', p);
  g.ecrire(T, 'refus.passage_photo', { id: b.id, moment: 'avant', cote: 2, photo: { base64: 'bmV1dmU=', type: 'image/jpeg' } });
  ok(Object.keys(g.drive.fichiers).length === 2, 'une photo neuve remplace l\'ancienne place');
});

console.log('\nrefus_auges_gs_test : ' + n + ' OK, ' + ko + ' échec(s)');
process.exit(ko ? 1 : 0);
