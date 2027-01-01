/* Refus, une page – ce qui part (lot 2, contrat 2 de lot2/INDEX) : A.refusEnvoi neuve, estime, manque, actions, envoyer, dans Node.
   Écrit d'après le contrat. Taux, prénoms et quantités INVENTÉS. Usage : node tests/refus_envoi_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, ko = 0; const ok = (c, m) => { if (c) n++; else ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const meme = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ` (attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)})`));

let HEURE = '2027-01-01T09:00:00';   // vendredi
const boite = {};
const G = {console, setTimeout, clearTimeout, navigator: {onLine: true}, localStorage: {getItem: k => k in boite ? boite[k] : null, setItem: (k, v) => { boite[k] = String(v); }, removeItem: k => { delete boite[k]; }},
  document: {addEventListener() {}, dispatchEvent() {}}, CustomEvent: function () {}};
G.window = G; G.self = G; vm.createContext(G);
const VD = vm.runInContext('Date', G);
G.Date = class extends VD { constructor(...a) { if (a.length) super(...a); else super(VD.parse(HEURE)); } static now() { return VD.parse(HEURE); } };
['refus', 'auge', 'auge_jete', 'auge_lundi', 'refus_envoi'].forEach(m => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'modules', m + '.js'), 'utf8'), G, {filename: m + '.js'}));
const A = G.ARVORIK, X = A.refusEnvoi, R = A.modules.refus;
ok(X && ['neuve', 'charger', 'estime', 'manque', 'actions', 'envoyer', 'lignes', 'reprendre', 'ancienBrouillon'].every(k => typeof X[k] === 'function'), 'A.refusEnvoi a les neuf fonctions du contrat');

const CTX = (role, prenom, plus) => Object.assign({utilisateur: {prenom: prenom || 'Zoé', role: role || 'salarie'}, prenom: prenom || 'Zoé', role: role || 'salarie', aujourdhui: HEURE.slice(0, 10), demo: false,
  reglage: (k, d) => d, voit: () => true}, plus);
const E = plus => Object.assign({jour: {date: HEURE.slice(0, 10), lots: {}, consoH: {VL_BREHAND: 500, PREPA: 40, TAR_MAGUELO: 30, GEN_PLEMY: 20, GEN_HANGAR: 25}, tempsRef: {}}, auge: null, taux: 500,
  conversions: [{unite: 'godet', kg_par_unite: 200, du: '2026-01-01'}, {unite: 'm3', kg_par_unite: 350, du: '2026-01-01'}], lundi: false, lundiOublie: false, vieux: false, erreur: ''}, plus);
const F = plus => Object.assign(X.neuve(new G.Date(), E()), plus);
const R2 = (nord, sud) => ({nord, sud});
const J = (nord, sud, unite) => ({nord, sud, unite: unite || 'godet'});
const actions = (f, e, c) => JSON.parse(JSON.stringify(X.actions(f, e || E(), c || CTX())));
const de = (l, a, type) => l.filter(x => x.action === a && (!type || x.donnees.type === type));
const un = (l, a) => (de(l, a)[0] || {donnees: {}}).donnees;

/* ---------- neuve ---------- */
const f1 = X.neuve(new G.Date(), E()), f2 = X.neuve(new G.Date(), E());
ok(/^Q[0-9a-z]{9,19}$/.test(f1.id) && f1.id !== f2.id, `neuve : id « Q » + base 36, 10 à 20 signes, jamais deux fois le même (${f1.id})`);
meme([f1.date, f1.heure, f1.lundi, f1.reste, f1.poids, f1.etat, f1.lots, f1.photos, f1.corrige], ['', '', false, R2(null, null), '', '', {}, {}, null], 'neuve : tout est vide');
ok(f1.jete && f1.jete.nord === null && f1.jete.sud === null && ['godet', 'heure', 'm3', 'kg'].includes(f1.jete.unite), 'neuve : rien de jeté, une unité choisie');
HEURE = '2027-01-04T09:00:00';
/* DECISIONS (01/01) passe devant le contrat de l'INDEX : « case jamais cochée d'office » */
ok(X.neuve(new G.Date(), E({lundi: true})).lundi === false, 'neuve : le lundi, la case du nettoyage n\'est jamais cochée d\'office');
HEURE = '2027-01-01T09:00:00';

/* ---------- estime ---------- */
meme(X.estime(F({reste: R2(2, 1)}), E()), 750, 'estime : nord 2 h, sud 1 h = 1,5 h de troupeau = 750 kg à 500 kg/h');
meme([X.estime(F({reste: R2(2, null)}), E()), X.estime(F({reste: R2(null, 1)}), E()), X.estime(F({reste: R2(2, 1)}), E({taux: null, jour: {lots: {}, consoH: {}}}))], [null, null, null], 'estime : un seul couloir ou taux inconnu = null');
meme(X.estime(F({reste: R2(0, 0)}), E()), 0, 'estime : 0 et 0 = 0 kg');

/* ---------- manque ---------- */
const m = (f, e, c) => X.manque(F(f), e || E(), c || CTX());
const uneSeule = t => typeof t === 'string' && t.length > 5 && t.length < 160;
const refuse = (nom, f, e, c, motif) => { const t = m(f, e, c); ok(uneSeule(t) && (!motif || motif.test(t)), `manque : ${nom} → « ${t} »`); return t; };
meme(m({reste: R2(2, 1)}), '', 'manque : vaches 2 h / 1 h, rien à redire');
meme(m({jete: J(null, 1), etat: 'paille'}), '', 'manque : jeté seul avec son pourquoi, rien à redire');
meme(m({lots: {GEN_HANGAR: {bon: 1, jete: null, etat: '', kg: ''}}}), '', 'manque : génisses seules, rien à redire');
refuse('rien de rempli', {});
refuse('un seul couloir', {reste: R2(2, null)}, null, null, /nord|sud|couloir/i);
refuse('plus de 48 h', {reste: R2(49, 1)});
refuse('plus de 100 godets', {jete: J(101, null), etat: 'paille'});
refuse('plus de 100 m³', {jete: J(101, null, 'm3'), etat: 'paille'});
refuse('plus de 50 000 kg', {jete: J(50001, null, 'kg'), etat: 'paille'});
refuse('poids au-dessus de 50 000 kg', {reste: R2(1, 1), poids: '50001'});
meme([m({reste: R2(48, 48), poids: '50000'}), m({jete: J(100, null), etat: 'chauffe'})], ['', ''], 'manque : les limites elles-mêmes passent');
refuse('jeté sans pourquoi', {jete: J(1, null)}, null, null, /pourquoi|chauffe|paille/i);
refuse('lundi sans les deux restes', {lundi: true, jete: J(1, 1), etat: 'paille'}, E({lundi: true}), null, /reste|nord|sud|lundi/i);
refuse('un lot jeté sans dire ce qui reste', {lots: {PREPA: {bon: null, jete: 1, etat: 'paille', kg: ''}}});
refuse('poids illisible', {reste: R2(1, 1), poids: 'abc'}, null, null, /poids/i);
refuse('ni poids ni taux', {reste: R2(1, 1)}, E({taux: null, jour: {lots: {}, consoH: {}}}), null, /poids/i);
meme(m({reste: R2(1, 1), poids: '600'}, E({taux: null, jour: {lots: {}, consoH: {}}})), '', 'manque : sans taux mais le poids écrit, ça passe');
const sansLot = E({jour: {lots: {}, consoH: {VL_BREHAND: 500}}});
refuse('lot sans consommation : ses kg', {lots: {PREPA: {bon: 1, jete: null, etat: '', kg: ''}}}, sansLot, null, /kg|kilo|poids/i);
meme(m({lots: {PREPA: {bon: 1, jete: null, etat: '', kg: '50'}}}, sansLot), '', 'manque : lot sans consommation mais ses kg écrits, ça passe');
refuse('heure pas encore passée', {reste: R2(1, 1), heure: '23:00'}, null, null, /heure|passée/i);
refuse('date passée, pas Kevin', {reste: R2(1, 1), date: '2026-12-31', heure: '06:00'}, null, CTX('salarie'), /Kevin|date/i);
meme(m({reste: R2(1, 1), date: '2026-12-31', heure: '06:00'}, null, CTX('kevin', 'Kevin')), '', 'manque : date passée, Kevin peut');
ok(m({reste: R2(2, null), jete: J(1, null)}) === m({reste: R2(2, null)}), 'manque : une seule phrase à la fois, dans l\'ordre (le couloir avant le pourquoi)');

/* ---------- actions : vaches, encore bon ---------- */
let f = F({reste: R2(2, 1)}), l = actions(f);
meme(l.map(x => x.action), ['refus.enregistrer', 'auge.evenement', 'auge.evenement'], '2 h / 1 h : un refus et deux évènements « reste »');
let r = un(l, 'refus.enregistrer');
meme([r.id, r.lot, r.resteMin, r.chauffe, r.paille, r.mangeable, r.kgRestant], [f.id + '-r', 'VL_BREHAND', 90, 'non', 'non', 'oui', 750], 'le refus : VL, 90 minutes, bon');
ok(['nomLot', 'heure', 'consoKgH', 'fin', 'gratte', 'cas', 'consigne', 'impose', 'message', 'pasAvant', 'typeChauffeur', 'photos', 'raisons'].every(k => k in r), 'le refus a les champs que `voirConsigne` envoyait');
const d = R.deciderLot({resteMin: 90, kg: null, consoH: 500, chauffe: 'non', paille: 'non', mangeable: 'oui', lotCode: 'VL_BREHAND', maintenant: new G.Date(), nomLot: 'Vaches laitières'}, R.reglagesDe(CTX()), {lots: {}});
meme([r.consigne, r.fin, r.cas], [d.consigneNotee, d.fin, d.cas], 'consigne, fin et cas viennent de deciderLot, sans réécriture');
let ev = de(l, 'auge.evenement');
meme(ev.map(x => [x.donnees.id, x.donnees.type, x.donnees.couloir, x.donnees.valeur, x.donnees.unite, x.donnees.kgConfirme]),
  [[f.id + '-rn', 'reste', 'nord', 2, 'heure', 500], [f.id + '-rs', 'reste', 'sud', 1, 'heure', 250]], 'reste : un évènement par couloir, sa part des kilos (500 et 250)');
ok(ev.every(x => x.donnees.motif !== 'lundi'), 'un jour ordinaire : pas de motif « lundi »');
ok(l.every(x => /^\d\d:\d\d$/.test(x.donnees.heure) && x.donnees._id), 'l\'heure et un numéro d\'envoi fixe partent dans chaque action');
meme(actions(f), l, 'deux fois « actions » : les mêmes numéros, les mêmes données');
meme(actions(F({id: f.id, reste: R2(2, 1), heure: '06:10'})).map(x => x.donnees.heure), ['06:10', '06:10', '06:10'], 'l\'heure changée part dans toutes les actions');
ev = de(actions(F({reste: R2(2, 1), motifLundi: true})), 'auge.evenement');
ok(ev.length === 2 && ev.every(x => x.donnees.motif === 'lundi'), 'reste du lundi demandé après coup : motif « lundi »');
meme(de(actions(F({reste: R2(2, 1), motifLundi: true})), 'refus.enregistrer'), [], 'répondre au lundi oublié : aucun refus du jour (rien au chauffeur)');
l = actions(F({reste: R2(2, 1), poids: '1000'})); r = un(l, 'refus.enregistrer');
meme([r.resteMin, r.kgRestant, de(l, 'auge.evenement').reduce((s, x) => s + x.donnees.kgConfirme, 0)], [120, 1000, 1000], 'poids corrigé 1 000 kg à 500 kg/h : 120 minutes, et les parts font 1 000');
l = actions(F({reste: R2(0, 0)}));
meme([un(l, 'refus.enregistrer').resteMin, de(l, 'auge.evenement').map(x => x.donnees.kgConfirme)], [0, [0, 0]], '0 et 0 : « vide » part (0 minute, 0 kg)');
ok(m({}) === m({poids: '500'}) || m({poids: '500'}) !== '', `manque : un poids tout seul ne s'enregistre pas (« ${m({poids: '500'})} »)`);
meme(actions(F({reste: R2(2, null)})), [], 'un reste d\'un seul couloir ne part pas');

/* ---------- jeté ---------- */
meme(actions(F({jete: J(null, 2, 'heure'), etat: 'chauffe'})).map(x => [x.action, x.donnees.type, x.donnees.couloir]), [['auge.evenement', 'jete', 'sud']], 'jeté seul (rien dit du reste) : un seul « jeté », aucun refus inventé');
f = F({reste: R2(0, 0), jete: J(null, 2, 'heure'), etat: 'chauffe'}); l = actions(f);
meme(l.map(x => [x.action, x.donnees.type || x.donnees.lot]), [['refus.enregistrer', 'VL_BREHAND'], ['auge.evenement', 'reste'], ['auge.evenement', 'reste'], ['auge.evenement', 'jete']], 'tout jeté : un refus, les deux restes à 0, un seul « jeté »');
r = un(l, 'refus.enregistrer');
/* 2 h jetées au sud = 2 × 500 ÷ 2 = 500 kg (heure d'un couloir = la moitié du troupeau, calcul d'auge_jete) → Jh = 1 h de troupeau */
meme([r.resteMin, r.kgRestant, r.chauffe, r.paille, r.mangeable], [60, 500, 'oui', 'non', 'non'], 'tout jeté parce que ça chauffe : les heures jetées (1 h de troupeau), chauffe oui, pas mangeable');
ev = de(l, 'auge.evenement', 'jete')[0].donnees;
meme([ev.id, ev.couloir, ev.valeur, ev.unite, ev.motif], [f.id + '-js', 'sud', 2, 'heure', 'chauffe'], 'l\'évènement « jeté » du sud, motif chauffe');
meme(un(actions(F({jete: J(1, null), etat: 'paille'})), 'auge.evenement').motif, 'refuse', 'trop de paille : motif « refuse »');
l = actions(F({reste: R2(0, 0), jete: J(1, 2), etat: 'paille'})); r = un(l, 'refus.enregistrer');
meme([r.resteMin, r.kgRestant, r.paille, r.chauffe, de(l, 'auge.evenement', 'jete').map(x => x.donnees.couloir)], [72, 600, 'oui', 'non', ['nord', 'sud']], '3 godets de 200 kg : 600 kg = 72 minutes, paille');
l = actions(F({reste: R2(0, 0), jete: J(1, null), etat: 'paille'}), E({conversions: []})); r = un(l, 'refus.enregistrer');
meme([r.resteMin, r.chauffe, r.paille], [0, 'non', 'non'], 'godet sans poids connu : 0 minute, sans fausser chauffe ni paille');
ev = de(l, 'auge.evenement', 'jete')[0].donnees;
meme([ev.valeur, ev.unite, 'kg' in ev, 'kgConfirme' in ev], [1, 'godet', false, false], 'godet sans poids : la quantité part, aucun kilo écrit (jamais « 0 kg »)');
ok(r.kgRestant !== 0 || r.mangeable === 'non', `godet sans poids : le refus ne dit pas « auge vide et bonne » (kgRestant ${r.kgRestant}, mangeable ${r.mangeable})`);
l = actions(F({reste: R2(2, 1), jete: J(1, 1), etat: 'chauffe'})); r = un(l, 'refus.enregistrer');
meme([r.resteMin, r.chauffe, r.paille, r.mangeable, l.length], [90, 'non', 'non', 'oui', 5], 'bon et jeté : le reste = le bon, le refus reste « bon » ; 5 envois');
r = un(actions(F({reste: R2(0, 0), jete: J(1, 1), etat: 'chauffe'})), 'refus.enregistrer');
meme([r.resteMin, r.chauffe, r.mangeable], [48, 'oui', 'non'], 'bon à 0 h et 2 godets jetés : tout jeté (48 minutes), chauffe');

/* ---------- lundi ---------- */
HEURE = '2027-01-04T07:00:00';
const EL = E({lundi: true});
f = F({lundi: true, reste: R2(2, 1), jete: J(null, 1), etat: 'paille'}); l = actions(f, EL);
meme([de(l, 'auge.nettoyage').length, de(l, 'auge.evenement').length, de(l, 'refus.enregistrer').length], [1, 0, 1], 'lundi : un seul nettoyage, un refus, aucun évènement à côté');
r = un(l, 'auge.nettoyage');
meme([r.id, r.resteH, r.jete, r.resteConfirmeKg, r.heure], [f.id + '-n', R2(2, 1), {nord: {valeur: 0, unite: 'godet'}, sud: {valeur: 1, unite: 'godet'}}, 750, '07:00'], 'le nettoyage : restes, jeté vide = 0, poids et heure');
l = actions(F({lundi: true, reste: R2(1, 1)}), EL);
meme([un(l, 'auge.nettoyage').jete.nord.valeur, un(l, 'auge.nettoyage').jete.sud.valeur], [0, 0], 'lundi sans rien jeter : 0 et 0');
HEURE = '2027-01-01T09:00:00';

/* ---------- autres lots ---------- */
f = F({lots: {GEN_HANGAR: {bon: 2, jete: null, etat: '', kg: ''}}}); l = actions(f);
r = un(l, 'refus.enregistrer');
meme([l.length, r.id, r.lot, r.resteMin, r.mangeable], [1, f.id + '-l-GEN_HANGAR', 'GEN_HANGAR', 120, 'oui'], 'génisses seules : un refus du lot, 2 h');
r = un(actions(F({lots: {PREPA: {bon: 2, jete: 1, etat: 'paille', kg: ''}}})), 'refus.enregistrer');
ok(r.resteMin === 120 && r.mangeable === 'non' && /· jeté : 1\s?h$/.test(r.consigne), `lot bon et jeté : sur le bon, pas mangeable, consigne finie par « jeté : 1 h » (« ${r.consigne} »)`);
r = un(actions(F({lots: {PREPA: {bon: 0, jete: 2, etat: 'chauffe', kg: ''}}})), 'refus.enregistrer');
meme([r.resteMin, r.chauffe, r.paille], [120, 'oui', 'non'], 'lot tout jeté : les heures jetées et sa raison');
l = actions(F({reste: R2(1, 1), lots: {GEN_HANGAR: {bon: 1, jete: null, etat: '', kg: ''}}}));
ok(de(l, 'refus.enregistrer').length === 2 && new Set(l.map(x => x.donnees._id)).size === l.length, 'vaches et génisses : deux refus, des numéros tous différents');

/* ---------- photos ---------- */
const img = i => ({base64: 'aW52' + i, type: 'image/jpeg', prise_a: '2027-01-01 08:5' + i, repere: 'Repère ' + i, galerie: i === 3});
const photos = {'1': img(1), '3': img(3)};
f = F({reste: R2(2, 1), photos}); l = actions(f);
r = un(l, 'refus.auge6h');
meme([r.id, r.reste, r.chauffe], [f.id + '-a', 'peu', 'non'], 'photos et reste : l\'auge 6 h part, « un peu » pour 1,5 h');
ok('consigne' in r && r.heure === '09:00', 'l\'auge 6 h porte la consigne et l\'heure');
const ph = de(l, 'refus.auge_photo').map(x => x.donnees);
meme(ph.map(p => [p._id, p.id, String(p.cote), p.repere, p.galerie, p.photo.base64]), [[f.id + '-a-p1', f.id + '-a', '1', 'Repère 1', false, 'aW521'], [f.id + '-a-p3', f.id + '-a', '3', 'Repère 3', true, 'aW523']], 'une action par photo, numéro fixe');
ok(l.findIndex(x => x.action === 'refus.auge6h') < l.findIndex(x => x.action === 'refus.auge_photo'), 'l\'auge 6 h part avant ses photos');
meme([[0.25, 0.25], [0.5, 0.5], [2, 2], [4, 4]].map(([a, b]) => un(actions(F({reste: R2(a, b), photos})), 'refus.auge6h').reste), ['vide', 'peu', 'beaucoup', 'plus'], 'auge 6 h : moins de 0,5 h vide, moins de 2 h un peu, moins de 4 h beaucoup, sinon plus');
meme([de(actions(F({photos, jete: J(1, null), etat: 'paille'})), 'refus.auge6h').length, de(actions(F({reste: R2(1, 1), photos}), E(), CTX('salarie', 'Zoé', {voit: x => x !== 'auge'})), 'refus.auge6h').length, de(actions(F({reste: R2(1, 1)})), 'refus.auge6h').length], [0, 0, 0], 'pas d\'auge 6 h sans reste, sans droit « auge », ou sans photo');

/* ---------- date passée, correction ---------- */
l = actions(F({reste: R2(2, 1), jete: J(1, null), etat: 'paille', date: '2026-12-31', heure: '06:15', photos, lots: {PREPA: {bon: 1, jete: null, etat: '', kg: ''}}}), E(), CTX('kevin', 'Kevin'));
ok(l.length === 3 && l.every(x => /^auge\./.test(x.action) && x.donnees.date === '2026-12-31' && x.donnees.heure === '06:15'), `date passée : seulement l'auge, avec date et heure (${l.map(x => x.action)})`);
f = F({reste: R2(2, 1), corrige: {auge: ['QANCIEN-rn', 'QANCIEN-rs']}}); l = actions(f);
meme(l.slice(0, 2).map(x => [x.action, x.donnees.id, x.donnees._id]), [['auge.annuler', 'QANCIEN-rn', 'an-QANCIEN-rn'], ['auge.annuler', 'QANCIEN-rs', 'an-QANCIEN-rs']], 'corriger : on annule d\'abord les anciens évènements');
ok(l.length === 5 && de(l, 'auge.annuler').length === 2, 'puis la nouvelle saisie');

/* ---------- envoyer ---------- */
(async () => {
  const appels = [], messages = [];
  const c = CTX('salarie', 'Zoé', {api: async (action, donnees) => { appels.push({action, donnees}); return {ok: true, enAttente: true, _id: donnees._id}; }, messages: {envoyer: async x => { messages.push(x); return {ok: true, enAttente: true}; }},
    saisiesGardees: async () => appels.map(x => ({_id: x.donnees._id, action: x.action, refus: ''})), enAttente: () => appels.length, enLigne: () => false, bandeau() {}});
  const f = F({reste: R2(2, 1), heure: '06:10', photos}), att = actions(f, E(), c);
  const [a, b] = await Promise.all([X.envoyer(f, E(), c), X.envoyer(f, E(), c)]);
  const saisies = appels.filter(x => x.action !== 'messages.envoyer');
  meme(saisies.map(x => [x.action, x.donnees._id]), att.map(x => [x.action, x.donnees._id]), 'envoyer : dans l\'ordre de « actions », et deux touchers = un envoi');
  ok(saisies.every(x => x.donnees._file === true && x.donnees._ecriture === true && x.donnees._cree > 0), 'chaque saisie passe par la file, avec l\'heure du geste');
  ok(a && typeof a.consigne !== 'undefined' && typeof a.fin !== 'undefined' && typeof a.attente !== 'undefined' && a.attente, `envoyer rend {consigne, fin, attente} (${JSON.stringify(a)})`);
  ok(messages.length <= 1, `au plus un message au chauffeur (${messages.length})`);
  console.log(`refus_envoi_test : ${n} OK, ${ko} échec(s)`); process.exit(ko ? 1 : 0);
})().catch(e => { console.log('ECHEC arrêté : ' + e.stack); process.exit(1); });
