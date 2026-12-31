/* Prépa vêlage : réglage « melangeuse.prepa_mode » (arret | maguelo | vl ; absent ou vide = arret). Données INVENTÉES.
   Vérifie : arrêtée = aucune part prise sur la mélangeuse des vaches, même si la feuille compte des vaches en prépa, si un nombre est
   réglé ou s'il est tapé sur un téléphone ; plan des vaches = celui d'une feuille sans prépa ; « vl » = part prise comme avant ;
   l'écran le dit en une ligne ; ancien serveur (sans « mode ») : écran inchangé. Usage : node tests/prepa_mode_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), F = require('./faux_google');
let n = 0; const vrai = (c, m) => { assert.ok(c, m); n++; }, egal = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const T0 = new Date('2026-12-22T07:00:00').getTime(), KEV = 'CLEKEVIN000000000001';   // mardi
function serveur(vachesPrepa, reglages) {
  const g = F.creer(), V = vm.runInContext('Date', g.G);
  const D = function (...a) { return a.length ? new V(...a) : new V(T0); }; D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  g.charger(['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs']);
  g.props.API_CLES = JSON.stringify({[KEV]: {prenom: 'Kevin', role: 'kevin', actif: true}}); g.personnes([{prenom: 'Kevin', role: 'kevin'}]);
  Object.entries(Object.assign({'acces.semaine_test': 'non'}, reglages)).forEach(([k, v]) => g.executer(`ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ${JSON.stringify(k)}, ${JSON.stringify(v)}, "", "test")`));
  const ss = g.G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
  const o = require('./alim_feuille_fictive')(); o.Prepa = [['RATION PREPA-VELAGE'], ['Jours couverts', 2], ['Total vaches', vachesPrepa]];
  Object.keys(o).forEach(k => { const sh = ss.insertSheet(k); o[k].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
  g.envoi = (a, d) => { const r = g.appel(KEV, a, d); assert.ok(r.ok, a + ' : ' + JSON.stringify(r).slice(0, 200)); return JSON.parse(JSON.stringify(r)); };
  return g;
}
const vl = p => p.tournees.filter(t => /^VL/.test(t.id)), sansPrepa = p => { const q = JSON.parse(JSON.stringify(p)); delete q.vl.prepa; delete q.vl.avant.prepaVaches; delete q.vl.params; return q; };
const temoin = serveur(0, {'melangeuse.prepa_mode': 'vl'}).envoi('melangeuse.plan', {});   // aucune vache en prépa nulle part
/* 1. arrêtée : absent, vide, mot inconnu, « maguelo » ; même avec un nombre réglé */
[[{}, 'arret'], [{'melangeuse.prepa_mode': ''}, 'arret'], [{'melangeuse.prepa_mode': 'xyz'}, 'arret'], [{'melangeuse.prepa_mode': 'arret'}, 'arret'], [{'melangeuse.prepa_mode': 'maguelo'}, 'maguelo'],
  [{'melangeuse.prepa_vaches': '0'}, 'arret'], [{'melangeuse.prepa_vaches': '12'}, 'arret']].forEach(([r, mode]) => {
  const g = serveur(16, r), p = g.envoi('melangeuse.plan', {}), nom = JSON.stringify(r);
  egal([p.vl.prepa.mode, p.vl.prepa.kg, p.vl.prepa.vaches, p.vl.prepaJour], [mode, 0, 0, 0], nom + ' : aucune part prépa');
  vrai(vl(p).length > 0 && vl(p).every(t => !t.autreLot && t.lots.join() === 'VL_BREHAND' && !/prépa/i.test(t.etapesFin.join())), nom + ' : aucune ligne prépa dans les mélangeuses des vaches');
  vrai(p.vl.semaine.every(j => j.prepaKg === 0), nom + ' : aucune part dans la semaine');
  egal(sansPrepa(p), sansPrepa(temoin), nom + ' : même plan que sans vache en prépa');
});
/* 2. un téléphone resté en 0.6.4 envoie encore un nombre de vaches en prépa : il ne compte pas */
{
  const g = serveur(16, {}), page = {_ecriture: true, vaches: 100, margePct: 3, heures: 24, nb: 1, mel1: '09:30'};
  const a = g.envoi('melangeuse.vljour', {...page, prepaVaches: 16}), b = serveur(0, {}).envoi('melangeuse.vljour', {...page, prepaVaches: 0});
  egal([a.vl.prepa.kg, a.vl.prepaJour, vl(a)[0].autreLot], [0, 0, null], 'nombre tapé sur un ancien téléphone : pas de part'); egal(sansPrepa(a), sansPrepa(b), 'et même plan que 0');
}
/* 3. « vl » (majuscules et espaces acceptés) : part prise comme avant, sans champ « mode » */
['vl', ' VL '].forEach(m => { const p = serveur(16, {'melangeuse.prepa_mode': m}).envoi('melangeuse.plan', {});
  vrai(p.vl.prepa.vaches === 16 && p.vl.prepaJour > 0 && p.vl.prepaJour === p.vl.prepa.kg && vl(p)[0].autreLot.kg === p.vl.prepa.kg && !('mode' in p.vl.prepa), `« ${m} » : part prise sur la 1re mélangeuse`); });
/* 4. téléphone */
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'modules', 'melangeuse.js'), 'utf8'), l = /^const prepaArretTxt = .*$/m.exec(src);
  vrai(l, 'texte de l\'écran trouvé'); const txt = vm.runInContext('(' + l[0].replace('const prepaArretTxt =', '').replace(/;\s*$/, '') + ')', vm.createContext({}));
  egal([txt(undefined), txt({vaches: 16}), /^Prépa arrêtée/.test(txt({mode: 'arret'})), /Maguelo/.test(txt({mode: 'maguelo'}))], ['', '', true, true], 'une ligne, seulement si le serveur donne « mode »');
}
console.log('prepa_mode_gs_test : ' + n + ' OK');
