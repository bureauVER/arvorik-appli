/* v0.6.8 – AUGE 6 H + PRÉPA DU BOX 3 + COMMANDE DE KEVIN, le même matin (vrais Api, Refus, Melangeuse, Commande, Prepa, Journee.gs ; faux Google ; horloge figée).
   Règles vérifiées : jamais plus de 10 000 kg ; la part du box 3 n'est jamais rognée par l'auge sans que ce soit dit ; ce que Kevin a commandé ne bouge pas tout seul.
   Refonte lot 1 : la prépa vient de la recette (20 / 4 / 1,5 par vache et par jour, INVENTÉE, écrite dans « Ration_reference ») et le box 3 est en mode « vl »
   dans « Lots_modes » : 14 vaches, 2 jours = 560 kg de ration, 110 de paille (112, arrondi à 5 kg), 42 de ZeoBooster.
   Données INVENTÉES. Usage : node tests/lot3_gs_test.js      TABLEAU=1 : montre les kilos      ARVORIK_RATION_REF=<fichier HORS dépôt> : la vraie ration en plus */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), fs = require('fs'), path = require('path'), F = require('./faux_google'), fic = require('./alim_feuille_fictive');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', P = 'CLEPAUL0000000000001', VD = Date, JOUR = '2026-12-22', p2 = n => String(n).padStart(2, '0');   // mardi
let T0 = 0, nid = 0;
const a = (h, j = 0) => { T0 = new VD(JOUR + 'T' + h + ':00').getTime() + j * 864e5; }, iso = () => { const d = new VD(T0); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const INV = [['A601', 'Foin inventé', 86, 1.5], ['A602', 'Orge inventée', 87, 1], ['A603', 'Minéral inventé', 96, 0.9], ['A604', 'Herbe inventée', 25, 4], ['A605', 'Soja inventé', 89, 3], ['A606', 'Maïs du haut', 34, 6], ['A607', 'Maïs du bas', 38, 5]];
/* une ferme à 5 h 50 ; hier, une mélangeuse distribuée à 9 h 30 (hier = part de la ration de base) */
function ferme({vaches = 150, ration = INV, hier = 1.1} = {}) {
  a('05:50'); const g = F.creer({colonnes: 26}), V = vm.runInContext('Date', g.G), D = function (...z) { return z.length ? new V(...z) : new V(T0); };
  D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  g.charger(['Api', 'Refus', 'Moteur', 'Aliments', 'RationRef', 'Melangeuse', 'Commande', 'Effectifs', 'Prepa', 'Journee'].map(x => 'apps-script/' + x + '.gs').filter(f => fs.existsSync(path.join(F.RACINE, f))));
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'chauffeur', actif: true}, [P]: {prenom: 'Paul', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}, {prenom: 'Paul', role: 'salarie'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces"); ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "melangeuse.vl_heures_1", "09:30,11:00", "", "melangeuse")');   // 2 heures au lieu de 3 : même calcul, test plus rapide
  const ss = g.G.SpreadsheetApp.create('Feuille de test'), f = fic(), ligne = o => { const r = new Array(11).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; }; g.props.MEL_SHEET_ID = ss.getId();
  f.Ration_100 = [['Ration de base'], ['Aliment']].concat(ration.map(x => ligne({0: x[1], 1: x[2] / 100, 6: x[3], 7: x[3] * 100 / x[2], 10: x[0]})), [['TOTAL']]); f['Réglage vache'][0][1] = vaches; f.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 16]];
  Object.keys(f).forEach(n => { const sh = ss.insertSheet(n); f[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? (/^1899/.test(v.__d) ? String(v.__d).slice(11, 16) : new D(v.__d)) : v))); });
  g.dire = (cle, action, d = {}) => { const r = g.appel(cle, action, {_ecriture: true, _id: 'e' + (++nid), _cree: T0, _envoi: T0, ...d}); if (!r.ok) throw new Error(action + ' : ' + r.erreur); return r; };
  g.plan = (c = L) => g.appel(c, 'melangeuse.plan'); g.base100 = ration.reduce((s, x) => s + x[3] * 100 / x[2], 0);
  const onglet = (nom, ent, lignes) => { const sh = g.executer('ongletApi_')(nom, ent); lignes.forEach(l => sh.appendRow(l)); };
  onglet('Ration_reference', ['version', 'saisi_le', 'du', 'code_lot', 'ordre', 'code', 'aliment', 'type_valeur', 'valeur', 'max_brut_kg', 'compense_par', 'ou', 'role', 'motif', 'auteur'],
    [['A908', 'Ration VL (inventée)', 20, 'ration_vl'], ['A909', 'Paille inventée', 4, 'paille'], ['A910', 'Zeo inventé', 1.5, 'zeo']].map(([code, nom, kg, role], i) => [1, new D(), '2026-12-01', 'PREPA', i + 1, code, nom, 'kg_brut_vache', kg, '', '', 'melangeuse', role, 'test', 'Kevin']));
  onglet('Lots_modes', ['id', 'saisi_le', 'box', 'mode', 'du', 'motif', 'auteur'], [['MODE000001', new D(), 'box3', 'vl', '2026-12-01', 'test', 'Kevin'], ['MODE000002', new D(), 'box2', 'maguelo', '2026-12-01', 'test', 'Kevin']]);
  a('09:30', -1); g.fin('HIER', [{code: ration[0][0], aliment: ration[0][1], kg: Math.min(9900, Math.round(g.base100 * vaches * hier)), ms: ration[0][2]}], vaches); a('05:50');
  g.dire(K, 'melangeuse.chauffeur', {prenom: 'Léa'}); return g;
}
const ajoutFin = g => { g.fin = (id, lignes, vaches, o = {}) => { const h = p2(new VD(T0).getHours()) + ':' + p2(new VD(T0).getMinutes()); return g.dire(L, 'melangeuse.fin', {id, tournee: 'VL', date: iso(), debut: h, finChargement: h, fin: h, debutDistribution: h, repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: vaches}, lignes: lignes.map(l => ({code: l.code, aliment: l.aliment, net: l.kg, ms: l.ms})), ...o}); }; return g; };
{ const c = F.creer; F.creer = o => ajoutFin(c(o)); }
const auge = (g, reste, chauffe = 'non', h = '06:05') => { a(h); g.dire(P, 'refus.auge6h', {id: 'AUGE' + h.replace(':', '') + reste, reste, chauffe, heure: h, consigne: ''}); a('06:30'); };
const box = (g, n) => g.dire(K, 'prepa.box', {box: '3', vaches: n});
const vl = p => p.tournees.filter(t => /^VL/.test(t.id) && !t.faitAilleurs), somme = t => Math.round(t.lignes.reduce((s, l) => s + l.cible, 0) * 10) / 10, part = p => vl(p).reduce((s, t) => s + (t.autreLot ? t.autreLot.kg : 0), 0);
/* comme l'écran de Kevin (modules/commande.js, prepaDuJour) : la part qu'il faut aujourd'hui, jamais plus que la mélangeuse */
const du = v => v.commande ? (v.prepa.prochaine === v.date && !v.prepa.donneeAujourdhui ? v.prepa.kg : 0) : v.prepaJour;
const commander = (g, total, id = 'CMDLOT3001') => { const v = g.plan(K).vl, t = v.base.reduce((s, b) => s + b.kgBrut, 0), l = v.base.map(b => ({cle: b.cle, code: b.code, aliment: b.aliment, kg: Math.round(b.kgBrut * total / t * 10) / 10, ms: b.ms}));
  l[l.length - 1].kg = Math.round((l[l.length - 1].kg + total - l.reduce((s, x) => s + x.kg, 0)) * 10) / 10; g.dire(K, 'melangeuse.commander', {id, date: iso(), depart: {type: 'total', kg: total}, lignes: l, total, prepaKg: Math.max(0, Math.min(Math.round(du(v)), total))}); return l; };
const TAB = []; const noter = (quand, p) => { const v = p.vl; TAB.push([quand, v.stock.kg, vl(p).map(somme).join(' + '), part(p), Math.round(vl(p).reduce((s, t) => s + somme(t), 0) - part(p)), part(p) ? v.prepa.paille : 0, part(p) ? v.prepa.zeo : 0]); };

/* ---------- 1. le matin complet : prépa jour 1, puis l'auge « beaucoup », puis la commande de Kevin ---------- */
function matin(o, nom) {
  TAB.length = 0; const g = ferme(o); box(g, 14); const p0 = g.plan(); noter('Avant l\'auge', p0); const due = p0.vl.prepa.kg;
  ok(due === 560 && part(p0) === due, `${nom} : prépa jour 1, ${due} kg gardés pour 14 vaches`);
  auge(g, 'beaucoup'); const p1 = g.plan(); noter('Auge « beaucoup »', p1);
  ok(p1.vl.stock.estime && p1.vl.stock.kg > 0 && /estimé/.test(p1.vl.stock.source), `${nom} : l'auge compte, marquée « estimé » (${p1.vl.stock.kg} kg)`);
  ok(part(p1) === due && p1.vl.prepa.paille === 110 && p1.vl.prepa.zeo === 42, `${nom} : l'auge ne rogne pas la part du box 3 (${part(p1)} kg, 110 de paille, 42 de ZeoBooster)`);
  const reste = p => Math.round(vl(p).reduce((s, t) => s + somme(t), 0) - part(p)), sans = ferme(o); box(sans, 0); auge(sans, 'beaucoup'); const r1 = reste(p1), r0 = reste(sans.plan());
  ok(r1 >= r0 - 2 && (vl(p1).length > 1 || r1 <= r0 + 2), `${nom} : la prépa n'enlève rien aux vaches (${r1} kg avec, ${r0} sans)`);   // 2 mélangeuses : la semaine peut avancer des kilos, jamais en enlever
  const l = commander(g, 10000), p2x = g.plan(), t = vl(p2x)[0]; noter('Commande de Kevin, 10 000 kg', p2x);
  ok(vl(p2x).every(x => somme(x) <= 10000) && somme(t) === 10000 && t.commande && l.every(x => t.lignes.find(y => y.cle === x.cle).cible === x.kg), `${nom} : la commande arrive chez le chauffeur au dixième près, 10 000 kg, jamais plus`);
  ok(t.autreLot.kg === due && t.etapesFin.join(' | ') === `Garder ${due} kg pour les box 2 et 3 | Distribuer le reste aux VL | Ajouter 110 kg de paille et 42 kg de ZeoBooster | Mélanger, puis distribuer au box 3`, `${nom} : le chauffeur lit : ${t.etapesFin.join(' | ')}`);
  const kv = g.plan(K).vl; ok(kv.prepaJour === due && kv.commande.prepaKg === due && kv.commande.total === 10000 && kv.melangeuses[0].prepaKg === due && kv.melangeuses[0].total === 10000, `${nom} : mêmes chiffres dans le plan de Kevin`);
  ok(!kv.avertissements.some(x => /Prépa|Box 3/.test(x)), `${nom} : rien à dire sur la prépa`);
  /* l'auge est refaite après la commande : la commande ne bouge pas */
  auge(g, 'plus', 'non', '06:20'); const p3 = g.plan(); ok(somme(vl(p3)[0]) === 10000 && part(p3) === due && p3.vl.stock.kg > p1.vl.stock.kg, `${nom} : auge refaite après la commande (« plus ») : la commande et la part du box 3 ne bougent pas`);
  /* chargée, distribuée : le lendemain, jour 2 */
  a('09:00'); l.forEach((x, i) => g.dire(L, 'melangeuse.pesee', {id: 'AUJ', tournee: t.id, ordre: i + 1, code: x.code, aliment: x.aliment, cible: x.kg, net: x.kg, saisi: x.kg, heure: '09:00', marque: 'lu', sur: l.length})); g.fin('AUJ', l, o.vaches || 150, {tournee: t.id, autreLot: {code: 'PREPA', kg: due}, joursLots: {PREPA: 2}, animauxLots: {VL_BREHAND: o.vaches || 150, PREPA: 14}, commande: 'CMDLOT3001'});
  const F3 = g.feuilles.Consommations_jour.d, i = F3[0].indexOf('code_lot'), kg = F3[0].indexOf('kg_brut_charge'), id = F3[0].indexOf('id_chargement'), S = c => Math.round(F3.slice(1).filter(x => x[i] === c && String(x[id]).startsWith('AUJ')).reduce((s, x) => s + Number(x[kg]), 0));
  ok(Math.abs(S('PREPA') - due) <= 1 && Math.abs(S('VL_BREHAND') - (10000 - due)) <= 1, `${nom} : distribué, ${S('PREPA')} kg au box 3 et ${S('VL_BREHAND')} kg aux vaches`);
  a('05:45', 1); for (const [n, net] of [[1, l[0].kg + 100], [2, l[0].kg]]) { g.dire(K, 'melangeuse.corriger', {apresFin: true, id: 'AUJ', ordre: 1, n, net}); const q = g.plan().vl.prepa; ok(q.derniere === JOUR && q.jour === 2 && !q.aFaire, `${nom} : poids corrigé par Kevin le lendemain (${net} kg) : la prépa reste celle d'hier, jour 2`); }
  a('05:50', 1); const avant = T0; g.dire(P, 'refus.auge6h', {id: 'AUGEDEMAIN', reste: 'beaucoup', chauffe: 'non', heure: '05:50', consigne: ''}); T0 = avant + 6e5; const p4 = g.plan(); noter('Le lendemain, jour 2, auge « beaucoup »', p4);
  ok(part(p4) === 0 && vl(p4).length > 0 && vl(p4).every(x => /^Box 3 : rien à garder, jour 2 sur 2 de la prépa du 22\/12\. Prochaine le 24\/12\.$/.test(x.etapesFin[1])), `${nom} : le lendemain, jour 2 : rien à garder, et c'est dit au chauffeur`);
  if (process.env.TABLEAU) { console.log('| ' + nom + ' | À l\'auge (estimé) | Mélangeuse | Gardé box 3 | Aux vaches | Paille | ZeoBooster |'); TAB.forEach(x => console.log('| ' + x.join(' | ') + ' |')); }
}
matin({}, 'ration inventée');
if (process.env.ARVORIK_RATION_REF) { const R = JSON.parse(fs.readFileSync(process.env.ARVORIK_RATION_REF, 'utf8')); matin({vaches: 202, ration: R.lignes.map(([c, n, ms, kg], i) => ['A6' + (10 + i), n, R.ms_2312[c] || ms, kg])}, 'vraie ration'); } else console.log('SAUTÉ : vraie ration (ARVORIK_RATION_REF, hors dépôt)');

/* ---------- 2. ce qui doit être dit ---------- */
{ const g = ferme(); box(g, 14); auge(g, 'beaucoup'); const due = g.plan().vl.prepa.kg, dit = re => g.plan(K).vl.avertissements.some(x => re.test(x)) && g.plan(L).vl.avertissements.some(x => re.test(x));
  commander(g, 500); let p = g.plan(); ok(part(p) === 500 && dit(new RegExp(`garde 500 kg pour les box 2 et 3, il en faut maintenant ${due} kg. Kevin doit la refaire`)), 'commande plus petite que la part du box 3 : c\'est dit à Kevin et au chauffeur');
  commander(g, 6000, 'CMDLOT3002'); box(g, 20); p = g.plan(); ok(somme(vl(p)[0]) === 6000 && part(p) === due && dit(/Kevin doit la refaire/), 'box 3 recompté (20) après la commande : la commande ne bouge pas, et c\'est dit');
  commander(g, 6000, 'CMDLOT3003'); p = g.plan(); ok(part(p) === p.vl.prepa.kg && part(p) > due && !dit(/Kevin doit la refaire/), `Kevin la refait : la part suit (${part(p)} kg pour 20 vaches), plus rien à dire`); }
{ const g = ferme(); auge(g, 'beaucoup'); const p = g.plan(); ok(part(p) === 0 && p.vl.prepa.manque && vl(p).every(t => t.etapesFin.some(e => /^Box 3 : nombre de vaches pas rempli, 0 kg gardé/.test(e))) && (g.feuilles.Messages || {d: []}).d.filter(l => new VD(l[1]).getDate() === 22 && l.some(x => /Box 3 : nombre de vaches pas rempli/.test(String(x)))).length === 1, 'box 3 pas rempli, auge « beaucoup » : 0 kg gardé, dit au chauffeur, Kevin a un message (un seul ce jour-là)');
  commander(g, 6000); box(g, 14); ok(part(g.plan()) === 0 && g.plan().vl.avertissements.some(x => /n'a pas de part pour elle/.test(x)), 'commande faite avant de compter le box 3 : « pas de part pour elle », dit'); }

/* ---------- 3. balayage : toutes les réponses de l'auge, box 3 vide ou plein, troupeau petit ou grand, avec et sans commande ---------- */
{ let n = 0, lourd = 0, rogne = 0, bouge = 0;
  for (const [vaches, hier] of [[40, 1.2], [100, 0.9], [260, 1]]) for (const nb of [0, 14]) for (const r of ['', 'vide', 'peu', 'beaucoup', 'plus', 'chauffe']) {
    const g = ferme({vaches, hier}); box(g, nb); if (r) auge(g, r === 'chauffe' ? 'beaucoup' : r, r === 'chauffe' ? 'oui' : 'non'); a('06:30');
    for (const c of [0, 4000]) { if (c) commander(g, c); const p = g.plan(); n++; if (vl(p).some(t => somme(t) > 10000)) lourd++; if (Math.abs(part(p) - p.vl.prepa.kg) > 1 || (nb === 0) !== (part(p) === 0)) rogne++; if (c && somme(vl(p)[0]) !== c) bouge++; }
  }
  ok(n === 72 && lourd === 0, `${n} matins : ${lourd} mélangeuse au-dessus de 10 000 kg`); ok(rogne === 0, `${n} matins : ${rogne} part du box 3 rognée (à 1 kg près)`); ok(bouge === 0, `${n / 2} commandes : ${bouge} changée par l'auge`); }

/* ---------- 4. « Ma journée » : « Auge 6 h », cochée seule quand elle est faite ---------- */
{ const g = ferme(); a('06:00'); const T = c => { const r = g.appel(c, 'journee.jour', {}); if (!r.ok) throw new Error(r.erreur); return JSON.stringify(r); };
  ok(/"titre":"Auge 6 h"/.test(T(P)) && /"titre":"Auge 6 h"/.test(T(K)), '« Auge 6 h » est dans « Ma journée » (salarié et Kevin)'); }
console.log(`lot3_gs_test : ${nOk} OK, ${nKo} échec(s)`); process.exit(nKo ? 1 : 0);
