/* Santé, livraison 1, part D, 2e passe (contrôle qualité, R1) – « Tout fait nouveau parle, même en pause ».
   Même décor que sante1_alertes_troupeau_test.js (lignes INVENTÉES, horloge et services Google imités, aucun message réel).
   PREALABLE = déjà vrai sur 9614b97 ; les autres lignes y échouent.
   Usage : node tests/sante1_alertes_faits_test.js */
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module');
/* le décor (serveur, journee, robots…) est repris de l'autre test, sans ses vérifications */
const autre = path.join(__dirname, 'sante1_alertes_troupeau_test.js');
let src = fs.readFileSync(autre, 'utf8'); src = src.slice(0, src.indexOf('/* ---------- 1. le cas réel'));
const mod = new Module(autre); mod.filename = autre; mod.paths = module.paths;
mod._compile(src + '\nmodule.exports = {serveur, journee, robots, arrive, onglet, urgents, mois, PAQUET, K};', autre);
const {serveur, journee, robots, arrive, onglet, urgents, mois, PAQUET, K} = mod.exports;
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };

const avec = (...d) => { const P = JSON.parse(JSON.stringify(PAQUET)); P.declencheurs.push(...d); return P; };
const MAM = Object.assign(mois('T-7.1/D2', 'mammites'), {mesure: 'mammites_cliniques', fenetre_j: 7, orange: null, rouge: 3, unite: ''});
const cas = (nums, j) => 'H_TEST = ' + JSON.stringify(nums.map(n => ({animal: String(n), date: '2026-12-' + j, maladie: 'Mammite'})));
const suite = n => Array.from({length: n}, (_, i) => 8801 + i);
const L2 = g => onglet(g, 'Sante6_troupeau').filter(l => l[4] === 'T-7.1/D2' && l[6]);
const msg = g => onglet(g, 'Messages').filter(m => /^URGENT/.test(m[4]) && /mammites/.test(m[4])).map(m => m[4]);
const ecran = g => g.appel(K, 'troupeau.etat', {}).alertes.find(a => a.declencheur === 'T-7.1/D2');
/* départ : 14/12 robots en route, aucune mammite ; puis [jour, robots ?, code des cas] */
function jouer(etapes, P) {
  const g = serveur(P || avec(MAM)); g.executer('H_TEST = []'); journee(g, 14, arrive(g, 14));
  etapes.forEach(([j, neuf, code]) => journee(g, j, {'05:40': () => { if (neuf) robots(g, j); if (code) g.executer(code); }}));
  return g;
}

/* 1. pire cas du contrôleur : robots muets, 3 cas, réglés, 3 AUTRES vaches (2 messages par URGENT : 2 personnes) */
{
  const g = jouer([[15, false, cas([8801, 8802, 8803], 15)], [16, false, 'H_TEST = []']]);
  ok(msg(g).length === 2 && L2(g).length === 1, 'PREALABLE robots muets, 3 mammites le 15 : URGENT et 1 ligne');
  journee(g, 17, {'05:40': () => g.executer(cas([8804, 8805, 8806], 17))});
  ok(msg(g).length === 4 && L2(g).length === 2, 'réglées le 16, puis 3 AUTRES vaches le 17 : URGENT et 1 ligne');
  const d = (ecran(g) || {}).detail || '';
  ok(/8804/.test(d) && !/rien de nouveau/.test(d) && !/mêmes chiffres/.test(d), 'écran le 17 : pas de « rien de nouveau »');
  [18, 19, 20].forEach(j => journee(g, j));
  ok(msg(g).length === 4 && L2(g).length === 2, 'du 18 au 20, mêmes vaches : ni URGENT ni ligne en plus');
  ok(/mêmes chiffres que le 17\/12$/.test((ecran(g) || {}).detail || ''), 'écran le 20 : « mêmes chiffres que le 17/12 » (le jour de la dernière ligne)');
}
/* 2. éteinte en pause, puis les MÊMES vaches */
{
  const g = jouer([[15, false, cas([8801, 8802, 8803], 15)], [16, false, 'H_TEST = []'], [17, false, cas([8801, 8802, 8803], 17)]]);
  ok(msg(g).length === 4 && L2(g).length === 2, 'rouge éteinte en pause, puis revenue avec les mêmes vaches : URGENT');
}
/* 3. même compte, un animal différent, sans extinction */
{
  const g = jouer([[15, false, cas([8801, 8802, 8803], 15)], [16, false, cas([8802, 8803, 8804], 16)]]);
  ok(msg(g).length === 4 && /du nouveau : 8804\./.test(msg(g)[3] || '') && L2(g).length === 2, 'en pause, toujours 3 vaches mais une autre : URGENT « du nouveau : 8804 »');
  journee(g, 17, {'05:40': () => g.executer(cas([8802, 8803], 16))}); journee(g, 18, {'05:40': () => g.executer(cas([8801, 8802, 8803], 18))});
  ok(msg(g).length === 6, 'une vache sortie de l\'alerte puis revenue : fait nouveau');
}
/* 4. robots en route : remplacées chaque jour */
{
  const g = jouer([[15, true, cas([8801, 8802, 8803], 15)], [16, true, cas([8804, 8805, 8806], 16)], [17, true, cas([8807, 8808, 8809], 17)], [18, true, null]]);
  ok(msg(g).length === 6, 'robots en route, 3 autres vaches le 16 puis le 17 : un URGENT à chaque fois, rien le 18');
}
/* 5. 11 cas puis 12, en pause et avec données neuves ; 11 puis 10 : rien */
[false, true].forEach(neuf => {
  const g = jouer([[15, neuf, cas(suite(11), 15)], [16, neuf, cas(suite(12), 15)], [17, neuf, null]]);
  ok(msg(g).length === 4 && /8812/.test(msg(g)[3] || ''), '11 cas puis 12 (' + (neuf ? 'données neuves' : 'pause') + ') : URGENT qui cite la 12e vache, puis silence');
});
{
  const g = jouer([[15, false, cas(suite(11), 15)], [16, false, cas(suite(10), 15)]]);
  ok(msg(g).length === 2 && L2(g).length === 1, 'PREALABLE 11 cas puis 10, mêmes vaches : rien');
}
/* 6. deux faits le même jour */
{
  const g = serveur(avec(MAM)); g.executer('H_TEST = []'); journee(g, 14, arrive(g, 14));
  journee(g, 15, {'13:00': () => g.executer(cas([8801, 8802, 8803], 15)), '17:00': () => g.executer(cas([8804, 8805, 8806], 15))});
  ok(msg(g).length === 4 && L2(g).length === 1, 'même jour, 3 autres vaches à 17 h : 2e URGENT (ligne du jour mise à jour)');
}
/* 7. alerte sans liste d'animaux : la moindre hausse */
{
  const g = serveur(); journee(g, 14, arrive(g, 14)); const u = urgents(g);
  journee(g, 15, arrive(g, 15, {cellules: 301}));
  ok(urgents(g) === u + 2, 'cellules du tank 300 → 301 : URGENT');
  journee(g, 16, arrive(g, 16, {cellules: 301})); journee(g, 17, arrive(g, 17, {cellules: 299}));
  ok(urgents(g) === u + 2, 'PREALABLE puis 301 et 299 : pas de répétition');
  journee(g, 18, arrive(g, 18, {cellules: 299}));
  ok(urgents(g) === u + 4, '3e jour de données neuves : un rappel');
}
/* 8. veau pas mieux : les jours montent seuls, un autre veau est un fait nouveau */
{
  const VX = Object.assign(mois('T-11b/D2', 'veaux'), {mesure: 'veau_pas_mieux', orange: null, rouge: 2, unite: 'j'});
  const v = l => 'V_TEST = ' + JSON.stringify(l.map(([n, j]) => ({numero: String(n), maladeDepuis: '2026-12-' + j, traitDebut: '2026-12-' + j, dernierSuivi: '', signes: ''})));
  const P = avec(VX); P.arbres['T-11b'] = {id: 'T-11b', type: 'T', titre: 'FAUX', cases: {}};
  const g = serveur(P); g.executer('var V_TEST = []; function veauxFicheLire_() { return V_TEST; }');
  const n = () => onglet(g, 'Messages').filter(m => /^URGENT/.test(m[4]) && /veaux/.test(m[4])).length;
  journee(g, 14, arrive(g, 14)); g.executer(v([[5201, 14]])); [15, 16, 17, 18].forEach(j => journee(g, j));
  ok(n() === 2, 'PREALABLE veau pas mieux depuis 2, 3, 4 jours : un seul URGENT');
  g.executer(v([[5201, 14], [5202, 17]])); [19, 20].forEach(j => journee(g, j));
  ok(n() === 4, 'un 2e veau arrive au seuil : URGENT');
}
/* 9. signalements saisis dans l'appli, robots muets */
{
  const BOI = Object.assign(mois('T-8a/D2', 'boiteries'), {mesure: 'boiteries_nouvelles', fenetre_j: 7, orange: 2, rouge: null, unite: ''});
  const P = avec(BOI); P.arbres['T-8a'] = {id: 'T-8a', type: 'T', titre: 'FAUX', cases: {}};
  const g = serveur(P), sig = (n, j) => g.executer(`(function(){ var s = SpreadsheetApp.getActive(), f = s.getSheetByName("Sante_signales"); if (!f) { f = s.insertSheet("Sante_signales"); f.appendRow(["Date", "Animal", "Motifs"]); } f.appendRow(["2026-12-${j}", "${n}", "boiterie"]); })()`);
  const nb = () => onglet(g, 'Sante6_troupeau').filter(l => l[4] === 'T-8a/D2').length;
  journee(g, 14, arrive(g, 14)); journee(g, 15, {'10:00': () => { sig(8801, 15); sig(8802, 15); }}); const n1 = nb();
  journee(g, 16, {'10:00': () => g.executer('SpreadsheetApp.getActive().getSheetByName("Sante_signales").d.splice(1, 1)')});
  const n2 = nb(); journee(g, 17, {'10:00': () => sig(8803, 17)});
  ok(n1 === 1 && n2 === 1 && nb() === 2, 'robots muets, orange : une autre vache signalée boiteuse le 17 → 1 ligne');
}
/* 10. panne de lecture : n'éteint rien */
{
  const g = jouer([[15, false, cas([8801, 8802, 8803], 15)]]);
  journee(g, 16, {'05:40': () => g.executer('var GH = H_TEST; H_TEST = null; var GF = s6tFeuille_; s6tFeuille_ = function (n) { return n === "Sante_signales" ? null : GF(n); }'), '13:00': () => g.executer('H_TEST = GH')});
  ok(msg(g).length === 2 && L2(g).length === 1, 'PREALABLE soins illisibles une matinée, puis relus : pas de répétition');
}
/* 11. mémoire : longue liste, propriété du script sous 9 000 caractères */
{
  const g = jouer([[15, false, cas(suite(300), 15)], [16, false, null], [17, false, cas(suite(301), 15)]]);
  ok(msg(g).length === 4 && g.props.S6T_ROUGES.length < 9000, 'longue liste (300 puis 301 vaches) : URGENT, mémoire de ' + g.props.S6T_ROUGES.length + ' caractères');
}
/* 12. ancienne mémoire (0.6.4) : les vaches déjà dites sont relues dans l'onglet */
{
  const vieux = '({jour: "2026-12-15", ids: ["T-7.1/D3", "T-7.1/D2"]})';
  const g = jouer([[15, false, cas([8801, 8802, 8803], 15)]]); g.props.S6T_ROUGES = JSON.stringify(g.executer(vieux));
  journee(g, 16);
  const h = jouer([[15, false, cas([8801, 8802, 8803], 15)]]); h.props.S6T_ROUGES = JSON.stringify(h.executer(vieux));
  journee(h, 16, {'00:10': () => h.executer(cas([8804, 8805, 8806], 16))});
  ok(msg(g).length === 2 && msg(h).length === 4, 'mise en ligne en pleine panne : mêmes vaches = silence, 3 autres = URGENT');
}
/* 13. une seule source en erreur (les autres lues) : les vaches qui manquent ne sont pas « réglées » */
{
  const g = jouer([[15, false, cas([8801, 8802, 8803], 15)]]);
  journee(g, 16, {'05:40': () => g.executer('var GL = santeHorizonLignesOnglet_; santeHorizonLignesOnglet_ = function () { throw new Error("panne"); }; insertion = SpreadsheetApp.getActive().insertSheet("Sante_signales")'), '13:00': () => g.executer('santeHorizonLignesOnglet_ = GL')});
  ok(msg(g).length === 2 && L2(g).length === 1, 'PREALABLE une source en panne une matinée : pas de fausse « nouvelle » alerte au retour');
}
console.log(`sante1_alertes_faits_test : ${nOk} OK, ${nKo} ECHEC`);
process.exit(nKo ? 1 : 0);
