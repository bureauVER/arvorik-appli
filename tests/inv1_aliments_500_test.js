/* 500 journées fabriquées : node tests/inv1_aliments_500_test.js
   Chaque journée est VÉCUE minute par minute dans un silo imaginaire (rien du calcul de l'appli n'est repris ici), puis comparée à ce que
   le vrai Stocks.gs affiche juste après le comptage, le soir et le lendemain. Mélangeuses et camion avant ou après, heures connues ou pas. Données inventées. */
'use strict';
const assert = require('assert'), F = require('./faux_google');
let x = 20261226; const al = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }, ri = (a, b) => a + Math.floor(al() * (b - a + 1)), un = l => l[ri(0, l.length - 1)];
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const L = 'LEATESTANCIENLIEN01', J0 = '2026-03-02', J = '2026-03-04', J1 = '2026-03-05', T = (j, m) => +new Date(j + 'T' + hm(m) + ':30');
const B = {avant: 0, entre: 0, apres: 0, sansHeure: 0, reponses: 0, normal: 0, manque: 0}; let ecarts = 0, faux = 0, manques = 0;
for (let k = 0; k < 500; k++) {
  const g = F.creer(); g.charger(['apps-script/Api.gs', 'apps-script/Stocks.gs']); g.G.HORLOGE = {t: T(J0, 420)};
  g.executer('Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(HORLOGE.t); } static now() { return HORLOGE.t; } };');
  g.props.API_CLES = JSON.stringify({[L]: {prenom: 'Léa', role: 'chauffeur', actif: true}}); g.personnes([{prenom: 'Léa', role: 'chauffeur'}]);
  g.executer('ongletApi_("Consommations_jour", ["date", "code_ferme", "kg_brut_charge", "id_chargement", "date_maj"]); ongletApi_("Chargements", ["date", "heure", "type", "id_chargement", "code_ferme", "fin_chargement"])');
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  const fichier = []; g.G.stocksLivraisons_ = () => ({fichier: null, lignes: fichier.map(l => ({...l})), erreur: ''});
  let n = 0; const env = (a, d) => { const r = g.appel(L, a, {_ecriture: true, _id: 'e' + (++n), _cree: g.G.HORLOGE.t, _envoi: g.G.HORLOGE.t, ...d}); assert(r.ok, r.erreur); return r; };
  /* A135 : kaolin, sans capacité connue */
  const compter = (kg, avant) => env('stocks.inventaire', {inventaire: 'i', lignes: [{id: 'kaolin', valeur: kg, unite: 'kg', avant}]}), voir = r => (r || g.appel(L, 'stocks.etat', {})).silos.find(s => s.id === 'kaolin').stockCalcule;
  let silo = ri(3000, 9000); compter(silo, {});   // comptage d'avant, deux jours plus tôt
  /* la journée : 0 à 2 mélangeuses, 0 ou 1 camion ; heure connue, ou notés sans heure avant le comptage */
  const c = ri(330, 1230), ev = [];
  for (let i = ri(0, 2); i > 0; i--) ev.push({t: 'mel', m: ri(300, 1290), kg: ri(50, 700), heure: al() < .7});
  if (al() < .5) ev.push({t: 'cam', m: ri(300, 1290), kg: ri(1000, 6000), heure: al() < .6});
  /* sans heure : tout le même côté du comptage, comme la réponse « oui » ou « non » le dit ; noté dès le matin */
  const cote = {mel: al() < .5, cam: al() < .5}; ev.forEach(e => { if (!e.heure) e.m = cote[e.t] ? ri(290, c - 1) : ri(c + 1, 1300); e.note = e.heure ? e.m : 280; if (e.m === c) e.m++, e.note = e.heure ? e.m : 280; });
  const noter = e => { g.G.HORLOGE.t = T(J, e.note); const id = 'C' + (++n);
    if (e.t === 'mel') { g.feuilles.Consommations_jour.d.push([J, 'A135', e.kg, id, J + ' ' + hm(e.note) + ':00']); if (e.heure) g.feuilles.Chargements.d.push([J, hm(e.m), 'aliment', id + '#1', 'A135', '']); }
    else if (e.heure) env('stocks.bon', {id: 'kaolin', date: J, valeur: e.kg, unite: 'kg', kg: e.kg, raison: 'x'}); else fichier.push({date: J, code: 'A135', kg: e.kg}); };
  const bouge = e => { silo += e.t === 'mel' ? -e.kg : e.kg; };
  ev.sort((a, b) => a.m - b.m); const av = ev.filter(e => e.m < c), ap = ev.filter(e => e.m > c), flou = t => ev.some(e => e.t === t && !e.heure);
  ev.filter(e => !e.heure).forEach(noter); av.filter(e => e.heure).forEach(noter); av.forEach(bouge);
  if (silo < 0) silo = 0;
  /* le comptage : juste, ou avec un vrai manque de la moitié (doit être dit si toutes les heures sont connues) */
  const manque = al() < .15 && silo > 1000, compte = manque ? Math.round(silo / 2) : silo; silo = compte;
  g.G.HORLOGE.t = T(J, c); const rep = {}; if (flou('mel')) { rep.melangeuse = cote.mel ? 'oui' : 'non'; B.reponses++; } if (flou('cam')) { rep.camion = cote.cam ? 'oui' : 'non'; B.reponses++; }
  const r = compter(compte, rep), dit = [voir(r)], vrai = [compte];
  if (!manque && r.ecarts.length) { faux++; console.log('faux gros écart, journée', k, JSON.stringify(r.ecarts), JSON.stringify(ev), hm(c)); }
  if (manque && !r.ecarts.length) manques++;
  ap.filter(e => e.heure).forEach(noter); g.G.HORLOGE.t = T(J, 1430); fichier.push(...ev.filter(e => e.t === 'cam' && e.heure).map(e => ({date: J, code: 'A135', kg: e.kg})));   // le fichier du soir remplace le bon
  /* le soir : « pas encore partie » et sans heure → l'appli ne peut pas savoir quand : elle compte le lendemain */
  ap.filter(e => e.heure).forEach(bouge); dit.push(voir()); vrai.push(Math.max(0, silo));
  ap.filter(e => !e.heure).forEach(bouge); g.G.HORLOGE.t = T(J1, 360); dit.push(voir()); vrai.push(Math.max(0, silo));
  dit.forEach((d, i) => { if (d !== vrai[i]) { ecarts++; console.log('journée', k, ['juste après', 'le soir', 'le lendemain'][i], ': affiché', d, 'vrai', vrai[i], JSON.stringify(ev), hm(c), JSON.stringify(rep)); } });
  B[!ev.length ? 'normal' : !av.length ? 'avant' : !ap.length ? 'apres' : 'entre']++; if (ev.some(e => !e.heure)) B.sansHeure++; if (manque) B.manque++;
}
console.log('journées : comptage avant tout ' + B.avant + ', entre ' + B.entre + ', après tout ' + B.apres + ', rien ce jour-là ' + B.normal + ' ; avec une heure inconnue ' + B.sansHeure + ' (' + B.reponses + ' réponses) ; vrais manques ' + B.manque + ', pas dits ' + manques);
console.log(`500 journées, 1 500 stocks comparés : ${ecarts} écart(s), ${faux} faux gros écart(s)`);
if (ecarts || faux || manques) process.exitCode = 1;
