/* Tests des règles (Node, sans navigateur) : node tests/alim_regles.test.js
   Refus v0.4 : heures de ration seulement (R2), seuils 1 h / 2 h (R1, R5) et consignes exactes de Kevin,
   message au chauffeur avec les temps de chargement + mélange, grattage 2 fois par semaine (R4).
   Mélangeuse v0.4 : bandeau des refus, ajustement aux refus (R13), tolérance ±5 % des petits ingrédients (R9),
   pesée en NET (R12), validation 8 h 30 (R8), mélange 3 min (R11, v0.5.9), répartition par lot. Valeurs fictives. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ctx = {window: {}, localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, console};
ctx.window = ctx; vm.createContext(ctx);
['modules/refus.js', 'modules/melangeuse.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, {filename: f}));
const R = ctx.ARVORIK.modules.refus, M = ctx.ARVORIK.modules.melangeuse;
const s = R.reglagesDe(null);
assert.deepStrictEqual([s.vide, s.seuil2, s.parSemaine, s.maxJours, s.rappel], [60, 120, 2, 4, 3], 'seuils par défaut (réponses de Kevin)');

/* heures de ration : seulement des heures, avec les kg brut entre parenthèses */
assert.strictEqual(R.heuresTxt(60), '1 h'); assert.strictEqual(R.heuresTxt(150), '2 h 30'); assert.strictEqual(R.heuresTxt(44), '0 h 45'); assert.strictEqual(R.heuresTxt(0), '0 h');
assert.strictEqual(R.phraseReste(120, 500), 'il reste 2 h de ration (≈ 500 kg brut)');

const a7h = new Date(2026, 11, 7, 7, 0), T = {chargement: 20, melange: 6};
const cas = (kg, consoH, chauffe) => R.decider({kg, consoH, chauffe: chauffe || 'non', maintenant: a7h, nomLot: 'Vaches laitières', temps: T}, s);
assert.strictEqual(cas(100, 0), null, 'consommation inconnue : pas de décision');
let d = cas(200, 250);    // 48 min
assert.strictEqual(d.cas, 1); assert.strictEqual(d.reste, 48); assert.strictEqual(d.phrase, 'il reste 0 h 45 de ration (≈ 200 kg brut)');
assert.strictEqual(d.detail, "Nettoie toute la longueur de l'auge. Jette tous les refus mauvais (chauds ou très pailleux). Repousse ce qui est bon sur le dernier cornadis.");
assert.strictEqual(d.chauffeur.type, 'pas_avant', '48 min de ration − 26 min de chargement et mélange : pas avant 7 h 22');
assert.strictEqual(d.chauffeur.heure, '07:22');
d = cas(250, 250);        // 60 min pile
assert.strictEqual(d.cas, 2, '1 h pile = de 1 h à 2 h'); assert.strictEqual(d.detail, 'Jette le mauvais. Repousse le bon sur les deux derniers cornadis.');
d = cas(499, 250);        // 119,76 min → 120 arrondi
assert.strictEqual(d.cas, 3, 'arrondi à la minute : 2 h');
d = cas(490, 250);        // 117,6 → 118 min
assert.strictEqual(d.cas, 2);
d = cas(750, 250);        // 3 h
assert.strictEqual(d.cas, 3); assert.strictEqual(d.detail, 'Laisse les refus. Repousse pour que les vaches continuent à manger. Jette seulement les zones très pailleuses ou qui chauffent.');
assert.strictEqual(d.fin, '10:00'); assert.strictEqual(d.chauffeur.heure, '09:34', 'fin 10 h − 26 min');
assert.ok(/^Vaches laitières : il reste de la ration jusqu'à 10 h 00\.$/.test(d.chauffeur.texte), 'v0.5.9 : « Il reste de la ration jusqu\'à … » : ' + d.chauffeur.texte);
/* v0.5.3 (Kevin, 07/12/2026) : ça chauffe ou surtout de la paille → tout jeter ; Bréhand : fumière de la métha (01/01/2027), Plémy : jeter ; la mélangeuse vient maintenant */
{ const j = R.decider({kg: 750, consoH: 250, chauffe: 'oui', lotCode: 'VL_BREHAND', maintenant: a7h, nomLot: 'Vaches laitières', temps: T}, s);
  assert.strictEqual(j.consigne, 'Jette tout + lame orange'); assert.ok(/Mets-les dans la fumière de la métha\./.test(j.detail), 'Bréhand : à la fumière de la métha'); assert.ok(j.jete);
  assert.ok(/gratte l'auge à la lame orange/.test(j.detail) && j.grattage, 'v0.5.6b : VL, ça chauffe → retirer puis lame orange');
  assert.strictEqual(j.chauffeur.type, 'maintenant'); assert.strictEqual(j.fin, '10:00', 'la fin des refus (ration) reste celle des heures déclarées');
  const p = R.decider({kg: 100, consoH: 50, mangeable: 'non', chauffe: 'non', lotCode: 'GEN_PLEMY', maintenant: a7h, nomLot: 'Génisses Plémy', temps: T}, s);
  assert.strictEqual(p.consigne, 'Jette la partie abîmée', 'v0.5.5 : plus mangeables sans chauffer → seulement la partie abîmée');
  assert.ok(/partie abîmée/.test(p.detail) && /Plémy\), on la jette/.test(p.detail), 'Plémy : on jette la partie abîmée'); assert.strictEqual(p.jete, 'partie');
  const pc = R.decider({kg: 100, consoH: 50, mangeable: 'non', chauffe: 'oui', lotCode: 'GEN_PLEMY', maintenant: a7h, nomLot: 'Génisses Plémy', temps: T}, s);
  assert.strictEqual(pc.consigne, 'Jette tout'); assert.ok(/Plémy\), on les jette/.test(pc.detail), 'ça chauffe : tout jeter, même plus mangeable');
  const mg = R.decider({kg: 100, consoH: 50, chauffe: 'oui', lotCode: 'TAR_MAGUELO', maintenant: a7h, nomLot: 'Maguelo taries', temps: T}, s);
  assert.ok(/Ces refus-là, on les jette\./.test(mg.detail), 'v0.5.5 : Maguelo taries, refus à jeter');
  const vb = R.decider({kg: 750, consoH: 250, mangeable: 'non', chauffe: 'non', lotCode: 'VL_BREHAND', maintenant: a7h, nomLot: 'Vaches laitières', temps: T}, s);
  assert.ok(/Mets la partie abîmée dans la fumière de la métha/.test(vb.detail) && vb.chauffeur.type === 'pas_avant', 'Bréhand : partie abîmée à la fumière, la mélangeuse garde son heure');
  assert.ok(vb.lameOrange && /lame orange/.test(vb.detail), 'v0.5.6b : VL plus mangeables → lame orange');
  assert.ok(!p.lameOrange && !pc.lameOrange, 'Plémy : pas de lame orange');
  const h = R.decider({resteMin: 120, consoH: 250, chauffe: 'non', maintenant: a7h, nomLot: 'Vaches laitières', temps: T}, s);
  assert.strictEqual(h.kg, 500, '2 h de ration → 500 kg brut'); assert.strictEqual(h.reste, 120); }
d = cas(50, 250);         // 12 min
assert.strictEqual(d.chauffeur.type, 'maintenant'); assert.ok(/Prépare maintenant/.test(d.chauffeur.texte));
/* aucun ancien mot (R2) */
[cas(10, 250), cas(400, 250), cas(2000, 250)].forEach(x => assert.ok(!/presque rien|beaucoup/i.test(JSON.stringify(x)), 'plus de « presque rien / beaucoup »'));
/* seuils réglés par Kevin */
const s2 = Object.assign({}, s, {vide: 30, seuil2: 90});
assert.strictEqual(R.decider({kg: 200, consoH: 250, maintenant: a7h}, s2).cas, 2);
/* grattage : 2 fois par semaine → rappel au 3e jour, consigne au 4e */
assert.strictEqual(R.etatGrattage(2, 2, s).niveau, 'ok');
assert.strictEqual(R.etatGrattage(3, 1, s).niveau, 'rappel');
assert.strictEqual(R.etatGrattage(4, 1, s).niveau, 'consigne');
assert.ok(/1 sur 2/.test(R.etatGrattage(4, 1, s).texte));
assert.strictEqual(R.etatGrattage(null, 0, s).niveau, 'inconnu');

/* mélangeuse : réglages par défaut (réponses de Kevin) */
const m = M.reglagesDe(null);
assert.deepStrictEqual([m.limite, m.melange, m.lecture, m.tolerance, m.tolerancePetits, m.ajusterRefus], ['08:30', 3, 'net', 2, 5, 'oui']);
assert.strictEqual(M.toleranceDe({code: 'X1', aliment: 'Minéral'}, 30, m), 5, 'petit ingrédient (< 100 kg) : ±5 %');
assert.strictEqual(M.toleranceDe({code: 'X2', aliment: 'Additif', lot: 'PREPA'}, 150, m), 5, 'additif d\'un lot : ±5 %');
assert.strictEqual(M.toleranceDe({code: 'X3', aliment: 'Ensilage'}, 3000, m), 2);
/* bandeau des refus, facteur (R13), répartition */
const t = {id: 'VL', lots: ['VL_BREHAND'], augeVide: '11:00', demain: '10:00', heuresACouvrir: 23,
  lignes: [{code: 'X2', aliment: 'Ensilage', cible: 3000, ms: 35}], repartition: {VL_BREHAND: 1}};
assert.strictEqual(M.bandeauRefus(t, {}).niveau, 'gris');
const loin = new Date(Date.now() + 3 * 3600e3), hh = String(loin.getHours()).padStart(2, '0') + ':' + String(loin.getMinutes()).padStart(2, '0');
const b = M.bandeauRefus(t, {VL_BREHAND: {prenom: 'Paul', heure: '07:42', typeChauffeur: 'pas_avant', pasAvant: hh, fin: hh, message: 'x', consigne: 'y'}});
if (loin.getDate() === new Date().getDate()) assert.ok(/^Il reste de la ration jusqu'à/.test(b.titre) && b.niveau === 'orange', 'v0.5.9 : plus de « ne charge pas avant »');   // le soir, +3 h passe minuit : pas testable
/* v0.5.9 : deux questions séparées : « surtout de la paille » seul → tout jeter */
{ const pa = R.decider({kg: 750, consoH: 250, chauffe: 'non', paille: 'oui', lotCode: 'VL_BREHAND', maintenant: a7h, nomLot: 'Vaches laitières', temps: T}, s);
  assert.strictEqual(pa.consigne, 'Jette tout + lame orange'); assert.ok(/C'est surtout de la paille/.test(pa.detail) && pa.jete === true); }
assert.strictEqual(M.bandeauRefus(t, {VL_BREHAND: {prenom: 'P', heure: '07:00', typeChauffeur: 'maintenant', message: 'Prépare maintenant'}}).titre, 'Prépare maintenant');
const f = M.facteurRefus(t, {VL_BREHAND: {fin: '10:00'}});
assert.ok(f && Math.abs(f.facteur - 24 / 23) < 0.001, 'auge vide 1 h plus tôt → 1 h de plus à couvrir');
assert.strictEqual(M.facteurRefus(t, {VL_BREHAND: {fin: '11:00'}}), null, 'même heure que la feuille : rien à changer');
const tp = {lignes: [{code: 'X2', cible: 100, ms: 35}, {code: 'X8', cible: 10, lot: 'PREPA'}], repartition: {GEN_HANGAR: 0.5, TAR_MAGUELO: 0.3, PREPA: 0.2}};
const c = M.consommations(tp, [100, 10]);
assert.strictEqual(c.GEN_HANGAR[0].kg, 50); assert.strictEqual(c.PREPA.length, 2); assert.strictEqual(c.PREPA[1].kg, 10);
/* proposition de ration (règles de Kevin) */
assert.strictEqual(M.regleRation('liquides', 550).h, 'Ajouter de la fibre');
assert.strictEqual(M.regleRation('normales', 572).t, 'o');
/* aucun prix, aucune donnée de la ferme dans les deux modules */
['modules/refus.js', 'modules/melangeuse.js', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs'].forEach(fi => {
  const x = fs.readFileSync(path.join(__dirname, '..', fi), 'utf8');
  assert.ok(!/€|\b1[A-Za-z0-9_-]{40,}\b|docs\.google\.com\/spreadsheets\/d\/|netlify\.app|script\.google\.com\/macros\/s\//i.test(x), fi + ' : ni €, ni identifiant Drive, ni adresse');
});
console.log('OK : règles des refus (heures de ration, 3 consignes, grattage 2/semaine) et de la mélangeuse.');
